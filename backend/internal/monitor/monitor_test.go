package monitor

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"testing"
	"time"
)

type stubResolver struct {
	ips map[string][]netip.Addr
	err error
}

func (s stubResolver) LookupNetIP(_ context.Context, _, host string) ([]netip.Addr, error) {
	if s.err != nil {
		return nil, s.err
	}
	return s.ips[host], nil
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestValidateIPBlocksUnsafeRangesAndAllowsPublic(t *testing.T) {
	blocked := []struct {
		name string
		ip   string
	}{
		{"IPv4 loopback", "127.0.0.1"},
		{"IPv4 loopback range", "127.255.255.254"},
		{"IPv6 loopback", "::1"},
		{"IPv4-mapped loopback", "::ffff:127.0.0.1"},
		{"RFC1918 10/8", "10.0.0.1"},
		{"RFC1918 172.16/12", "172.16.0.5"},
		{"RFC1918 192.168/16", "192.168.1.1"},
		{"IPv6 unique local fc00", "fc00::1"},
		{"IPv6 unique local fd00", "fd12:3456::1"},
		{"Cloud metadata IPv4", "169.254.169.254"},
		{"IPv4-mapped metadata", "::ffff:169.254.169.254"},
		{"IPv6 link-local", "fe80::1"},
		{"IPv4 multicast", "224.0.0.1"},
		{"IPv6 multicast", "ff02::1"},
		{"IPv4 unspecified", "0.0.0.0"},
		{"IPv6 unspecified", "::"},
		{"CGNAT RFC6598", "100.64.0.1"},
		{"Broadcast", "255.255.255.255"},
	}

	for _, tc := range blocked {
		t.Run("block_"+tc.name, func(t *testing.T) {
			addr := netip.MustParseAddr(tc.ip)
			err := ValidateIP(addr)
			if err == nil {
				t.Fatalf("expected IP %s (%s) to be blocked, got nil", tc.ip, tc.name)
			}
			if !errors.Is(err, ErrSSRFBlocked) {
				t.Fatalf("expected ErrSSRFBlocked for %s, got %v", tc.ip, err)
			}
		})
	}

	allowed := []string{
		"1.1.1.1",
		"8.8.8.8",
		"103.41.205.10",
		"2606:4700:4700::1111",
	}
	for _, raw := range allowed {
		t.Run("allow_"+raw, func(t *testing.T) {
			if err := ValidateIP(netip.MustParseAddr(raw)); err != nil {
				t.Fatalf("expected public IP %s to be allowed, got %v", raw, err)
			}
		})
	}
}

func TestCheckerRejectsSSRFURLsAndSchemes(t *testing.T) {
	checker := NewChecker(CheckerConfig{Timeout: 2 * time.Second})
	cases := []string{
		"http://localhost:8080/admin",
		"http://sub.localhost/test",
		"http://127.0.0.1:8080/api/v1/health",
		"http://[::1]:8080/",
		"http://10.10.0.1/",
		"http://172.20.1.5/",
		"http://192.168.0.10/",
		"http://169.254.169.254/latest/meta-data/",
		"ftp://bekasikab.go.id/file",
		"file:///etc/passwd",
		"http://user:pass@bekasikab.go.id/",
	}

	for _, target := range cases {
		res := checker.Check(context.Background(), target)
		if res.Status != StatusError {
			t.Errorf("URL %s: expected status %q, got %q (err=%v)", target, StatusError, res.Status, res.ErrorMessage)
		}
		if res.ErrorMessage == nil || !strings.Contains(strings.ToLower(*res.ErrorMessage), "anti-ssrf") {
			t.Errorf("URL %s: expected anti-SSRF error message, got %v", target, res.ErrorMessage)
		}
	}
}

func TestSafeDialContextBlocksDNSResolvingToPrivateOrMetadata(t *testing.T) {
	resolver := stubResolver{
		ips: map[string][]netip.Addr{
			"evil-local.test":    {netip.MustParseAddr("127.0.0.1")},
			"evil-private.test":  {netip.MustParseAddr("192.168.10.5")},
			"evil-metadata.test": {netip.MustParseAddr("169.254.169.254")},
			"evil-mixed.test":    {netip.MustParseAddr("1.1.1.1"), netip.MustParseAddr("10.0.0.2")},
		},
	}

	dialFn := SafeDialContext(resolver, nil)
	for host := range resolver.ips {
		conn, err := dialFn(context.Background(), "tcp", host+":80")
		if conn != nil {
			_ = conn.Close()
			t.Fatalf("host %s: expected nil conn", host)
		}
		if !errors.Is(err, ErrSSRFBlocked) {
			t.Fatalf("host %s: expected ErrSSRFBlocked, got %v", host, err)
		}
	}
}

func TestRedirectValidationBlocksSSRFAndExceedingLimit(t *testing.T) {
	t.Run("redirect to cloud metadata blocked", func(t *testing.T) {
		transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
			return &http.Response{
				StatusCode: http.StatusFound,
				Header:     http.Header{"Location": []string{"http://169.254.169.254/latest/meta-data/"}},
				Body:       io.NopCloser(strings.NewReader("")),
				Request:    req,
			}, nil
		})
		checker := NewChecker(CheckerConfig{Timeout: 2 * time.Second, Transport: transport})
		res := checker.Check(context.Background(), "https://publik.bekasikab.go.id/")
		if res.Status != StatusError {
			t.Fatalf("expected status error for SSRF redirect, got %q", res.Status)
		}
		if res.ErrorMessage == nil || !strings.Contains(strings.ToLower(*res.ErrorMessage), "anti-ssrf") {
			t.Fatalf("expected anti-SSRF error message, got %v", res.ErrorMessage)
		}
	})

	t.Run("redirect to non-http scheme blocked", func(t *testing.T) {
		transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
			return &http.Response{
				StatusCode: http.StatusFound,
				Header:     http.Header{"Location": []string{"file:///C:/Windows/win.ini"}},
				Body:       io.NopCloser(strings.NewReader("")),
				Request:    req,
			}, nil
		})
		checker := NewChecker(CheckerConfig{Timeout: 2 * time.Second, Transport: transport})
		res := checker.Check(context.Background(), "https://publik.bekasikab.go.id/")
		if res.Status != StatusError {
			t.Fatalf("expected status error for non-http redirect, got %q", res.Status)
		}
	})

	t.Run("more than 5 redirects rejected", func(t *testing.T) {
		hops := 0
		transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
			hops++
			return &http.Response{
				StatusCode: http.StatusFound,
				Header:     http.Header{"Location": []string{"https://publik.bekasikab.go.id/hop"}},
				Body:       io.NopCloser(strings.NewReader("")),
				Request:    req,
			}, nil
		})
		checker := NewChecker(CheckerConfig{Timeout: 2 * time.Second, Transport: transport})
		res := checker.Check(context.Background(), "https://publik.bekasikab.go.id/")
		if res.Status != StatusDown {
			t.Fatalf("expected status down for too many redirects, got %q", res.Status)
		}
		if res.ErrorMessage == nil || !strings.Contains(*res.ErrorMessage, "maksimal 5") {
			t.Fatalf("expected max redirect error message, got %v", res.ErrorMessage)
		}
		if hops > MaxRedirects+1 {
			t.Fatalf("expected at most %d hops, got %d", MaxRedirects+1, hops)
		}
	})
}

