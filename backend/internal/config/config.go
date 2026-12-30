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

	TelegramEnabled     bool
	TelegramBotToken    string
	TelegramChatID      string
	TelegramThreadID    int
	TelegramAPIBaseURL  string
	TelegramTimeout     time.Duration
	TelegramCooldown    time.Duration
	TelegramSSLWarnDays int
	TelegramAppBaseURL  string

	SSOEnabled      bool
	SSOProviderName string
	SSOAuthorizeURL string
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

	telegramEnabled, err := parseBoolEnv("TELEGRAM_ENABLED", false)
	if err != nil {
		return Config{}, err
	}

	telegramThreadID, err := parseIntRangeEnv("TELEGRAM_THREAD_ID", 0, 0, 2147483647)
	if err != nil {
		return Config{}, err
	}

	telegramTimeoutSec, err := parseIntRangeEnv("TELEGRAM_TIMEOUT_SECONDS", 10, 3, 30)
	if err != nil {
		return Config{}, err
	}

	telegramCooldownMin, err := parseIntRangeEnv("TELEGRAM_COOLDOWN_MINUTES", 30, 0, 1440)
	if err != nil {
		return Config{}, err
	}

	telegramSSLWarnDays, err := parseIntRangeEnv("TELEGRAM_SSL_WARN_DAYS", 14, 1, 90)
	if err != nil {
		return Config{}, err
	}

	ssoEnabled, err := parseBoolEnv("SSO_ENABLED", false)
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
		TelegramEnabled:         telegramEnabled,
		TelegramBotToken:        strings.TrimSpace(os.Getenv("TELEGRAM_BOT_TOKEN")),
		TelegramChatID:          strings.TrimSpace(os.Getenv("TELEGRAM_CHAT_ID")),
		TelegramThreadID:        telegramThreadID,
		TelegramAPIBaseURL:      strings.TrimRight(getEnv("TELEGRAM_API_BASE_URL", "https://api.telegram.org"), "/"),
		TelegramTimeout:         time.Duration(telegramTimeoutSec) * time.Second,
		TelegramCooldown:        time.Duration(telegramCooldownMin) * time.Minute,
		TelegramSSLWarnDays:     telegramSSLWarnDays,
		TelegramAppBaseURL:      strings.TrimRight(strings.TrimSpace(os.Getenv("TELEGRAM_APP_BASE_URL")), "/"),
		SSOEnabled:              ssoEnabled,
		SSOProviderName:         getEnv("SSO_PROVIDER_NAME", "SSO Pemkab Bekasi"),
		SSOAuthorizeURL:         strings.TrimSpace(os.Getenv("SSO_AUTHORIZE_URL")),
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
	if err := validateTelegramAPIBaseURL(c.TelegramAPIBaseURL, c.IsProduction()); err != nil {
		return err
	}
	if err := validateTelegramAppBaseURL(c.TelegramAppBaseURL); err != nil {
		return err
	}
	if c.SSOAuthorizeURL != "" {
		if err := validateTelegramAppBaseURL(c.SSOAuthorizeURL); err != nil {
			return fmt.Errorf("SSO_AUTHORIZE_URL tidak valid: %q (format: http(s)://host[:port])", c.SSOAuthorizeURL)
		}
	}
	if c.TelegramEnabled {
		if c.TelegramBotToken == "" {
			return errors.New("TELEGRAM_BOT_TOKEN wajib diisi saat TELEGRAM_ENABLED=true")
		}
		if strings.ContainsAny(c.TelegramBotToken, " \t\r\n/?#") {
			return errors.New("TELEGRAM_BOT_TOKEN mengandung karakter tidak valid")
		}
		if c.TelegramChatID == "" {
			return errors.New("TELEGRAM_CHAT_ID wajib diisi saat TELEGRAM_ENABLED=true")
		}
		if err := validateTelegramChatID(c.TelegramChatID); err != nil {
			return err
		}
	} else if c.TelegramChatID != "" {
		if err := validateTelegramChatID(c.TelegramChatID); err != nil {
			return err
		}
	}
	return nil
}

var telegramBlockedPrefixes = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"),
	netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("100::/64"),
	netip.MustParsePrefix("2001:db8::/32"),
}

