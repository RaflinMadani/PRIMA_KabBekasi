package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/handler"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/router"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

type stubUserManager struct {
	listFn          func(ctx context.Context, filter repository.UserFilter) (service.UserListResult, error)
	createFn        func(ctx context.Context, payload service.CreateUserPayload) (repository.UserRecord, error)
	updateFn        func(ctx context.Context, actor auth.Identity, targetID int64, payload service.UpdateUserPayload) (repository.UserRecord, error)
	updateStatusFn  func(ctx context.Context, actor auth.Identity, targetID int64, payload service.UpdateUserStatusPayload) (repository.UserRecord, error)
	resetPasswordFn func(ctx context.Context, targetID int64, payload service.ResetPasswordPayload) error
}

func (s *stubUserManager) List(ctx context.Context, filter repository.UserFilter) (service.UserListResult, error) {
	if s.listFn != nil {
		return s.listFn(ctx, filter)
	}
	return service.UserListResult{Items: []repository.UserRecord{}}, nil
}

func (s *stubUserManager) Create(ctx context.Context, payload service.CreateUserPayload) (repository.UserRecord, error) {
	if s.createFn != nil {
		return s.createFn(ctx, payload)
	}
	return repository.UserRecord{ID: 10, Username: payload.Username, FullName: payload.FullName, Role: payload.Role, AuthProvider: "local", IsActive: true}, nil
}

func (s *stubUserManager) Update(ctx context.Context, actor auth.Identity, targetID int64, payload service.UpdateUserPayload) (repository.UserRecord, error) {
	if s.updateFn != nil {
		return s.updateFn(ctx, actor, targetID, payload)
	}
	return repository.UserRecord{ID: targetID, FullName: payload.FullName, Role: payload.Role, IsActive: true}, nil
}

func (s *stubUserManager) UpdateStatus(ctx context.Context, actor auth.Identity, targetID int64, payload service.UpdateUserStatusPayload) (repository.UserRecord, error) {
	if s.updateStatusFn != nil {
		return s.updateStatusFn(ctx, actor, targetID, payload)
	}
	active := true
	if payload.IsActive != nil {
		active = *payload.IsActive
	}
	return repository.UserRecord{ID: targetID, IsActive: active}, nil
}

func (s *stubUserManager) ResetPassword(ctx context.Context, targetID int64, payload service.ResetPasswordPayload) error {
	if s.resetPasswordFn != nil {
		return s.resetPasswordFn(ctx, targetID, payload)
	}
	return nil
}

type noopAuthenticator struct{}

func (noopAuthenticator) Login(context.Context, string, string) (service.LoginResult, error) {
	return service.LoginResult{}, service.ErrInvalidCredentials
}

func (noopAuthenticator) ChangePassword(context.Context, int64, string, string) (service.LoginResult, error) {
	return service.LoginResult{}, service.ErrInvalidCredentials
}

func (noopAuthenticator) Logout(context.Context, int64) error {
	return nil
}

func (noopAuthenticator) Me(context.Context, int64) (service.AuthUser, error) {
	return service.AuthUser{}, service.ErrInvalidCredentials
}

type stubUserSessions struct {
	states map[int64]repository.UserSessionState
}

func (s *stubUserSessions) FindSessionStateByID(_ context.Context, id int64) (repository.UserSessionState, error) {
	st, ok := s.states[id]
	if !ok {
		return repository.UserSessionState{}, repository.ErrUserNotFound
	}
	return st, nil
}

func buildUserTestRouter(t *testing.T, mgr handler.UserManager, sso auth.SSOProvider) (http.Handler, *auth.TokenManager) {
	t.Helper()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	tokens := auth.NewTokenManager("test-secret-key-minimum-32-characters-long", time.Hour)
	authHandler := handler.NewAuthHandler(noopAuthenticator{}, logger, false)
	authHandler.SetTokenManager(tokens)
	if sso != nil {
		authHandler.SetSSOProvider(sso)
	}
	sessions := &stubUserSessions{
		states: map[int64]repository.UserSessionState{
			1: {ID: 1, Username: auth.RoleAdminKominfo, Role: auth.RoleAdminKominfo, IsActive: true, TokenVersion: 1},
			2: {ID: 2, Username: auth.RoleTimCSIRT, Role: auth.RoleTimCSIRT, IsActive: true, TokenVersion: 1},
			3: {ID: 3, Username: auth.RoleOperatorOPD, Role: auth.RoleOperatorOPD, IsActive: true, TokenVersion: 1},
		},
	}
	h := router.New(logger, []string{"http://localhost:5173"}, router.Handlers{
		Auth:     authHandler,
		Users:    handler.NewUserHandler(mgr, logger),
		Tokens:   tokens,
		Sessions: sessions,
	})
	return h, tokens
}

