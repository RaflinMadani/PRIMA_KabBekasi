package config

import (
	"reflect"
	"strings"
	"testing"
	"time"
)

func setBaseConfigEnv(t *testing.T, appEnv string) {
	t.Helper()
	t.Chdir(t.TempDir())
	t.Setenv("APP_ENV", appEnv)
	t.Setenv("HTTP_ADDR", ":8080")
	if appEnv == "production" {
		t.Setenv("DATABASE_URL", "postgres://prima:secret@db.internal:5432/prima_db?sslmode=require")
		t.Setenv("CORS_ALLOWED_ORIGINS", "https://prima.bekasikab.go.id")
	} else {
		t.Setenv("DATABASE_URL", "postgres://prima:secret@localhost:5432/prima_db?sslmode=disable")
		t.Setenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173")
	}
	t.Setenv("DB_ALLOW_INSECURE_SSL", "")
	t.Setenv("DB_MAX_CONNS", "")
	t.Setenv("DB_MIN_CONNS", "")
	t.Setenv("JWT_SECRET", "0123456789abcdef0123456789abcdef")
	t.Setenv("JWT_TTL_HOURS", "24")
	t.Setenv("AUTH_RATE_LIMIT_MAX", "")
	t.Setenv("AUTH_RATE_LIMIT_WINDOW_SECONDS", "")
	t.Setenv("AUTH_RATE_LIMIT_USERNAME_MAX", "")
	t.Setenv("AUTH_RATE_LIMIT_USERNAME_WINDOW_SECONDS", "")
	t.Setenv("AUTH_RATE_LIMIT_TRUST_PROXY", "")
	t.Setenv("TRUSTED_PROXY_COUNT", "")
	t.Setenv("AUTH_RATE_LIMIT_TRUSTED_PROXY_COUNT", "")
	t.Setenv("TRUSTED_PROXY_CIDRS", "")
	t.Setenv("AUTH_RATE_LIMIT_TRUSTED_PROXY_CIDRS", "")
	t.Setenv("RATE_LIMIT_CHECK_MAX", "")
	t.Setenv("RATE_LIMIT_CHECK_WINDOW_SECONDS", "")
	t.Setenv("RATE_LIMIT_HEAVY_MAX", "")
	t.Setenv("RATE_LIMIT_HEAVY_WINDOW_SECONDS", "")
	t.Setenv("RATE_LIMIT_REPORTS_MAX", "")
	t.Setenv("RATE_LIMIT_REPORTS_WINDOW_SECONDS", "")
	t.Setenv("CSV_IMPORT_MAX_ROWS", "")
	t.Setenv("HYGIENE_CACHE_TTL_SECONDS", "")
	t.Setenv("MONITOR_ENABLED", "false")
	t.Setenv("MONITOR_INTERVAL_MINUTES", "30")
	t.Setenv("MONITOR_WORKERS", "8")
	t.Setenv("MONITOR_TIMEOUT_SECONDS", "15")
	t.Setenv("MONITOR_SLOW_MS", "3000")
	t.Setenv("HEALTH_CHECK_RETENTION_DAYS", "")
	t.Setenv("MONITOR_DEV_ALLOWLIST_HOSTS", "")
	t.Setenv("TELEGRAM_ENABLED", "false")
	t.Setenv("TELEGRAM_BOT_TOKEN", "")
	t.Setenv("TELEGRAM_CHAT_ID", "")
	t.Setenv("TELEGRAM_THREAD_ID", "")
	t.Setenv("TELEGRAM_API_BASE_URL", "")
	t.Setenv("TELEGRAM_TIMEOUT_SECONDS", "")
	t.Setenv("TELEGRAM_COOLDOWN_MINUTES", "")
	t.Setenv("TELEGRAM_SSL_WARN_DAYS", "")
	t.Setenv("TELEGRAM_APP_BASE_URL", "")
	t.Setenv("SSO_ENABLED", "false")
	t.Setenv("SSO_AUTHORIZE_URL", "")
}

func TestLoadMonitorDevAllowlist_ValidLoopbackInDevelopment(t *testing.T) {
	setBaseConfigEnv(t, "development")
	t.Setenv("MONITOR_DEV_ALLOWLIST_HOSTS", " 127.0.0.1:9090, LOCALHOST:9090 , [::1]:9091, 127.0.0.1:9090 ")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected valid dev allowlist to load, got error: %v", err)
	}

	want := []string{"127.0.0.1:9090", "localhost:9090", "[::1]:9091"}
	if !reflect.DeepEqual(cfg.MonitorDevAllowlistHosts, want) {
		t.Fatalf("got allowlist %v, want %v", cfg.MonitorDevAllowlistHosts, want)
	}
}

