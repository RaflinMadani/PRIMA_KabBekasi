// Package config memuat dan memvalidasi konfigurasi aplikasi dari environment / file .env.
package config

import (
	"errors"
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config berisi seluruh konfigurasi runtime backend.
type Config struct {
	AppEnv             string
	HTTPAddr           string
	DatabaseURL        string
	CORSAllowedOrigins []string
	JWTSecret          string
	JWTTTL             time.Duration

	AuthRateLimitMax        int
	AuthRateLimitWindow     time.Duration
	AuthRateLimitTrustProxy bool

	MonitorEnabled           bool
	MonitorInterval          time.Duration
	MonitorWorkers           int
	MonitorTimeout           time.Duration
	MonitorSlowMs            int
	MonitorDevAllowlistHosts []string
}

// IsProduction mengembalikan true bila aplikasi berjalan di mode production.
func (c Config) IsProduction() bool { return c.AppEnv == "production" }

// Load membaca file .env (opsional) lalu environment variable, dan memvalidasi hasilnya.
// Variabel yang sudah ada di environment OS tidak ditimpa oleh isi .env.
func Load() (Config, error) {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		return Config{}, fmt.Errorf("membaca file .env: %w", err)
	}

	ttlHours, err := strconv.Atoi(getEnv("JWT_TTL_HOURS", "24"))
	if err != nil || ttlHours <= 0 || ttlHours > 168 {
		return Config{}, errors.New("JWT_TTL_HOURS harus berupa angka bulat antara 1 sampai 168")
	}

	authRateLimitMax, err := parseIntRangeEnv("AUTH_RATE_LIMIT_MAX", 5, 1, 100)
	if err != nil {
		return Config{}, err
	}

	authRateLimitWindowSec, err := parseIntRangeEnv("AUTH_RATE_LIMIT_WINDOW_SECONDS", 60, 1, 3600)
	if err != nil {
		return Config{}, err
	}

	authRateLimitTrustProxy, err := parseBoolEnv("AUTH_RATE_LIMIT_TRUST_PROXY", false)
	if err != nil {
		return Config{}, err
	}

	monitorEnabled, err := parseBoolEnv("MONITOR_ENABLED", false)
	if err != nil {
		return Config{}, err
	}

	monitorIntervalMin, err := parseIntRangeEnv("MONITOR_INTERVAL_MINUTES", 30, 1, 1440)
	if err != nil {
		return Config{}, err
	}

	monitorWorkers, err := parseIntRangeEnv("MONITOR_WORKERS", 8, 1, 32)
	if err != nil {
		return Config{}, err
	}

	monitorTimeoutSec, err := parseIntRangeEnv("MONITOR_TIMEOUT_SECONDS", 15, 3, 60)
	if err != nil {
		return Config{}, err
	}

	monitorSlowMs, err := parseIntRangeEnv("MONITOR_SLOW_MS", 3000, 100, 60000)
	if err != nil {
		return Config{}, err
	}

	cfg := Config{
		AppEnv:                  getEnv("APP_ENV", "development"),
		HTTPAddr:                getEnv("HTTP_ADDR", ":8080"),
		DatabaseURL:             strings.TrimSpace(os.Getenv("DATABASE_URL")),
		JWTSecret:               strings.TrimSpace(os.Getenv("JWT_SECRET")),
		JWTTTL:                  time.Duration(ttlHours) * time.Hour,
		AuthRateLimitMax:        authRateLimitMax,
		AuthRateLimitWindow:     time.Duration(authRateLimitWindowSec) * time.Second,
		AuthRateLimitTrustProxy: authRateLimitTrustProxy,
		MonitorEnabled:          monitorEnabled,
		MonitorInterval:         time.Duration(monitorIntervalMin) * time.Minute,
		MonitorWorkers:          monitorWorkers,
		MonitorTimeout:          time.Duration(monitorTimeoutSec) * time.Second,
		MonitorSlowMs:           monitorSlowMs,
	}

	origins, err := parseOrigins(os.Getenv("CORS_ALLOWED_ORIGINS"))
	if err != nil {
		return Config{}, err
	}
	cfg.CORSAllowedOrigins = origins

	devAllowlist, err := parseMonitorDevAllowlist(os.Getenv("MONITOR_DEV_ALLOWLIST_HOSTS"))
	if err != nil {
		return Config{}, err
	}
	cfg.MonitorDevAllowlistHosts = devAllowlist

	if err := cfg.validate(); err != nil {
		return Config{}, err
	}
	return cfg, nil
}

