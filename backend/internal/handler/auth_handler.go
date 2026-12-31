package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// Authenticator adalah kontrak service yang dibutuhkan AuthHandler.
type Authenticator interface {
	Login(ctx context.Context, username, password string) (service.LoginResult, error)
	ChangePassword(ctx context.Context, userID int64, currentPassword, newPassword string) (service.LoginResult, error)
	Logout(ctx context.Context, userID int64) error
	Me(ctx context.Context, userID int64) (service.AuthUser, error)
}

// AuthHandler melayani endpoint login, logout, ganti password, profil pengguna aktif, dan stub SSO.
type AuthHandler struct {
	svc          Authenticator
	tokens       *auth.TokenManager
	sso          auth.SSOProvider
	audit        AuditRecorder
	clientIP     ClientIPFunc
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

// SetTokenManager menyuntikkan TokenManager agar Logout dapat memverifikasi cookie
// dan mencabut token_version di database secara atomik.
func (h *AuthHandler) SetTokenManager(tokens *auth.TokenManager) {
	h.tokens = tokens
}

// SetSSOProvider menyuntikkan implementasi SSOProvider (opsional, default StubSSOProvider nonaktif).
func (h *AuthHandler) SetSSOProvider(provider auth.SSOProvider) {
	if provider != nil {
		h.sso = provider
	}
}

// SetAudit menyuntikkan AuditRecorder dan extractor IP klien yang konsisten dengan rate limiter.
func (h *AuthHandler) SetAudit(audit AuditRecorder, clientIP ClientIPFunc) {
	h.audit = audit
	h.clientIP = clientIP
}

func (h *AuthHandler) extractIP(r *http.Request) string {
	if h.clientIP != nil {
		return h.clientIP(r)
	}
	return r.RemoteAddr
}

func (h *AuthHandler) setSessionCookie(w http.ResponseWriter, token string, expiresAt time.Time) {
	maxAge := int(time.Until(expiresAt).Seconds())
	if maxAge < 0 {
		maxAge = 0
	}
	http.SetCookie(w, &http.Cookie{
		Name:     auth.CookieName,
		Value:    token,
		Path:     "/",
		Expires:  expiresAt,
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   h.secureCookie,
		SameSite: http.SameSiteLaxMode,
	})
}

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type changePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

// Login menangani POST /api/v1/auth/login.
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	normalizedUsername := strings.ToLower(strings.TrimSpace(req.Username))
	ip := h.extractIP(r)
	ua := r.UserAgent()

	result, err := h.svc.Login(r.Context(), req.Username, req.Password)
	if err != nil {
		reason, targetUserID := service.LoginFailureReason(err)
		recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
			ActorUserID:   targetUserID,
			ActorUsername: normalizedUsername,
			Action:        "auth.login",
			TargetType:    "user",
			TargetID:      formatOptInt64(targetUserID),
			IPAddress:     ip,
			UserAgent:     ua,
			Status:        repository.AuditStatusFailure,
			Summary:       "Percobaan login gagal",
			Metadata: map[string]any{
				"reason": reason,
			},
		})

		switch {
		case errors.Is(err, service.ErrValidation):
			httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, "Username dan password wajib diisi")
		case errors.Is(err, service.ErrInvalidCredentials),
			errors.Is(err, service.ErrAccountInactive),
			errors.Is(err, service.ErrLocalLoginNotAllowed):
			// Pesan & status generik 401 untuk mencegah username/status/provider enumeration.
			httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Username atau password salah")
		default:
			h.logger.Error("gagal login", "request_id", chimw.GetReqID(r.Context()), "error", err)
			httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan saat proses login")
		}
		return
	}

	uid := result.User.ID
	recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
		ActorUserID:   &uid,
		ActorUsername: result.User.Username,
		Action:        "auth.login",
		TargetType:    "user",
		TargetID:      strconv.FormatInt(uid, 10),
		IPAddress:     ip,
		UserAgent:     ua,
		Status:        repository.AuditStatusSuccess,
		Summary:       "Login berhasil",
		Metadata: map[string]any{
			"role":                 result.User.Role,
			"must_change_password": result.User.MustChangePassword,
		},
	})

	h.setSessionCookie(w, result.Token, result.ExpiresAt)
	httpx.OK(w, http.StatusOK, "Login berhasil", result.User, nil)
}

// ChangePassword menangani POST /api/v1/auth/change-password untuk pengguna terautentikasi.
func (h *AuthHandler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	identity, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	var req changePasswordRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	uid := identity.UserID
	ip := h.extractIP(r)
	ua := r.UserAgent()

	result, err := h.svc.ChangePassword(r.Context(), identity.UserID, req.CurrentPassword, req.NewPassword)
	if err != nil {
		recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
			ActorUserID:   &uid,
			ActorUsername: identity.Username,
			Action:        "auth.change_password",
			TargetType:    "user",
			TargetID:      strconv.FormatInt(uid, 10),
			IPAddress:     ip,
			UserAgent:     ua,
			Status:        repository.AuditStatusFailure,
			Summary:       "Gagal mengganti kata sandi mandiri",
		})
		switch {
		case errors.Is(err, service.ErrValidation):
			msg := strings.TrimPrefix(err.Error(), service.ErrValidation.Error()+": ")
			httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, msg)
		case errors.Is(err, service.ErrInvalidCredentials):
			httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Kata sandi lama tidak sesuai")
		case errors.Is(err, service.ErrAccountInactive):
			httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, "Akun Anda sedang dinonaktifkan")
		default:
			h.logger.Error("gagal mengganti kata sandi", "request_id", chimw.GetReqID(r.Context()), "error", err)
			httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan saat mengganti kata sandi")
		}
		return
	}

	recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
		ActorUserID:   &uid,
		ActorUsername: result.User.Username,
		Action:        "auth.change_password",
		TargetType:    "user",
		TargetID:      strconv.FormatInt(uid, 10),
		IPAddress:     ip,
		UserAgent:     ua,
		Status:        repository.AuditStatusSuccess,
		Summary:       "Kata sandi mandiri berhasil diperbarui dan sesi lama dicabut",
	})

	h.setSessionCookie(w, result.Token, result.ExpiresAt)
	httpx.OK(w, http.StatusOK, "Kata sandi berhasil diperbarui", result.User, nil)
}

// Logout menangani POST /api/v1/auth/logout.
func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	if h.tokens != nil {
		if cookie, err := r.Cookie(auth.CookieName); err == nil && cookie.Value != "" {
			if identity, verifyErr := h.tokens.Verify(cookie.Value); verifyErr == nil {
				uid := identity.UserID
				if err := h.svc.Logout(r.Context(), identity.UserID); err != nil {
					h.logger.Error("gagal mencabut token_version saat logout",
						"request_id", chimw.GetReqID(r.Context()),
						"user_id", identity.UserID,
						"error", err,
					)
				}
				recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
					ActorUserID:   &uid,
					ActorUsername: identity.Username,
					Action:        "auth.logout",
					TargetType:    "user",
					TargetID:      strconv.FormatInt(uid, 10),
					IPAddress:     h.extractIP(r),
					UserAgent:     r.UserAgent(),
					Status:        repository.AuditStatusSuccess,
					Summary:       "Logout dan revokasi sesi berhasil",
				})
			}
		}
	}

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

func formatOptInt64(v *int64) string {
	if v == nil || *v <= 0 {
		return ""
	}
	return strconv.FormatInt(*v, 10)
}