func TestLoadMonitorDevAllowlist_EmptyAllowedInProduction(t *testing.T) {
	setBaseConfigEnv(t, "production")
	t.Setenv("MONITOR_DEV_ALLOWLIST_HOSTS", "")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected empty dev allowlist to be allowed in production, got error: %v", err)
	}
	if len(cfg.MonitorDevAllowlistHosts) != 0 {
		t.Fatalf("expected empty allowlist, got %v", cfg.MonitorDevAllowlistHosts)
	}
}

func TestLoadMonitorDevAllowlist_FailFastInProduction(t *testing.T) {
	setBaseConfigEnv(t, "production")
	t.Setenv("MONITOR_DEV_ALLOWLIST_HOSTS", "127.0.0.1:9090")

	_, err := Load()
	if err == nil {
		t.Fatal("expected error when MONITOR_DEV_ALLOWLIST_HOSTS is set in production, got nil")
	}
	if !strings.Contains(err.Error(), "MONITOR_DEV_ALLOWLIST_HOSTS") || !strings.Contains(err.Error(), "production") {
		t.Fatalf("unexpected error message: %v", err)
	}
}

func TestLoadMonitorDevAllowlist_RejectsNonLoopbackAndMalformedEntries(t *testing.T) {
	invalidCases := []struct {
		name  string
		value string
	}{
		{"private 10/8", "10.0.0.1:9090"},
		{"private 172.16/12", "172.16.0.5:9090"},
		{"private 192.168/16", "192.168.1.10:9090"},
		{"cloud metadata", "169.254.169.254:80"},
		{"unspecified ipv4", "0.0.0.0:9090"},
		{"unspecified ipv6", "[::]:9090"},
		{"public ip", "1.1.1.1:443"},
		{"non-loopback domain", "bekasikab.go.id:443"},
		{"subdomain localhost", "sub.localhost:9090"},
		{"missing port", "127.0.0.1"},
		{"with scheme", "http://127.0.0.1:9090"},
		{"with path", "127.0.0.1:9090/sites/normal"},
		{"port zero", "127.0.0.1:0"},
		{"port out of range", "127.0.0.1:70000"},
		{"non-numeric port", "127.0.0.1:http"},
		{"mixed valid and private", "127.0.0.1:9090,10.0.0.5:8080"},
	}

	for _, envMode := range []string{"development", "production"} {
		for _, tc := range invalidCases {
			t.Run(envMode+"_"+tc.name, func(t *testing.T) {
				setBaseConfigEnv(t, envMode)
				t.Setenv("MONITOR_DEV_ALLOWLIST_HOSTS", tc.value)

				_, err := Load()
				if err == nil {
					t.Fatalf("env=%s value=%q: expected error, got nil", envMode, tc.value)
				}
			})
		}
	}
}

func TestLoadAuthRateLimit_DefaultsAndValidOverrides(t *testing.T) {
	setBaseConfigEnv(t, "development")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected default auth rate limit config to load, got error: %v", err)
	}
	if cfg.AuthRateLimitMax != 5 {
		t.Fatalf("expected default AuthRateLimitMax=5, got %d", cfg.AuthRateLimitMax)
	}
	if cfg.AuthRateLimitWindow != 60*time.Second {
		t.Fatalf("expected default AuthRateLimitWindow=60s, got %v", cfg.AuthRateLimitWindow)
	}
	if cfg.AuthRateLimitTrustProxy {
		t.Fatal("expected default AuthRateLimitTrustProxy=false, got true")
	}

	t.Setenv("AUTH_RATE_LIMIT_MAX", "20")
	t.Setenv("AUTH_RATE_LIMIT_WINDOW_SECONDS", "120")
	t.Setenv("AUTH_RATE_LIMIT_TRUST_PROXY", "true")

	cfg, err = Load()
	if err != nil {
		t.Fatalf("expected custom auth rate limit config to load, got error: %v", err)
	}
	if cfg.AuthRateLimitMax != 20 {
		t.Fatalf("expected AuthRateLimitMax=20, got %d", cfg.AuthRateLimitMax)
	}
	if cfg.AuthRateLimitWindow != 120*time.Second {
		t.Fatalf("expected AuthRateLimitWindow=120s, got %v", cfg.AuthRateLimitWindow)
	}
	if !cfg.AuthRateLimitTrustProxy {
		t.Fatal("expected AuthRateLimitTrustProxy=true, got false")
	}
}

