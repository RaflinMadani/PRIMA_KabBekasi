package main

import (
	"strings"
	"testing"
)

func TestResolveSeedCredentials_ProductionRejectsHardcodedFallbacks(t *testing.T) {
	emptyEnv := func(string) string { return "" }

	if _, err := resolveSeedCredentials("production", false, emptyEnv); err == nil {
		t.Fatal("expected error in production when SEED_ADMIN_PASSWORD is not set")
	}

	// Production dengan password lemah / mengandung username -> ditolak
	weakEnv := func(k string) string {
		if k == "SEED_ADMIN_PASSWORD" {
			return "AdminPRIMA2026!"
		}
		return ""
	}
	if _, err := resolveSeedCredentials("production", false, weakEnv); err == nil {
		t.Fatal("expected error in production when SEED_ADMIN_PASSWORD contains username 'admin'")
	}

	// Production dengan --e2e-users -> ditolak
	strongEnv := func(k string) string {
		if k == "SEED_ADMIN_PASSWORD" {
			return "KunciSangatKuat#2026!"
		}
		return ""
	}
	if _, err := resolveSeedCredentials("production", true, strongEnv); err == nil {
		t.Fatal("expected error in production when --e2e-users is enabled")
	}

	// Production dengan password kuat eksplisit -> diterima
	creds, err := resolveSeedCredentials("production", false, strongEnv)
	if err != nil {
		t.Fatalf("expected valid production credentials, got error: %v", err)
	}
	if creds.admin.usedDevFallback {
		t.Fatal("production must never report usedDevFallback=true")
	}
}

func TestResolveSeedCredentials_DevelopmentAllowsFallbackWithWarningFlag(t *testing.T) {
	emptyEnv := func(string) string { return "" }

	creds, err := resolveSeedCredentials("development", true, emptyEnv)
	if err != nil {
		t.Fatalf("expected development fallback to succeed, got error: %v", err)
	}
	if !creds.admin.usedDevFallback || !strings.HasPrefix(creds.admin.password, "Admin") {
		t.Fatalf("expected dev fallback admin credentials, got %+v", creds.admin)
	}
	if len(creds.e2eUsers) != 2 {
		t.Fatalf("expected 2 E2E users in dev mode, got %d", len(creds.e2eUsers))
	}
}

func TestShouldSkipCSVImport_IdempotentUnlessForced(t *testing.T) {
	if shouldSkipCSVImport(0, false) {
		t.Fatal("expected not to skip CSV import when services table is empty")
	}
	if !shouldSkipCSVImport(101, false) {
		t.Fatal("expected to skip CSV import when services table already has rows and forceCSV=false")
	}
	if shouldSkipCSVImport(101, true) {
		t.Fatal("expected not to skip CSV import when forceCSV=true")
	}
}

func TestResolveResetAdminPassword_ValidatesPolicyAndSources(t *testing.T) {
	emptyEnv := func(string) string { return "" }

	// Kosong -> ditolak
	if _, err := resolveResetAdminPassword("admin", emptyEnv, strings.NewReader("")); err == nil {
		t.Fatal("expected error when no password provided via env or stdin")
	}

	// Lemah / mengandung username -> ditolak
	if _, err := resolveResetAdminPassword("admin", emptyEnv, strings.NewReader("AdminPRIMA2026!\n")); err == nil {
		t.Fatal("expected error when password contains username")
	}

	// Valid via stdin
	pw, err := resolveResetAdminPassword("admin", emptyEnv, strings.NewReader("KunciDarurat#2026!\n"))
	if err != nil {
		t.Fatalf("expected valid password from stdin, got error: %v", err)
	}
	if pw != "KunciDarurat#2026!" {
		t.Fatalf("unexpected password parsed: %q", pw)
	}

	// Valid via env (prioritas atas stdin)
	envWithPw := func(k string) string {
		if k == "RESET_ADMIN_PASSWORD" {
			return "SandiBaruKominfo#2026!"
		}
		return ""
	}
	pwEnv, err := resolveResetAdminPassword("admin", envWithPw, strings.NewReader("IgnoredStdin#2026!\n"))
	if err != nil {
		t.Fatalf("expected valid password from env, got error: %v", err)
	}
	if pwEnv != "SandiBaruKominfo#2026!" {
		t.Fatalf("expected env password to take precedence, got %q", pwEnv)
	}
}