func (c Config) validate() error {
	if c.AppEnv != "development" && c.AppEnv != "production" {
		return fmt.Errorf("APP_ENV harus 'development' atau 'production', didapat %q", c.AppEnv)
	}
	if c.DatabaseURL == "" {
		return errors.New("DATABASE_URL wajib diisi")
	}
	if len(c.CORSAllowedOrigins) == 0 {
		return errors.New("CORS_ALLOWED_ORIGINS wajib berisi minimal satu origin")
	}
	if len(c.JWTSecret) < 32 {
		return errors.New("JWT_SECRET wajib diisi minimal 32 karakter")
	}
	if c.IsProduction() && len(c.MonitorDevAllowlistHosts) > 0 {
		return errors.New("MONITOR_DEV_ALLOWLIST_HOSTS tidak diizinkan saat APP_ENV=production")
	}
	return nil
}

// parseMonitorDevAllowlist memecah daftar host:port loopback untuk pengujian lokal (development-only).
// Hanya mengizinkan format host:port dengan host loopback (127.0.0.1, localhost, atau [::1]).
func parseMonitorDevAllowlist(raw string) ([]string, error) {
	var allowlist []string
	seen := make(map[string]struct{})
	for _, part := range strings.Split(raw, ",") {
		entry := strings.TrimSpace(part)
		if entry == "" {
			continue
		}
		if strings.Contains(entry, "://") || strings.ContainsAny(entry, " \t\r\n/@") {
			return nil, fmt.Errorf("MONITOR_DEV_ALLOWLIST_HOSTS tidak valid: %q (format wajib host:port tanpa skema atau path)", entry)
		}

		host, portStr, err := net.SplitHostPort(entry)
		if err != nil || strings.TrimSpace(host) == "" || strings.TrimSpace(portStr) == "" {
			return nil, fmt.Errorf("MONITOR_DEV_ALLOWLIST_HOSTS tidak valid: %q (format wajib host:port, mis. 127.0.0.1:9090)", entry)
		}

		port, err := strconv.Atoi(portStr)
		if err != nil || port < 1 || port > 65535 {
			return nil, fmt.Errorf("port pada MONITOR_DEV_ALLOWLIST_HOSTS tidak valid: %q (harus 1-65535)", entry)
		}

		normalizedHost, err := normalizeLoopbackAllowlistHost(host)
		if err != nil {
			return nil, fmt.Errorf("MONITOR_DEV_ALLOWLIST_HOSTS hanya mengizinkan host loopback (127.0.0.1, localhost, atau [::1]), didapat %q", entry)
		}

		normalized := net.JoinHostPort(normalizedHost, strconv.Itoa(port))
		if _, exists := seen[normalized]; !exists {
			seen[normalized] = struct{}{}
			allowlist = append(allowlist, normalized)
		}
	}
	return allowlist, nil
}

func normalizeLoopbackAllowlistHost(rawHost string) (string, error) {
	host := strings.TrimSpace(rawHost)
	if host == "" {
		return "", errors.New("host kosong")
	}

	lower := strings.ToLower(strings.TrimSuffix(host, "."))
	if lower == "localhost" {
		return "localhost", nil
	}

	ip, err := netip.ParseAddr(host)
	if err != nil || ip.Zone() != "" {
		return "", errors.New("bukan alamat loopback")
	}
	unmapped := ip.Unmap()
	if !unmapped.IsLoopback() {
		return "", errors.New("bukan alamat loopback")
	}
	return unmapped.String(), nil
}

// parseOrigins memecah daftar origin dipisah koma dan memastikan tiap origin valid & eksplisit.
func parseOrigins(raw string) ([]string, error) {
	var origins []string
	for _, part := range strings.Split(raw, ",") {
		origin := strings.TrimRight(strings.TrimSpace(part), "/")
		if origin == "" {
			continue
		}
		if origin == "*" {
			return nil, errors.New("CORS_ALLOWED_ORIGINS tidak boleh berisi wildcard '*'")
		}
		u, err := url.Parse(origin)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.Path != "" {
			return nil, fmt.Errorf("origin CORS tidak valid: %q (format: http(s)://host[:port])", origin)
		}
		origins = append(origins, origin)
	}
	return origins, nil
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func parseBoolEnv(key string, fallback bool) (bool, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	v, err := strconv.ParseBool(raw)
	if err != nil {
		return false, fmt.Errorf("%s harus berupa boolean (true/false), didapat %q", key, raw)
	}
	return v, nil
}

func parseIntRangeEnv(key string, fallback, minVal, maxVal int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < minVal || v > maxVal {
		return 0, fmt.Errorf("%s harus berupa angka bulat antara %d sampai %d", key, minVal, maxVal)
	}
	return v, nil
}