func TestLoadAuthRateLimit_RejectsInvalidValues(t *testing.T) {
	invalidCases := []struct {
		name  string
		key   string
		value string
	}{
		{"max zero", "AUTH_RATE_LIMIT_MAX", "0"},
		{"max above range", "AUTH_RATE_LIMIT_MAX", "101"},
		{"max non-numeric", "AUTH_RATE_LIMIT_MAX", "lima"},
		{"window zero", "AUTH_RATE_LIMIT_WINDOW_SECONDS", "0"},
		{"window above range", "AUTH_RATE_LIMIT_WINDOW_SECONDS", "3601"},
		{"window non-numeric", "AUTH_RATE_LIMIT_WINDOW_SECONDS", "abc"},
		{"trust proxy invalid bool", "AUTH_RATE_LIMIT_TRUST_PROXY", "yes"},
	}

	for _, tc := range invalidCases {
		t.Run(tc.name, func(t *testing.T) {
			setBaseConfigEnv(t, "development")
			t.Setenv(tc.key, tc.value)

			if _, err := Load(); err == nil {
				t.Fatalf("expected error for %s=%q, got nil", tc.key, tc.value)
			}
		})
	}
}

func TestLoadTelegram_DefaultsDisabledWithoutToken(t *testing.T) {
	setBaseConfigEnv(t, "development")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected default telegram config to load, got error: %v", err)
	}
	if cfg.TelegramEnabled {
		t.Fatal("expected default TelegramEnabled=false")
	}
	if cfg.TelegramAPIBaseURL != "https://api.telegram.org" {
		t.Fatalf("expected default TelegramAPIBaseURL=https://api.telegram.org, got %q", cfg.TelegramAPIBaseURL)
	}
	if cfg.TelegramTimeout != 10*time.Second {
		t.Fatalf("expected default TelegramTimeout=10s, got %v", cfg.TelegramTimeout)
	}
	if cfg.TelegramCooldown != 30*time.Minute {
		t.Fatalf("expected default TelegramCooldown=30m, got %v", cfg.TelegramCooldown)
	}
	if cfg.TelegramSSLWarnDays != 14 {
		t.Fatalf("expected default TelegramSSLWarnDays=14, got %d", cfg.TelegramSSLWarnDays)
	}
	if cfg.TelegramThreadID != 0 {
		t.Fatalf("expected default TelegramThreadID=0, got %d", cfg.TelegramThreadID)
	}
}

func TestLoadTelegram_EnabledValidConfiguration(t *testing.T) {
	setBaseConfigEnv(t, "development")
	t.Setenv("TELEGRAM_ENABLED", "true")
	t.Setenv("TELEGRAM_BOT_TOKEN", "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11")
	t.Setenv("TELEGRAM_CHAT_ID", "-1001234567890")
	t.Setenv("TELEGRAM_THREAD_ID", "42")
	t.Setenv("TELEGRAM_API_BASE_URL", "http://127.0.0.1:18080/")
	t.Setenv("TELEGRAM_TIMEOUT_SECONDS", "15")
	t.Setenv("TELEGRAM_COOLDOWN_MINUTES", "45")
	t.Setenv("TELEGRAM_SSL_WARN_DAYS", "21")
	t.Setenv("TELEGRAM_APP_BASE_URL", "http://localhost:5173/")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected valid telegram config to load, got error: %v", err)
	}
	if !cfg.TelegramEnabled {
		t.Fatal("expected TelegramEnabled=true")
	}
	if cfg.TelegramChatID != "-1001234567890" {
		t.Fatalf("unexpected TelegramChatID: %q", cfg.TelegramChatID)
	}
	if cfg.TelegramThreadID != 42 {
		t.Fatalf("unexpected TelegramThreadID: %d", cfg.TelegramThreadID)
	}
	if cfg.TelegramAPIBaseURL != "http://127.0.0.1:18080" {
		t.Fatalf("expected trimmed TelegramAPIBaseURL, got %q", cfg.TelegramAPIBaseURL)
	}
	if cfg.TelegramTimeout != 15*time.Second || cfg.TelegramCooldown != 45*time.Minute || cfg.TelegramSSLWarnDays != 21 {
		t.Fatalf("unexpected telegram numeric configs: timeout=%v cooldown=%v ssl=%d", cfg.TelegramTimeout, cfg.TelegramCooldown, cfg.TelegramSSLWarnDays)
	}
	if cfg.TelegramAppBaseURL != "http://localhost:5173" {
		t.Fatalf("expected trimmed TelegramAppBaseURL, got %q", cfg.TelegramAppBaseURL)
	}
}

