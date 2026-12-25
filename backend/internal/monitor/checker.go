package monitor

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"strings"
	"time"
)

const (
	// Status health check sesuai constraint chk_health_checks_status di PostgreSQL.
	StatusUp       = "up"
	StatusDegraded = "degraded"
	StatusDown     = "down"
	StatusAnomaly  = "anomaly"
	StatusError    = "error"
	StatusSkipped  = "skipped"

	userAgent = "PRIMA-HealthMonitor/1.0 (+Diskominfosantik Kab. Bekasi)"
)

// CheckResult menyimpan seluruh hasil pemeriksaan satu layanan web.
type CheckResult struct {
	Status           string
	HTTPStatusCode   *int
	LatencyMs        *int
	FinalURL         *string
	SSLIssuer        *string
	SSLExpiresAt     *time.Time
	SSLDaysRemaining *int
	PageTitle        *string
	AnomalyFlags     []string
	ErrorMessage     *string
}

// CheckerConfig mengatur perilaku HTTP/TLS checker.
type CheckerConfig struct {
	Timeout         time.Duration
	SlowThresholdMs int
	Resolver        HostResolver
	// DevAllowlistHosts adalah daftar opsional host:port loopback (khusus development)
	// yang diizinkan melewati blokir loopback anti-SSRF pada Check, CheckRedirect, dan DialContext.
	DevAllowlistHosts []string
	// Transport opsional (hanya dipakai bila ingin menyuntikkan transport khusus di unit test).
	Transport http.RoundTripper
}

// Checker menjalankan pengecekan HTTP, TLS/SSL, ekstraksi <title>, dan deteksi anomali.
type Checker struct {
	client          *http.Client
	slowThresholdMs int
	timeout         time.Duration
	policy          ssrfPolicy
}

// NewChecker membuat instance Checker dengan custom http.Transport anti-SSRF.
func NewChecker(cfg CheckerConfig) *Checker {
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = 15 * time.Second
	}
	slowMs := cfg.SlowThresholdMs
	if slowMs <= 0 {
		slowMs = 3000
	}

	policy := newSSRFPolicy(cfg.DevAllowlistHosts)

	transport := cfg.Transport
	if transport == nil {
		dialer := &net.Dialer{
			Timeout:   minDuration(timeout, 8*time.Second),
			KeepAlive: 0,
		}
		transport = &http.Transport{
			Proxy:                 nil, // Hindari proxy lingkungan agar validasi IP selalu berjalan langsung
			DialContext:           safeDialContextWithPolicy(cfg.Resolver, dialer, policy),
			ForceAttemptHTTP2:     true,
			MaxIdleConns:          16,
			IdleConnTimeout:       15 * time.Second,
			TLSHandshakeTimeout:   minDuration(timeout, 8*time.Second),
			ResponseHeaderTimeout: timeout,
			ExpectContinueTimeout: 1 * time.Second,
			DisableKeepAlives:     true,
			TLSClientConfig: &tls.Config{
				MinVersion: tls.VersionTLS12,
			},
		}
	}

	client := &http.Client{
		Transport: transport,
		Timeout:   timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= MaxRedirects {
				return ErrTooManyRedirects
			}
			// Validasi skema & host setiap tujuan redirect sebelum koneksi dibuat.
			if _, err := policy.validateURL(req.URL.String()); err != nil {
				return err
			}
			req.Header.Set("User-Agent", userAgent)
			return nil
		},
	}

	return &Checker{
		client:          client,
		slowThresholdMs: slowMs,
		timeout:         timeout,
		policy:          policy,
	}
}

