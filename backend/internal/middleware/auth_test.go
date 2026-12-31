package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

type stubSessionValidator struct {
	states map[int64]repository.UserSessionState
}

func (s *stubSessionValidator) FindSessionStateByID(_ context.Context, id int64) (repository.UserSessionState, error) {
	st, ok := s.states[id]
	if !ok {
		return repository.UserSessionState{}, repository.ErrUserNotFound
	}
	return st, nil
}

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
	secret := "test_secret_key_minimal_32_characters_long"
	tokens := auth.NewTokenManager(secret, time.Hour)
	opd := "Dinas Pendidikan"
	sessions := &stubSessionValidator{
		states: map[int64]repository.UserSessionState{
			1: {ID: 1, Username: "admin", Role: auth.RoleAdminKominfo, IsActive: true, TokenVersion: 1},
			2: {ID: 2, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &opd, IsActive: true, TokenVersion: 1},
		},
	}

	adminOnly := RequireAuth(tokens, sessions)(RequireRole(auth.RoleAdminKominfo)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	// Tanpa cookie -> 401
	rec := httptest.NewRecorder()
	adminOnly.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without cookie, got %d", rec.Code)
	}

	// Role operator_opd -> 403
	opToken, _, err := tokens.Sign(auth.Identity{UserID: 2, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &opd, TokenVersion: 1})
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
	adminToken, _, err := tokens.Sign(auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo, TokenVersion: 1})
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

	// Token lama tanpa klaim token_version -> 401
	legacyClaims := jwt.MapClaims{
		"uid":      1,
		"username": "admin",
		"role":     auth.RoleAdminKominfo,
		"iss":      "prima-api",
		"exp":      time.Now().Add(time.Hour).Unix(),
	}
	legacyTok, err := jwt.NewWithClaims(jwt.SigningMethodHS256, legacyClaims).SignedString([]byte(secret))
	if err != nil {
		t.Fatalf("sign legacy token failed: %v", err)
	}
	reqLegacy := httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", nil)
	reqLegacy.AddCookie(&http.Cookie{Name: auth.CookieName, Value: legacyTok})
	recLegacy := httptest.NewRecorder()
	adminOnly.ServeHTTP(recLegacy, reqLegacy)
	if recLegacy.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for legacy token missing token_version, got %d", recLegacy.Code)
	}

	// Revokasi via kenaikan token_version (logout / reset password / ubah role) -> 401
	st := sessions.states[1]
	st.TokenVersion = 2
	sessions.states[1] = st
	reqRevoked := httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", nil)
	reqRevoked.AddCookie(&http.Cookie{Name: auth.CookieName, Value: adminToken})
	recRevoked := httptest.NewRecorder()
	adminOnly.ServeHTTP(recRevoked, reqRevoked)
	if recRevoked.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 after token_version incremented, got %d", recRevoked.Code)
	}

	// Akun dinonaktifkan (is_active = false) -> 401 meski token_version cocok
	st.IsActive = false
	sessions.states[1] = st
	freshToken, _, _ := tokens.Sign(auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo, TokenVersion: 2})
	reqInactive := httptest.NewRequest(http.MethodPost, "/api/v1/services/import-csv", nil)
	reqInactive.AddCookie(&http.Cookie{Name: auth.CookieName, Value: freshToken})
	recInactive := httptest.NewRecorder()
	adminOnly.ServeHTTP(recInactive, reqInactive)
	if recInactive.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for inactive account, got %d", recInactive.Code)
	}
}