func validateTelegramChatID(chatID string) error {
	if strings.ContainsAny(chatID, " \t\r\n") {
		return errors.New("TELEGRAM_CHAT_ID tidak boleh mengandung spasi")
	}
	if strings.HasPrefix(chatID, "@") {
		name := chatID[1:]
		if len(name) < 5 {
			return errors.New("TELEGRAM_CHAT_ID channel (@username) minimal 5 karakter")
		}
		for _, r := range name {
			isAlphaNum := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_'
			if !isAlphaNum {
				return errors.New("TELEGRAM_CHAT_ID channel (@username) hanya boleh berisi huruf, angka, dan garis bawah")
			}
		}
		return nil
	}
	if _, err := strconv.ParseInt(chatID, 10, 64); err != nil {
		return errors.New("TELEGRAM_CHAT_ID harus berupa angka bulat (termasuk ID grup negatif seperti -100...) atau @channel")
	}
	return nil
}

func validateTelegramAPIBaseURL(raw string, isProduction bool) error {
	if raw == "" {
		return errors.New("TELEGRAM_API_BASE_URL tidak boleh kosong")
	}
	if strings.ContainsAny(raw, " \t\r\n") {
		return errors.New("TELEGRAM_API_BASE_URL tidak boleh mengandung spasi")
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("TELEGRAM_API_BASE_URL tidak valid: %q", raw)
	}

	scheme := strings.ToLower(u.Scheme)
	host := strings.TrimSpace(u.Hostname())
	if host == "" {
		return fmt.Errorf("TELEGRAM_API_BASE_URL tidak memiliki host yang valid: %q", raw)
	}

	lowerHost := strings.ToLower(strings.TrimSuffix(host, "."))
	isLocalhost := lowerHost == "localhost" || strings.HasSuffix(lowerHost, ".localhost")
	parsedIP, ipErr := netip.ParseAddr(host)
	isIP := ipErr == nil

	if isProduction {
		if scheme != "https" {
			return errors.New("TELEGRAM_API_BASE_URL wajib menggunakan skema https:// saat APP_ENV=production")
		}
		if isLocalhost {
			return errors.New("TELEGRAM_API_BASE_URL tidak boleh menggunakan host loopback saat APP_ENV=production")
		}
		if isIP && isNonPublicIP(parsedIP) {
			return errors.New("TELEGRAM_API_BASE_URL tidak boleh menggunakan IP loopback/privat saat APP_ENV=production")
		}
		return nil
	}

	// Mode development: izinkan https:// ke host publik/loopback, atau http:// khusus 127.0.0.1:<port> / localhost:<port> / [::1]:<port>.
	switch scheme {
	case "https":
		if isIP && !parsedIP.Unmap().IsLoopback() && isNonPublicIP(parsedIP) {
			return errors.New("TELEGRAM_API_BASE_URL tidak boleh menggunakan IP privat/reserved non-loopback")
		}
		return nil
	case "http":
		portStr := u.Port()
		port, err := strconv.Atoi(portStr)
		if portStr == "" || err != nil || port < 1 || port > 65535 {
			return errors.New("TELEGRAM_API_BASE_URL dengan skema http:// pada mode development wajib menyertakan port loopback (mis. http://127.0.0.1:18080)")
		}
		if lowerHost == "localhost" {
			return nil
		}
		if isIP && parsedIP.Zone() == "" && parsedIP.Unmap().IsLoopback() {
			return nil
		}
		return errors.New("TELEGRAM_API_BASE_URL dengan skema http:// hanya diizinkan untuk host loopback (127.0.0.1 / localhost) pada mode development")
	default:
		return errors.New("TELEGRAM_API_BASE_URL harus menggunakan skema https:// (atau http:// loopback di development)")
	}
}

func isNonPublicIP(raw netip.Addr) bool {
	if !raw.IsValid() {
		return true
	}
	addr := raw.Unmap()
	if addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast() || addr.IsLinkLocalMulticast() ||
		addr.IsMulticast() || addr.IsInterfaceLocalMulticast() || addr.IsUnspecified() {
		return true
	}
	for _, prefix := range telegramBlockedPrefixes {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}

func validateTelegramAppBaseURL(raw string) error {
	if raw == "" {
		return nil
	}
	if strings.ContainsAny(raw, " \t\r\n") {
		return errors.New("TELEGRAM_APP_BASE_URL tidak boleh mengandung spasi")
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("TELEGRAM_APP_BASE_URL tidak valid: %q (format: http(s)://host[:port])", raw)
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
