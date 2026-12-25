package config

import (
	"reflect"
	"strings"
	"testing"
)

func setBaseConfigEnv(t *testing.T, appEnv string) {
	t.Helper()
	t.Chdir(t.TempDir())
	t.Setenv("APP_ENV", appEnv)
	t.Setenv("HTTP_ADDR", ":8080")
	t.Setenv("DATABASE_URL", "postgres://prima:secret@localhost:5432/prima_db?sslmode=disable")
	t.Setenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173")
	t.Setenv("JWT_SECRET", "0123456789abcdef0123456789abcdef")
	t.Setenv("JWT_TTL_HOURS", "24")
	t.Setenv("MONITOR_ENABLED", "false")
	t.Setenv("MONITOR_INTERVAL_MINUTES", "30")
	t.Setenv("MONITOR_WORKERS", "8")
	t.Setenv("MONITOR_TIMEOUT_SECONDS", "15")
	t.Setenv("MONITOR_SLOW_MS", "3000")
	t.Setenv("MONITOR_DEV_ALLOWLIST_HOSTS", "")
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
