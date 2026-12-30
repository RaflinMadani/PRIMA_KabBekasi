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

func (noopAuthenticator) Me(context.Context, int64) (service.AuthUser, error) {
	return service.AuthUser{}, service.ErrInvalidCredentials
}

func buildUserTestRouter(t *testing.T, mgr handler.UserManager, sso auth.SSOProvider) (http.Handler, *auth.TokenManager) {
	t.Helper()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	tokens := auth.NewTokenManager("test-secret-key-minimum-32-characters-long", time.Hour)
	authHandler := handler.NewAuthHandler(noopAuthenticator{}, logger, false)
	if sso != nil {
		authHandler.SetSSOProvider(sso)
	}
	h := router.New(logger, []string{"http://localhost:5173"}, router.Handlers{
		Auth:   authHandler,
		Users:  handler.NewUserHandler(mgr, logger),
		Tokens: tokens,
	})
	return h, tokens
}

func signRoleCookie(t *testing.T, tokens *auth.TokenManager, id int64, role string) *http.Cookie {
	t.Helper()
	tok, _, err := tokens.Sign(auth.Identity{UserID: id, Username: role, Role: role})
	if err != nil {
		t.Fatalf("sign jwt gagal: %v", err)
	}
	return &http.Cookie{Name: auth.CookieName, Value: tok}
}

func TestUserRoutes_RBACAndEndpoints(t *testing.T) {
	h, tokens := buildUserTestRouter(t, &stubUserManager{}, auth.NewStubSSOProvider(false, "SSO Pemkab Bekasi", ""))

	// 1. Non-admin (tim_csirt & operator_opd) ditolak 403.
	for _, role := range []string{auth.RoleTimCSIRT, auth.RoleOperatorOPD} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/users", nil)
		req.AddCookie(signRoleCookie(t, tokens, 2, role))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("role %s pada GET /users: status=%d, ingin 403", role, rec.Code)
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
	req.AddCookie(adminCookie)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("admin POST /users: status=%d, ingin 201", rec.Code)
	}

	statusBody := bytes.NewBufferString(`{"is_active":false}`)
	req = httptest.NewRequest(http.MethodPatch, "/api/v1/users/5/status", statusBody)
	req.AddCookie(adminCookie)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("admin PATCH /users/5/status: status=%d, ingin 200", rec.Code)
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
