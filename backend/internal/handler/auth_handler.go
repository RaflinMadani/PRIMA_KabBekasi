package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// Authenticator adalah kontrak service yang dibutuhkan AuthHandler.
type Authenticator interface {
	Login(ctx context.Context, username, password string) (service.LoginResult, error)
	Me(ctx context.Context, userID int64) (service.AuthUser, error)
}

// AuthHandler melayani endpoint login, logout, profil pengguna aktif, dan stub SSO.
type AuthHandler struct {
	svc          Authenticator
	sso          auth.SSOProvider
	logger       *slog.Logger
	secureCookie bool
}

// NewAuthHandler membuat AuthHandler.
func NewAuthHandler(svc Authenticator, logger *slog.Logger, secureCookie bool) *AuthHandler {
	return &AuthHandler{
		svc:          svc,
		sso:          auth.NewStubSSOProvider(false, "", ""),
		logger:       logger,
		secureCookie: secureCookie,
	}
}

// SetSSOProvider menyuntikkan implementasi SSOProvider (opsional, default StubSSOProvider nonaktif).
func (h *AuthHandler) SetSSOProvider(provider auth.SSOProvider) {
	if provider != nil {
		h.sso = provider
	}
}

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

// Login menangani POST /api/v1/auth/login.
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	result, err := h.svc.Login(r.Context(), req.Username, req.Password)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrValidation):
			httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, "Username dan password wajib diisi")
		case errors.Is(err, service.ErrInvalidCredentials):
			httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Username atau password salah")
		case errors.Is(err, service.ErrAccountInactive):
			httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, "Akun Anda sedang dinonaktifkan")
		case errors.Is(err, service.ErrLocalLoginNotAllowed):
			httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, err.Error())
		default:
			h.logger.Error("gagal login", "request_id", chimw.GetReqID(r.Context()), "error", err)
			httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan saat proses login")
		}
		return
	}

	maxAge := int(time.Until(result.ExpiresAt).Seconds())
	if maxAge < 0 {
		maxAge = 0
	}
	http.SetCookie(w, &http.Cookie{
		Name:     auth.CookieName,
		Value:    result.Token,
		Path:     "/",
		Expires:  result.ExpiresAt,
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   h.secureCookie,
		SameSite: http.SameSiteLaxMode,
	})

	httpx.OK(w, http.StatusOK, "Login berhasil", result.User, nil)
}

// Logout menangani POST /api/v1/auth/logout.
func (h *AuthHandler) Logout(w http.ResponseWriter, _ *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     auth.CookieName,
		Value:    "",
		Path:     "/",
		Expires:  time.Unix(0, 0).UTC(),
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.secureCookie,
		SameSite: http.SameSiteLaxMode,
	})

	httpx.OK(w, http.StatusOK, "Logout berhasil", nil, nil)
}

// Me menangani GET /api/v1/auth/me.
func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	identity, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	user, err := h.svc.Me(r.Context(), identity.UserID)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrInvalidCredentials):
			httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Sesi tidak valid, silakan login kembali")
		case errors.Is(err, service.ErrAccountInactive):
			httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, "Akun Anda sedang dinonaktifkan")
		default:
			h.logger.Error("gagal mengambil profil user", "request_id", chimw.GetReqID(r.Context()), "error", err)
			httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan saat mengambil profil pengguna")
		}
		return
	}

	httpx.OK(w, http.StatusOK, "Profil pengguna aktif", user, nil)
}

// SSOStatus menangani GET /api/v1/auth/sso/status (publik).
func (h *AuthHandler) SSOStatus(w http.ResponseWriter, _ *http.Request) {
	httpx.OK(w, http.StatusOK, "Status integrasi SSO berhasil diambil", h.sso.Status(), nil)
}

// SSOLogin menangani GET /api/v1/auth/sso/login (stub terisolasi siap OAuth2/OIDC).
func (h *AuthHandler) SSOLogin(w http.ResponseWriter, r *http.Request) {
	state := r.URL.Query().Get("state")
	authorizeURL, err := h.sso.BuildAuthorizeURL(state)
	if err != nil {
		h.writeSSOError(w, r, err)
		return
	}
	http.Redirect(w, r, authorizeURL, http.StatusFound)
}

// SSOCallback menangani GET /api/v1/auth/sso/callback (stub terisolasi siap OAuth2/OIDC).
func (h *AuthHandler) SSOCallback(w http.ResponseWriter, r *http.Request) {
	code := r.URL.Query().Get("code")
	_, err := h.sso.ExchangeCode(r.Context(), code)
	if err != nil {
		h.writeSSOError(w, r, err)
		return
	}
	httpx.Error(w, http.StatusNotImplemented, httpx.CodeNotImplemented, "Pertukaran sesi SSO belum diaktifkan")
}

func (h *AuthHandler) writeSSOError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, auth.ErrSSODisabled):
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, "Autentikasi SSO belum diaktifkan pada server ini")
	case errors.Is(err, auth.ErrSSONotImplemented):
		httpx.Error(w, http.StatusNotImplemented, httpx.CodeNotImplemented, "Adapter integrasi SSO OAuth2/OIDC belum dikonfigurasi")
	default:
		h.logger.Error("gagal memproses permintaan SSO", "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan saat memproses autentikasi SSO")
	}
}