// Check melakukan pengecekan penuh pada sebuah URL layanan.
func (c *Checker) Check(ctx context.Context, rawURL string) CheckResult {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		msg := "Layanan tidak memiliki URL untuk dipantau"
		return CheckResult{
			Status:       StatusSkipped,
			AnomalyFlags: []string{},
			ErrorMessage: &msg,
		}
	}

	parsed, err := c.policy.validateURL(trimmed)
	if err != nil {
		msg := sanitizeErrorMessage(err)
		return CheckResult{
			Status:       StatusError,
			AnomalyFlags: []string{},
			ErrorMessage: &msg,
		}
	}

	reqCtx, cancel := context.WithTimeout(ctx, c.timeout)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		msg := sanitizeErrorMessage(err)
		return CheckResult{
			Status:       StatusError,
			AnomalyFlags: []string{},
			ErrorMessage: &msg,
		}
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Accept-Language", "id-ID,id;q=0.9,en;q=0.8")

	start := time.Now()
	resp, err := c.client.Do(req)
	latency := int(time.Since(start).Milliseconds())
	if latency < 0 {
		latency = 0
	}

	if err != nil {
		status := StatusDown
		if errors.Is(err, ErrSSRFBlocked) || errors.Is(err, ErrInvalidURL) {
			status = StatusError
		}
		msg := sanitizeErrorMessage(err)
		res := CheckResult{
			Status:       status,
			LatencyMs:    &latency,
			AnomalyFlags: []string{},
			ErrorMessage: &msg,
		}
		if errors.Is(err, ErrSSRFBlocked) {
			// Tidak mencatat latensi koneksi bila diblokir sebelum dial.
			res.LatencyMs = nil
		}
		return res
	}
	defer resp.Body.Close()

	// Baca maksimal 256 KB body HTML untuk ekstraksi <title> & deteksi anomali.
	body, readErr := io.ReadAll(io.LimitReader(resp.Body, MaxBodyBytes))

	statusCode := resp.StatusCode
	var finalURLPtr *string
	if resp.Request != nil && resp.Request.URL != nil {
		fu := truncateRunes(resp.Request.URL.String(), 500)
		finalURLPtr = &fu
	}

	result := CheckResult{
		HTTPStatusCode: &statusCode,
		LatencyMs:      &latency,
		FinalURL:       finalURLPtr,
		AnomalyFlags:   []string{},
	}

	// Ekstrak metadata sertifikat TLS/SSL jika koneksi HTTPS.
	if resp.TLS != nil && len(resp.TLS.PeerCertificates) > 0 {
		cert := resp.TLS.PeerCertificates[0]
		issuer := extractCertIssuer(cert)
		if issuer != "" {
			result.SSLIssuer = &issuer
		}
		expiresAt := cert.NotAfter.UTC()
		result.SSLExpiresAt = &expiresAt
		days := int(math.Floor(time.Until(expiresAt).Hours() / 24))
		result.SSLDaysRemaining = &days
	}

	if title := ExtractTitle(body); title != "" {
		result.PageTitle = &title
	}

	titleStr := ""
	if result.PageTitle != nil {
		titleStr = *result.PageTitle
	}
	if flags := DetectAnomalies(titleStr, body); len(flags) > 0 {
		result.AnomalyFlags = flags
	}

	if readErr != nil && !errors.Is(readErr, io.EOF) {
		msg := "Gagal membaca sebagian body respons: " + sanitizeErrorMessage(readErr)
		result.ErrorMessage = &msg
	}

	result.Status = classifyStatus(statusCode, latency, c.slowThresholdMs, result.AnomalyFlags)
	return result
}

func classifyStatus(httpStatus, latencyMs, slowThresholdMs int, anomalyFlags []string) string {
	if len(anomalyFlags) > 0 {
		return StatusAnomaly
	}
	if httpStatus >= 500 || httpStatus == http.StatusNotFound || httpStatus == http.StatusGone {
		return StatusDown
	}
	if httpStatus >= 400 {
		return StatusDegraded
	}
	if latencyMs >= slowThresholdMs {
		return StatusDegraded
	}
	return StatusUp
}

func extractCertIssuer(cert *x509.Certificate) string {
	if cert == nil {
		return ""
	}
	if cn := strings.TrimSpace(cert.Issuer.CommonName); cn != "" {
		if len(cert.Issuer.Organization) > 0 && strings.TrimSpace(cert.Issuer.Organization[0]) != "" &&
			!strings.EqualFold(cn, cert.Issuer.Organization[0]) {
			return truncateRunes(cn+" ("+strings.TrimSpace(cert.Issuer.Organization[0])+")", 255)
		}
		return truncateRunes(cn, 255)
	}
	if len(cert.Issuer.Organization) > 0 {
		return truncateRunes(strings.TrimSpace(cert.Issuer.Organization[0]), 255)
	}
	return truncateRunes(strings.TrimSpace(cert.Issuer.String()), 255)
}

func sanitizeErrorMessage(err error) string {
	if err == nil {
		return ""
	}
	switch {
	case errors.Is(err, ErrSSRFBlocked):
		return err.Error()
	case errors.Is(err, ErrTooManyRedirects):
		return ErrTooManyRedirects.Error()
	case errors.Is(err, context.DeadlineExceeded):
		return "Koneksi timeout: server tidak merespons dalam batas waktu"
	}

	var certInvalid x509.CertificateInvalidError
	if errors.As(err, &certInvalid) {
		return fmt.Sprintf("Sertifikat SSL/TLS tidak valid: %s", certInvalid.Error())
	}
	var unknownAuth x509.UnknownAuthorityError
	if errors.As(err, &unknownAuth) {
		return "Sertifikat SSL/TLS ditandatangani otoritas tidak dikenal (self-signed/untrusted)"
	}
	var hostErr x509.HostnameError
	if errors.As(err, &hostErr) {
		return "Sertifikat SSL/TLS tidak cocok dengan nama domain tujuan"
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return "Koneksi timeout: server tidak merespons dalam batas waktu"
	}
	var dnsErr *net.DNSError
	if errors.As(err, &dnsErr) {
		return fmt.Sprintf("Resolusi DNS gagal untuk %s: %s", dnsErr.Name, dnsErr.Err)
	}

	return truncateRunes(err.Error(), 500)
}

func minDuration(a, b time.Duration) time.Duration {
	if a < b {
		return a
	}
	return b
}