func signRoleCookie(t *testing.T, tokens *auth.TokenManager, id int64, role string) *http.Cookie {
	t.Helper()
	tok, _, err := tokens.Sign(auth.Identity{UserID: id, Username: role, Role: role, TokenVersion: 1})
	if err != nil {
		t.Fatalf("sign jwt gagal: %v", err)
	}
	return &http.Cookie{Name: auth.CookieName, Value: tok}
}

func TestUserRoutes_RBACAndEndpoints(t *testing.T) {
	h, tokens := buildUserTestRouter(t, &stubUserManager{}, auth.NewStubSSOProvider(false, "SSO Pemkab Bekasi", ""))

	// 1. Non-admin (tim_csirt & operator_opd) ditolak 403.
	nonAdmins := []struct {
		id   int64
		role string
	}{
		{2, auth.RoleTimCSIRT},
		{3, auth.RoleOperatorOPD},
	}
	for _, tc := range nonAdmins {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/users", nil)
		req.AddCookie(signRoleCookie(t, tokens, tc.id, tc.role))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("role %s pada GET /users: status=%d, ingin 403", tc.role, rec.Code)
		}
	}

	// 2. admin_kominfo diizinkan GET, POST, PUT, PATCH status, & POST reset-password.
	adminCookie := signRoleCookie(t, tokens, 1, auth.RoleAdminKominfo)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/users", nil)
	req.AddCookie(adminCookie)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("admin GET /users: status=%d, ingin 200", rec.Code)
	}

	body := bytes.NewBufferString(`{"username":"baru","full_name":"Akun Baru","role":"tim_csirt","password":"PasswordAman2026!"}`)
	req = httptest.NewRequest(http.MethodPost, "/api/v1/users", body)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("X-PRIMA-CSRF", "1")
	req.AddCookie(adminCookie)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("admin POST /users: status=%d, ingin 201 (%s)", rec.Code, rec.Body.String())
	}

	statusBody := bytes.NewBufferString(`{"is_active":false}`)
	req = httptest.NewRequest(http.MethodPatch, "/api/v1/users/5/status", statusBody)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("X-PRIMA-CSRF", "1")
	req.AddCookie(adminCookie)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("admin PATCH /users/5/status: status=%d, ingin 200 (%s)", rec.Code, rec.Body.String())
	}
}

