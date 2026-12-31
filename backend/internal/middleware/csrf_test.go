package middleware

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCSRFProtection(t *testing.T) {
	okHandler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	h := CSRFProtection([]string{"https://prima.bekasikab.go.id", "http://localhost:5173"})(okHandler)

	t.Run("safe GET bypasses CSRF checks", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/services", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for GET, got %d", rec.Code)
		}
	})

	t.Run("rejects POST from sibling subdomain origin", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/services", strings.NewReader(`{}`))
		req.Header.Set("Origin", "https://opd-lain.bekasikab.go.id")
		req.Header.Set(CSRFHeaderName, "1")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for sibling subdomain Origin, got %d", rec.Code)
		}
	})

	t.Run("rejects POST when Sec-Fetch-Site is same-site or cross-site without Origin", func(t *testing.T) {
		for _, sfs := range []string{"same-site", "cross-site"} {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/services", strings.NewReader(`{}`))
			req.Header.Set("Sec-Fetch-Site", sfs)
			req.Header.Set(CSRFHeaderName, "1")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != http.StatusForbidden {
				t.Fatalf("Sec-Fetch-Site=%s: expected 403, got %d", sfs, rec.Code)
			}
		}
	})

	t.Run("rejects POST missing custom CSRF header", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/services", strings.NewReader(`{}`))
		req.Header.Set("Origin", "http://localhost:5173")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 when X-PRIMA-CSRF is missing, got %d", rec.Code)
		}
	})

	t.Run("allows POST with exact Origin and X-PRIMA-CSRF header", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/services", strings.NewReader(`{}`))
		req.Header.Set("Origin", "https://prima.bekasikab.go.id")
		req.Header.Set(CSRFHeaderName, "1")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for valid Origin + CSRF header, got %d", rec.Code)
		}
	})

	t.Run("allows POST with Sec-Fetch-Site same-origin and X-Requested-With", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodDelete, "/api/v1/services/1", nil)
		req.Header.Set("Sec-Fetch-Site", "same-origin")
		req.Header.Set("X-Requested-With", "XMLHttpRequest")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for same-origin + X-Requested-With, got %d", rec.Code)
		}
	})
}

func TestRequireContentType(t *testing.T) {
	okHandler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	h := RequireContentType("/api/v1/services/import-csv")(okHandler)

	t.Run("rejects text/plain JSON body with 415", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"username":"a","password":"b"}`))
		req.Header.Set("Content-Type", "text/plain")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnsupportedMediaType {
			t.Fatalf("expected 415 for text/plain, got %d", rec.Code)
		}
	})

	t.Run("rejects body without Content-Type with 415", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/services", bytes.NewBufferString(`{"name":"test"}`))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnsupportedMediaType {
			t.Fatalf("expected 415 for missing Content-Type on body, got %d", rec.Code)
		}
	})

	t.Run("accepts application/json with charset parameter", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/services", bytes.NewBufferString(`{"name":"test"}`))
		req.Header.Set("Content-Type", "application/json; charset=utf-8")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for application/json; charset=utf-8, got %d", rec.Code)
		}
	})

	t.Run("allows bodyless POST without Content-Type (logout/triggers)", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for bodyless POST, got %d", rec.Code)
		}
	})

	t.Run("allows multipart/form-data on CSV import and rejects JSON there", func(t *testing.T) {
		reqMP := httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", bytes.NewBufferString("--boundary--"))
		reqMP.Header.Set("Content-Type", "multipart/form-data; boundary=boundary")
		recMP := httptest.NewRecorder()
		h.ServeHTTP(recMP, reqMP)
		if recMP.Code != http.StatusOK {
			t.Fatalf("expected 200 for multipart/form-data on import-csv, got %d", recMP.Code)
		}

		reqJSON := httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", bytes.NewBufferString(`{}`))
		reqJSON.Header.Set("Content-Type", "application/json")
		recJSON := httptest.NewRecorder()
		h.ServeHTTP(recJSON, reqJSON)
		if recJSON.Code != http.StatusUnsupportedMediaType {
			t.Fatalf("expected 415 for application/json on import-csv, got %d", recJSON.Code)
		}
	})
}

func TestSecurityHeaders_HSTSOnlyInProduction(t *testing.T) {
	okHandler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	devRec := httptest.NewRecorder()
	SecurityHeadersWithConfig(false)(okHandler).ServeHTTP(devRec, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
	if got := devRec.Header().Get("Strict-Transport-Security"); got != "" {
		t.Fatalf("HSTS must NOT be set in development, got %q", got)
	}

	prodRec := httptest.NewRecorder()
	SecurityHeadersWithConfig(true)(okHandler).ServeHTTP(prodRec, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
	wantHSTS := "max-age=31536000; includeSubDomains"
	if got := prodRec.Header().Get("Strict-Transport-Security"); got != wantHSTS {
		t.Fatalf("HSTS in production = %q, want %q", got, wantHSTS)
	}
}
