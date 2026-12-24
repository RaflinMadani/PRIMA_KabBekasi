// Package monitor menyediakan HTTP/TLS health checker dengan proteksi Anti-SSRF
// serta ekstraksi judul halaman dan deteksi dini anomali konten.
package monitor

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"strings"
)

const (
	// MaxRedirects adalah batas maksimal lompatan HTTP redirect yang diizinkan.
	MaxRedirects = 5
)

var (
	// ErrSSRFBlocked dikembalikan ketika target URL atau IP hasil resolusi DNS
	// mengarah ke jaringan lokal/privat/metadata yang dilarang.
	ErrSSRFBlocked = errors.New("alamat target diblokir oleh kebijakan anti-SSRF")

	// ErrInvalidURL dikembalikan ketika skema atau format URL tidak valid.
	ErrInvalidURL = errors.New("format URL tidak valid")

	// ErrTooManyRedirects dikembalikan ketika jumlah redirect melebihi MaxRedirects.
	ErrTooManyRedirects = errors.New("terlalu banyak redirect (maksimal 5)")
)

// extraBlockedPrefixes mencakup rentang IP non-publik tambahan di luar method bawaan netip.Addr
// (CGNAT RFC 6598, this-network, dokumentasi/benchmark, reserved/broadcast).
var extraBlockedPrefixes = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),       // This host on this network (RFC 1122)
	netip.MustParsePrefix("100.64.0.0/10"),   // Shared Address Space / CGNAT (RFC 6598)
	netip.MustParsePrefix("192.0.0.0/24"),    // IETF Protocol Assignments
	netip.MustParsePrefix("192.0.2.0/24"),    // TEST-NET-1
	netip.MustParsePrefix("198.18.0.0/15"),   // Benchmarking
	netip.MustParsePrefix("198.51.100.0/24"), // TEST-NET-2
	netip.MustParsePrefix("203.0.113.0/24"),  // TEST-NET-3
	netip.MustParsePrefix("240.0.0.0/4"),     // Reserved + Limited Broadcast (255.255.255.255)
	netip.MustParsePrefix("100::/64"),        // IPv6 Discard-Only (RFC 6666)
	netip.MustParsePrefix("2001:db8::/32"),   // IPv6 Documentation
}

// HostResolver adalah abstraksi resolusi DNS agar mudah diuji pada unit test.
type HostResolver interface {
	LookupNetIP(ctx context.Context, network, host string) ([]netip.Addr, error)
}

// ValidateIP memvalidasi sebuah alamat IP agar tidak termasuk loopback, private,
// link-local/cloud metadata, multicast, unspecified, maupun rentang reserved non-publik.
func ValidateIP(raw netip.Addr) error {
	if !raw.IsValid() {
		return fmt.Errorf("%w: alamat IP tidak valid", ErrSSRFBlocked)
	}

	// Normalisasi IPv4-mapped IPv6 (mis. ::ffff:127.0.0.1 atau ::ffff:169.254.169.254)
	// agar dicek dengan aturan IPv4 asli.
	addr := raw.Unmap()

	switch {
	case addr.IsLoopback():
		return fmt.Errorf("%w: IP loopback (%s) tidak diizinkan", ErrSSRFBlocked, addr)
	case addr.IsPrivate():
		return fmt.Errorf("%w: IP privat (%s) tidak diizinkan", ErrSSRFBlocked, addr)
	case addr.IsLinkLocalUnicast(), addr.IsLinkLocalMulticast():
		return fmt.Errorf("%w: IP link-local/metadata (%s) tidak diizinkan", ErrSSRFBlocked, addr)
	case addr.IsMulticast(), addr.IsInterfaceLocalMulticast():
		return fmt.Errorf("%w: IP multicast (%s) tidak diizinkan", ErrSSRFBlocked, addr)
	case addr.IsUnspecified():
		return fmt.Errorf("%w: IP unspecified (%s) tidak diizinkan", ErrSSRFBlocked, addr)
	}

	for _, prefix := range extraBlockedPrefixes {
		if prefix.Contains(addr) {
			return fmt.Errorf("%w: IP rentang khusus (%s) tidak diizinkan", ErrSSRFBlocked, addr)
		}
	}

	return nil
}

