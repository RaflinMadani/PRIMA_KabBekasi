package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
)

func TestCORSCredentialsAndOrigin(t *testing.T) {
	h := CORS([]string{"http://localhost:5173"})(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// 1. Origin diizinkan: harus mengembalikan Access-Control-Allow-Credentials: true
	req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	req.Header.Set("Origin", "http://localhost:5173")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
		t.Fatalf("expected Allow-Origin http://localhost:5173, got %q", got)
	}
	if got := rec.Header().Get("Access-Control-Allow-Credentials"); got != "true" {
		t.Fatalf("expected Allow-Credentials true, got %q", got)
	}
	if got := rec.Header().Get("Access-Control-Expose-Headers"); got != "X-Request-Id, Retry-After" {
		t.Fatalf("expected Expose-Headers 'X-Request-Id, Retry-After', got %q", got)
	}

	// 2. Preflight OPTIONS dari origin diizinkan
	pre := httptest.NewRequest(http.MethodOptions, "/api/v1/auth/login", nil)
	pre.Header.Set("Origin", "http://localhost:5173")
	pre.Header.Set("Access-Control-Request-Method", "POST")
	preRec := httptest.NewRecorder()
	h.ServeHTTP(preRec, pre)

	if preRec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 for allowed preflight, got %d", preRec.Code)
	}
	if got := preRec.Header().Get("Access-Control-Allow-Credentials"); got != "true" {
		t.Fatalf("expected preflight Allow-Credentials true, got %q", got)
	}

	// 3. Origin tidak terdaftar: tidak boleh dapat header CORS
	bad := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	bad.Header.Set("Origin", "http://evil.example")
	badRec := httptest.NewRecorder()
	h.ServeHTTP(badRec, bad)

	if got := badRec.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("expected empty Allow-Origin for untrusted origin, got %q", got)
	}
}

func TestRequireAuthAndRequireRole(t *testing.T) {
	tokens := auth.NewTokenManager("test_secret_key_minimal_32_characters_long", time.Hour)
	adminOnly := RequireAuth(tokens)(RequireRole(auth.RoleAdminKominfo)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	// Tanpa cookie -> 401
	rec := httptest.NewRecorder()
	adminOnly.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without cookie, got %d", rec.Code)
	}

	// Role operator_opd -> 403
	opd := "Dinas Pendidikan"
	opToken, _, err := tokens.Sign(auth.Identity{UserID: 2, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &opd})
	if err != nil {
		t.Fatalf("sign failed: %v", err)
	}
	reqOp := httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", nil)
	reqOp.AddCookie(&http.Cookie{Name: auth.CookieName, Value: opToken})
	recOp := httptest.NewRecorder()
	adminOnly.ServeHTTP(recOp, reqOp)
	if recOp.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for operator_opd, got %d", recOp.Code)
	}

	// Role admin_kominfo -> 200
	adminToken, _, err := tokens.Sign(auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo})
	if err != nil {
		t.Fatalf("sign failed: %v", err)
	}
	reqAdmin := httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", nil)
	reqAdmin.AddCookie(&http.Cookie{Name: auth.CookieName, Value: adminToken})
	recAdmin := httptest.NewRecorder()
	adminOnly.ServeHTTP(recAdmin, reqAdmin)
	if recAdmin.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin_kominfo, got %d", recAdmin.Code)
	}
}