func TestLoadTelegram_FailClosedValidation(t *testing.T) {
	cases := []struct {
		name   string
		appEnv string
		envs   map[string]string
	}{
		{
			name:   "enabled without token",
			appEnv: "development",
			envs: map[string]string{
				"TELEGRAM_ENABLED": "true",
				"TELEGRAM_CHAT_ID": "-100123456",
			},
		},
		{
			name:   "enabled without chat id",
			appEnv: "development",
			envs: map[string]string{
				"TELEGRAM_ENABLED":   "true",
				"TELEGRAM_BOT_TOKEN": "123456:token",
			},
		},
		{
			name:   "invalid chat id text",
			appEnv: "development",
			envs: map[string]string{
				"TELEGRAM_ENABLED":   "true",
				"TELEGRAM_BOT_TOKEN": "123456:token",
				"TELEGRAM_CHAT_ID":   "not-a-chat-id",
			},
		},
		{
			name:   "token with whitespace",
			appEnv: "development",
			envs: map[string]string{
				"TELEGRAM_ENABLED":   "true",
				"TELEGRAM_BOT_TOKEN": "123456:bad token",
				"TELEGRAM_CHAT_ID":   "-100123456",
			},
		},
		{
			name:   "negative thread id",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_THREAD_ID": "-1"},
		},
		{
			name:   "timeout below range",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_TIMEOUT_SECONDS": "2"},
		},
		{
			name:   "timeout above range",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_TIMEOUT_SECONDS": "31"},
		},
		{
			name:   "cooldown negative",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_COOLDOWN_MINUTES": "-1"},
		},
		{
			name:   "cooldown above range",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_COOLDOWN_MINUTES": "1441"},
		},
		{
			name:   "ssl warn days zero",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_SSL_WARN_DAYS": "0"},
		},
		{
			name:   "ssl warn days above range",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_SSL_WARN_DAYS": "91"},
		},
		{
			name:   "production rejects http api base url",
			appEnv: "production",
			envs:   map[string]string{"TELEGRAM_API_BASE_URL": "http://api.telegram.org"},
		},
		{
			name:   "production rejects loopback https api base url",
			appEnv: "production",
			envs:   map[string]string{"TELEGRAM_API_BASE_URL": "https://127.0.0.1:8443"},
		},
		{
			name:   "production rejects localhost https api base url",
			appEnv: "production",
			envs:   map[string]string{"TELEGRAM_API_BASE_URL": "https://localhost:8443"},
		},
		{
			name:   "production rejects private ip api base url",
			appEnv: "production",
			envs:   map[string]string{"TELEGRAM_API_BASE_URL": "https://10.0.0.5"},
		},
		{
			name:   "development rejects non-loopback http api base url",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_API_BASE_URL": "http://api.telegram.org"},
		},
		{
			name:   "development rejects http loopback without port",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_API_BASE_URL": "http://127.0.0.1"},
		},
		{
			name:   "invalid app base url scheme",
			appEnv: "development",
			envs:   map[string]string{"TELEGRAM_APP_BASE_URL": "ftp://localhost:5173"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			setBaseConfigEnv(t, tc.appEnv)
			for k, v := range tc.envs {
				t.Setenv(k, v)
			}
			if _, err := Load(); err == nil {
				t.Fatalf("expected validation error for case %q, got nil", tc.name)
			}
		})
	}
}