func TestExtractTitle(t *testing.T) {
	tests := []struct {
		name string
		html string
		want string
	}{
		{
			name: "standard html",
			html: `<html><head><title>Portal Resmi Kabupaten Bekasi</title></head><body>OK</body></html>`,
			want: "Portal Resmi Kabupaten Bekasi",
		},
		{
			name: "multiline uppercase with attributes and entities",
			html: `<!doctype html><head><TITLE lang="id">  SIMPAD &amp; Layanan
				Pajak Daerah  </TITLE></head>`,
			want: "SIMPAD & Layanan Pajak Daerah",
		},
		{
			name: "missing title",
			html: `<html><body><h1>Tanpa Judul</h1></body></html>`,
			want: "",
		},
		{
			name: "very long title truncated to 500 runes",
			html: `<title>` + strings.Repeat("A", 650) + `</title>`,
			want: strings.Repeat("A", 500),
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ExtractTitle([]byte(tc.html))
			if got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}

func TestDetectAnomaliesAndBodyLimit(t *testing.T) {
	t.Run("clean government page has no anomalies", func(t *testing.T) {
		html := `<html><head><title>Dinas Kesehatan Kabupaten Bekasi</title></head>
		<body><h1>Jadwal Pelayanan dan Slot Antrian Puskesmas</h1><p>Informasi resmi pemerintah daerah.</p></body></html>`
		flags := DetectAnomalies(ExtractTitle([]byte(html)), []byte(html))
		if len(flags) != 0 {
			t.Fatalf("expected 0 anomalies on clean gov page, got %v", flags)
		}
	})

	t.Run("judol content detected", func(t *testing.T) {
		html := `<html><head><title>Daftar Slot Gacor Maxwin Hari Ini</title></head>
		<body><p>Situs judi online terpercaya bandar togel resmi.</p></body></html>`
		flags := DetectAnomalies(ExtractTitle([]byte(html)), []byte(html))
		if len(flags) < 3 {
			t.Fatalf("expected multiple judol flags, got %v", flags)
		}
		joined := strings.Join(flags, ",")
		if !strings.Contains(joined, "judol:slot gacor") || !strings.Contains(joined, "judol:maxwin") {
			t.Fatalf("expected judol:slot gacor and judol:maxwin in %v", flags)
		}
	})

	t.Run("defacement content detected", func(t *testing.T) {
		html := `<html><head><title>Hacked By X-Cyber</title></head>
		<body><h1>Defaced by Anonymous</h1><p>Greetz to all team</p></body></html>`
		flags := DetectAnomalies(ExtractTitle([]byte(html)), []byte(html))
		joined := strings.Join(flags, ",")
		if !strings.Contains(joined, "defacement:hacked by") || !strings.Contains(joined, "defacement:defaced by") {
			t.Fatalf("expected defacement flags, got %v", flags)
		}
	})

	t.Run("checker respects 256KB body limit", func(t *testing.T) {
		// Keyword ditempatkan setelah 256 KB; checker tidak boleh membaca melampaui batas aman.
		var buf bytes.Buffer
		buf.WriteString("<html><head><title>Portal Normal</title></head><body>")
		buf.Write(bytes.Repeat([]byte("a"), MaxBodyBytes+1024))
		buf.WriteString(" slot gacor hacked by ")
		buf.WriteString("</body></html>")

		expires := time.Now().Add(45 * 24 * time.Hour).UTC()
		transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     make(http.Header),
				Body:       io.NopCloser(bytes.NewReader(buf.Bytes())),
				Request:    req,
				TLS: &tls.ConnectionState{
					PeerCertificates: []*x509.Certificate{
						{
							Issuer:   pkix.Name{CommonName: "R10", Organization: []string{"Let's Encrypt"}},
							NotAfter: expires,
						},
					},
				},
			}, nil
		})

		checker := NewChecker(CheckerConfig{Timeout: 5 * time.Second, SlowThresholdMs: 3000, Transport: transport})
		res := checker.Check(context.Background(), "https://portal.bekasikab.go.id/")

		if res.Status != StatusUp {
			t.Fatalf("expected StatusUp when anomaly keyword is beyond 256KB, got %q (flags=%v)", res.Status, res.AnomalyFlags)
		}
		if res.PageTitle == nil || *res.PageTitle != "Portal Normal" {
			t.Fatalf("expected PageTitle 'Portal Normal', got %v", res.PageTitle)
		}
		if res.SSLIssuer == nil || !strings.Contains(*res.SSLIssuer, "Let's Encrypt") {
			t.Fatalf("expected SSL issuer with Let's Encrypt, got %v", res.SSLIssuer)
		}
		if res.SSLDaysRemaining == nil || *res.SSLDaysRemaining < 43 || *res.SSLDaysRemaining > 45 {
			t.Fatalf("expected SSLDaysRemaining ~44, got %v", res.SSLDaysRemaining)
		}
	})
}