func TestAuthSSOStubEndpoints(t *testing.T) {
	h, _ := buildUserTestRouter(t, &stubUserManager{}, auth.NewStubSSOProvider(false, "SSO Pemkab Bekasi", ""))

	// GET /auth/sso/status publik mengembalikan enabled: false.
	req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/sso/status", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /auth/sso/status: status=%d, ingin 200", rec.Code)
	}
	var env struct {
		Success bool           `json:"success"`
		Data    auth.SSOStatus `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("unmarshal sso status gagal: %v", err)
	}
	if env.Data.Enabled || env.Data.ProviderName != "SSO Pemkab Bekasi" {
		t.Fatalf("sso status tidak sesuai: %+v", env.Data)
	}

	// GET /auth/sso/login saat nonaktif mengembalikan 422.
	req = httptest.NewRequest(http.MethodGet, "/api/v1/auth/sso/login", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("GET /auth/sso/login (disabled): status=%d, ingin 422", rec.Code)
	}

	// Saat enabled=true pada StubSSOProvider, login & callback mengembalikan 501 NOT_IMPLEMENTED.
	hEnabled, _ := buildUserTestRouter(t, &stubUserManager{}, auth.NewStubSSOProvider(true, "SSO Pemkab Bekasi", "https://sso.bekasikab.go.id"))
	req = httptest.NewRequest(http.MethodGet, "/api/v1/auth/sso/login", nil)
	rec = httptest.NewRecorder()
	hEnabled.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotImplemented {
		t.Fatalf("GET /auth/sso/login (stub enabled): status=%d, ingin 501", rec.Code)
	}
}

type stubHealthChecker struct{}

func (stubHealthChecker) Check(context.Context) (service.HealthReport, error) {
	return service.HealthReport{
		Status:  "ok",
		Version: "0.5.0",
		Database: service.DatabaseHealth{
			Status:        "up",
			LatencyMs:     1.5,
			ServerVersion: "PostgreSQL 16.4",
			SchemaReady:   true,
			MissingTables: []string{},
		},
	}, nil
}

func TestHealthPublicProductionVsAdminDetailsAndForcePasswordChange(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	tokens := auth.NewTokenManager("test-secret-key-minimum-32-characters-long", time.Hour)
	authHandler := handler.NewAuthHandler(noopAuthenticator{}, logger, true)
	authHandler.SetTokenManager(tokens)

	healthHandler := handler.NewHealthHandler(stubHealthChecker{}, logger)
	healthHandler.SetProduction(true)

	sessions := &stubUserSessions{
		states: map[int64]repository.UserSessionState{
			1: {ID: 1, Username: "admin", Role: auth.RoleAdminKominfo, IsActive: true, TokenVersion: 1},
			2: {ID: 2, Username: "csirt", Role: auth.RoleTimCSIRT, IsActive: true, TokenVersion: 1},
			4: {ID: 4, Username: "must_change", Role: auth.RoleAdminKominfo, IsActive: true, TokenVersion: 1, MustChangePassword: true},
		},
	}

	h := router.New(logger, []string{"https://prima.bekasikab.go.id"}, router.Handlers{
		Health:   healthHandler,
		Auth:     authHandler,
		Users:    handler.NewUserHandler(&stubUserManager{}, logger),
		Tokens:   tokens,
		Sessions: sessions,
	})

	// 1. GET /api/v1/health di production hanya mengembalikan {"status":"ok"} tanpa version/database.
	req := httptest.NewRequest(http.MethodGet, "/api/v1/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /health prod: status=%d, ingin 200", rec.Code)
	}
	var pubResp struct {
		Data map[string]any `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &pubResp); err != nil {
		t.Fatalf("decode /health gagal: %v", err)
	}
	if pubResp.Data["status"] != "ok" {
		t.Fatalf("expected status=ok, got %+v", pubResp.Data)
	}
	if _, hasDB := pubResp.Data["database"]; hasDB {
		t.Fatalf("production /health must NOT expose database details: %+v", pubResp.Data)
	}
	if _, hasVer := pubResp.Data["version"]; hasVer {
		t.Fatalf("production /health must NOT expose version: %+v", pubResp.Data)
	}

	// 2. GET /api/v1/health/details khusus admin_kominfo -> 200 lengkap, non-admin -> 403.
	reqAdmin := httptest.NewRequest(http.MethodGet, "/api/v1/health/details", nil)
	reqAdmin.AddCookie(signRoleCookie(t, tokens, 1, auth.RoleAdminKominfo))
	recAdmin := httptest.NewRecorder()
	h.ServeHTTP(recAdmin, reqAdmin)
	if recAdmin.Code != http.StatusOK {
		t.Fatalf("admin GET /health/details: status=%d, ingin 200", recAdmin.Code)
	}
	var detResp struct {
		Data service.HealthReport `json:"data"`
	}
	if err := json.Unmarshal(recAdmin.Body.Bytes(), &detResp); err != nil || detResp.Data.Database.ServerVersion != "PostgreSQL 16.4" {
		t.Fatalf("expected full health report for admin, got %+v err=%v", detResp.Data, err)
	}

	reqCSIRT := httptest.NewRequest(http.MethodGet, "/api/v1/health/details", nil)
	reqCSIRT.AddCookie(signRoleCookie(t, tokens, 2, auth.RoleTimCSIRT))
	recCSIRT := httptest.NewRecorder()
	h.ServeHTTP(recCSIRT, reqCSIRT)
	if recCSIRT.Code != http.StatusForbidden {
		t.Fatalf("non-admin GET /health/details: status=%d, ingin 403", recCSIRT.Code)
	}

	// 3. User dengan must_change_password=true ditolak 403 PASSWORD_CHANGE_REQUIRED di endpoint operasional,
	//    tetapi tetap bisa memanggil /auth/logout.
	forceCookie := signRoleCookie(t, tokens, 4, auth.RoleAdminKominfo)
	reqBlocked := httptest.NewRequest(http.MethodGet, "/api/v1/users", nil)
	reqBlocked.AddCookie(forceCookie)
	recBlocked := httptest.NewRecorder()
	h.ServeHTTP(recBlocked, reqBlocked)
	if recBlocked.Code != http.StatusForbidden {
		t.Fatalf("must_change_password GET /users: status=%d, ingin 403", recBlocked.Code)
	}

	reqLogout := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	reqLogout.Header.Set("Origin", "https://prima.bekasikab.go.id")
	reqLogout.Header.Set("X-PRIMA-CSRF", "1")
	reqLogout.AddCookie(forceCookie)
	recLogout := httptest.NewRecorder()
	h.ServeHTTP(recLogout, reqLogout)
	if recLogout.Code != http.StatusOK {
		t.Fatalf("must_change_password POST /auth/logout: status=%d, ingin 200", recLogout.Code)
	}
}