// ValidateURL memvalidasi sintaks URL, memastikan hanya skema http/https,
// menolak userinfo, menolak hostname kosong/localhost, dan langsung memvalidasi IP literal.
func ValidateURL(rawURL string) (*url.URL, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return nil, fmt.Errorf("%w: URL kosong", ErrInvalidURL)
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrInvalidURL, err)
	}

	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return nil, fmt.Errorf("%w: hanya skema http dan https yang diizinkan", ErrSSRFBlocked)
	}

	if parsed.User != nil {
		return nil, fmt.Errorf("%w: kredensial di dalam URL tidak diizinkan", ErrSSRFBlocked)
	}

	host := strings.TrimSpace(parsed.Hostname())
	if host == "" {
		return nil, fmt.Errorf("%w: host URL tidak boleh kosong", ErrInvalidURL)
	}

	lowerHost := strings.ToLower(strings.TrimSuffix(host, "."))
	if lowerHost == "localhost" || strings.HasSuffix(lowerHost, ".localhost") {
		return nil, fmt.Errorf("%w: host localhost tidak diizinkan", ErrSSRFBlocked)
	}

	// Bila host adalah IP literal, langsung validasi sebelum tahap koneksi.
	if ip, err := netip.ParseAddr(host); err == nil {
		if err := ValidateIP(ip); err != nil {
			return nil, err
		}
	}

	return parsed, nil
}

// SafeDialContext mengembalikan fungsi DialContext untuk http.Transport yang
// memvalidasi seluruh hasil resolusi DNS melalui ValidateIP sebelum membuka soket TCP.
// Koneksi dibuat langsung ke IP literal yang sudah lolos validasi guna mencegah DNS rebinding.
func SafeDialContext(resolver HostResolver, dialer *net.Dialer) func(ctx context.Context, network, addr string) (net.Conn, error) {
	if resolver == nil {
		resolver = net.DefaultResolver
	}
	if dialer == nil {
		dialer = &net.Dialer{}
	}

	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(addr)
		if err != nil {
			return nil, fmt.Errorf("alamat tujuan tidak valid: %w", err)
		}

		var addrs []netip.Addr
		if ip, parseErr := netip.ParseAddr(host); parseErr == nil {
			addrs = []netip.Addr{ip}
		} else {
			lowerHost := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(host), "."))
			if lowerHost == "localhost" || strings.HasSuffix(lowerHost, ".localhost") {
				return nil, fmt.Errorf("%w: host localhost tidak diizinkan", ErrSSRFBlocked)
			}

			resolved, lookupErr := resolver.LookupNetIP(ctx, "ip", host)
			if lookupErr != nil {
				return nil, fmt.Errorf("resolusi DNS gagal untuk %s: %w", host, lookupErr)
			}
			if len(resolved) == 0 {
				return nil, fmt.Errorf("resolusi DNS tidak mengembalikan alamat IP untuk %s", host)
			}
			addrs = resolved
		}

		// Validasi SELURUH IP yang dikembalikan DNS; jika satu saja tidak aman, tolak.
		validated := make([]netip.Addr, 0, len(addrs))
		for _, ip := range addrs {
			if err := ValidateIP(ip); err != nil {
				return nil, err
			}
			validated = append(validated, ip.Unmap())
		}

		var lastErr error
		for _, ip := range validated {
			target := net.JoinHostPort(ip.String(), port)
			conn, dialErr := dialer.DialContext(ctx, network, target)
			if dialErr == nil {
				return conn, nil
			}
			lastErr = dialErr
		}
		return nil, lastErr
	}
}