func TestLoadProductionTransportHardening(t *testing.T) {
	t.Run("production rejects http CORS_ALLOWED_ORIGINS", func(t *testing.T) {
		setBaseConfigEnv(t, "production")
		t.Setenv("CORS_ALLOWED_ORIGINS", "http://prima.bekasikab.go.id")
		if _, err := Load(); err == nil {
			t.Fatal("expected error for http CORS origin in production")
		}
	})

	t.Run("production rejects http SSO_AUTHORIZE_URL", func(t *testing.T) {
		setBaseConfigEnv(t, "production")
		t.Setenv("SSO_AUTHORIZE_URL", "http://sso.bekasikab.go.id")
		if _, err := Load(); err == nil {
			t.Fatal("expected error for http SSO_AUTHORIZE_URL in production")
		}
	})

	t.Run("production rejects DATABASE_URL sslmode=disable without explicit opt-out", func(t *testing.T) {
		setBaseConfigEnv(t, "production")
		t.Setenv("DATABASE_URL", "postgres://prima:secret@db.internal:5432/prima_db?sslmode=disable")
		if _, err := Load(); err == nil {
			t.Fatal("expected error for sslmode=disable in production without DB_ALLOW_INSECURE_SSL=true")
		}

		t.Setenv("DB_ALLOW_INSECURE_SSL", "true")
		cfg, err := Load()
		if err != nil {
			t.Fatalf("expected explicit DB_ALLOW_INSECURE_SSL=true to pass, got %v", err)
		}
		if !cfg.DatabaseUsesInsecureSSL() || !cfg.DBAllowInsecureSSL {
			t.Fatalf("expected DatabaseUsesInsecureSSL=true and DBAllowInsecureSSL=true")
		}
	})
}

func TestLoadDBPoolAndHygieneCacheConfig(t *testing.T) {
	t.Run("defaults", func(t *testing.T) {
		setBaseConfigEnv(t, "development")
		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load() unexpected error: %v", err)
		}
		if cfg.DBMaxConns != 25 || cfg.DBMinConns != 2 {
			t.Fatalf("got DBMaxConns=%d DBMinConns=%d, want 25 and 2", cfg.DBMaxConns, cfg.DBMinConns)
		}
		if cfg.HygieneCacheTTL != 45*time.Second {
			t.Fatalf("got HygieneCacheTTL=%v, want 45s", cfg.HygieneCacheTTL)
		}
		if cfg.HealthCheckRetentionDays != 90 {
			t.Fatalf("got HealthCheckRetentionDays=%d, want 90", cfg.HealthCheckRetentionDays)
		}
	})

	t.Run("custom overrides including zero cache ttl", func(t *testing.T) {
		setBaseConfigEnv(t, "development")
		t.Setenv("MONITOR_WORKERS", "16")
		t.Setenv("DB_MAX_CONNS", "40")
		t.Setenv("DB_MIN_CONNS", "5")
		t.Setenv("HYGIENE_CACHE_TTL_SECONDS", "0")

		cfg, err := Load()
		if err != nil {
			t.Fatalf("Load() unexpected error: %v", err)
		}
		if cfg.DBMaxConns != 40 || cfg.DBMinConns != 5 || cfg.HygieneCacheTTL != 0 {
			t.Fatalf("unexpected values: max=%d min=%d ttl=%v", cfg.DBMaxConns, cfg.DBMinConns, cfg.HygieneCacheTTL)
		}
	})

	t.Run("rejects DB_MIN_CONNS greater than DB_MAX_CONNS", func(t *testing.T) {
		setBaseConfigEnv(t, "development")
		t.Setenv("DB_MAX_CONNS", "12")
		t.Setenv("DB_MIN_CONNS", "15")
		if _, err := Load(); err == nil {
			t.Fatal("expected error when DB_MIN_CONNS > DB_MAX_CONNS")
		}
	})

	t.Run("rejects DB_MAX_CONNS not greater than MONITOR_WORKERS", func(t *testing.T) {
		setBaseConfigEnv(t, "development")
		t.Setenv("MONITOR_WORKERS", "16")
		t.Setenv("DB_MAX_CONNS", "16")
		if _, err := Load(); err == nil {
			t.Fatal("expected error when DB_MAX_CONNS <= MONITOR_WORKERS")
		}
	})

	t.Run("health check retention days override and bounds", func(t *testing.T) {
		setBaseConfigEnv(t, "development")
		t.Setenv("HEALTH_CHECK_RETENTION_DAYS", "0")
		cfg, err := Load()
		if err != nil || cfg.HealthCheckRetentionDays != 0 {
			t.Fatalf("expected retention 0 to be valid, got %d err=%v", cfg.HealthCheckRetentionDays, err)
		}

		t.Setenv("HEALTH_CHECK_RETENTION_DAYS", "-1")
		if _, err := Load(); err == nil {
			t.Fatal("expected error for negative HEALTH_CHECK_RETENTION_DAYS")
		}
	})
}