func TestDevAllowlistPolicyAndEnforcement(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/ok":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(`<html><head><title>Sandbox OK</title></head><body>Halo</body></html>`))
		case "/redirect-ok":
			http.Redirect(w, r, "/ok", http.StatusFound)
		case "/redirect-other-port":
			http.Redirect(w, r, "http://127.0.0.1:8080/api/v1/health", http.StatusFound)
		case "/redirect-metadata":
			http.Redirect(w, r, "http://169.254.169.254/latest/meta-data/", http.StatusFound)
		case "/redirect-private":
			http.Redirect(w, r, "http://192.168.1.10/admin", http.StatusFound)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	srvURL, err := url.Parse(srv.URL)
	if err != nil {
		t.Fatalf("failed parsing httptest url: %v", err)
	}
	allowedHostPort := srvURL.Host // e.g. 127.0.0.1:<ephemeral-port>

	t.Run("blocked when DevAllowlistHosts is empty", func(t *testing.T) {
		checker := NewChecker(CheckerConfig{Timeout: 3 * time.Second})
		res := checker.Check(context.Background(), srv.URL+"/ok")
		if res.Status != StatusError {
			t.Fatalf("expected StatusError without allowlist, got %q (err=%v)", res.Status, res.ErrorMessage)
		}
		if res.ErrorMessage == nil || !strings.Contains(strings.ToLower(*res.ErrorMessage), "anti-ssrf") {
			t.Fatalf("expected anti-SSRF error, got %v", res.ErrorMessage)
		}
	})

	t.Run("allowed when exact host:port matches DevAllowlistHosts", func(t *testing.T) {
		checker := NewChecker(CheckerConfig{
			Timeout:           3 * time.Second,
			DevAllowlistHosts: []string{allowedHostPort},
		})
		res := checker.Check(context.Background(), srv.URL+"/ok")
		if res.Status != StatusUp {
			t.Fatalf("expected StatusUp for allowlisted host, got %q (err=%v)", res.Status, res.ErrorMessage)
		}
		if res.PageTitle == nil || *res.PageTitle != "Sandbox OK" {
			t.Fatalf("expected PageTitle 'Sandbox OK', got %v", res.PageTitle)
		}

		// Redirect internal dalam host:port allowlist tetap diizinkan.
		resRedir := checker.Check(context.Background(), srv.URL+"/redirect-ok")
		if resRedir.Status != StatusUp {
			t.Fatalf("expected StatusUp for internal allowlist redirect, got %q (err=%v)", resRedir.Status, resRedir.ErrorMessage)
		}
	})

	t.Run("other loopback port, private IP, metadata, and non-loopback entries stay blocked", func(t *testing.T) {
		checker := NewChecker(CheckerConfig{
			Timeout: 3 * time.Second,
			// Entri non-loopback harus diabaikan secara fail-closed walau disuntikkan langsung.
			DevAllowlistHosts: []string{allowedHostPort, "10.0.0.1:80", "169.254.169.254:80"},
		})

		blockedTargets := []string{
			"http://127.0.0.1:8080/api/v1/health",
			"http://127.0.0.1/default-port",
			"http://localhost:" + srvURL.Port() + "/ok",
			"http://[::1]:" + srvURL.Port() + "/ok",
			"http://10.0.0.1/internal",
			"http://169.254.169.254/latest/meta-data/",
			"http://user:pass@" + allowedHostPort + "/ok",
			"ftp://" + allowedHostPort + "/ok",
		}
		for _, target := range blockedTargets {
			res := checker.Check(context.Background(), target)
			if res.Status != StatusError {
				t.Errorf("target %s: expected StatusError, got %q (err=%v)", target, res.Status, res.ErrorMessage)
			}
			if res.ErrorMessage == nil || !strings.Contains(strings.ToLower(*res.ErrorMessage), "anti-ssrf") {
				t.Errorf("target %s: expected anti-SSRF error, got %v", target, res.ErrorMessage)
			}
		}
	})

	t.Run("redirect from allowlisted host to forbidden targets is blocked", func(t *testing.T) {
		checker := NewChecker(CheckerConfig{
			Timeout:           3 * time.Second,
			DevAllowlistHosts: []string{allowedHostPort},
		})
		for _, path := range []string{"/redirect-other-port", "/redirect-metadata", "/redirect-private"} {
			res := checker.Check(context.Background(), srv.URL+path)
			if res.Status != StatusError {
				t.Errorf("redirect %s: expected StatusError, got %q (err=%v)", path, res.Status, res.ErrorMessage)
			}
			if res.ErrorMessage == nil || !strings.Contains(strings.ToLower(*res.ErrorMessage), "anti-ssrf") {
				t.Errorf("redirect %s: expected anti-SSRF error, got %v", path, res.ErrorMessage)
			}
			if res.LatencyMs != nil {
				t.Errorf("redirect %s: expected nil LatencyMs on SSRF block, got %v", path, *res.LatencyMs)
			}
		}
	})

	t.Run("default port normalization matches 80/443 and localhost requires loopback DNS", func(t *testing.T) {
		policy := newSSRFPolicy([]string{"127.0.0.1:80", "localhost:443"})
		if _, err := policy.validateURL("http://127.0.0.1/sites/normal"); err != nil {
			t.Fatalf("expected default port 80 to match 127.0.0.1:80, got %v", err)
		}
		if _, err := policy.validateURL("https://127.0.0.1/sites/normal"); !errors.Is(err, ErrSSRFBlocked) {
			t.Fatalf("expected https default port 443 not to match 127.0.0.1:80, got %v", err)
		}
		if _, err := policy.validateURL("https://localhost/sites/normal"); err != nil {
			t.Fatalf("expected default port 443 to match localhost:443, got %v", err)
		}

		// Bila localhost di-allowlist tetapi DNS meresolusi ke IP non-loopback, DialContext tetap memblokir.
		evilResolver := stubResolver{
			ips: map[string][]netip.Addr{
				"localhost": {netip.MustParseAddr("127.0.0.1"), netip.MustParseAddr("169.254.169.254")},
			},
		}
		dialFn := safeDialContextWithPolicy(evilResolver, nil, newSSRFPolicy([]string{"localhost:9090"}))
		conn, err := dialFn(context.Background(), "tcp", "localhost:9090")
		if conn != nil {
			_ = conn.Close()
			t.Fatal("expected nil conn when localhost resolves to non-loopback IP")
		}
		if !errors.Is(err, ErrSSRFBlocked) {
			t.Fatalf("expected ErrSSRFBlocked for non-loopback localhost resolution, got %v", err)
		}
	})

	t.Run("package-level ValidateURL remains strictly blocking loopback", func(t *testing.T) {
		if _, err := ValidateURL("http://127.0.0.1:9090/sites/normal"); !errors.Is(err, ErrSSRFBlocked) {
			t.Fatalf("expected package-level ValidateURL to keep blocking 127.0.0.1:9090, got %v", err)
		}
	})
}
