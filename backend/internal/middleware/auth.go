package middleware

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

// SessionValidator menyediakan lookup status sesi live user dari database untuk RequireAuth.
type SessionValidator interface {
	FindSessionStateByID(ctx context.Context, id int64) (repository.UserSessionState, error)
}

// RequireAuth memverifikasi JWT dari HttpOnly cookie, memeriksa status aktif dan token_version
// secara live terhadap database, lalu menyisipkan Identity tersinkronisasi ke context.
func RequireAuth(tokens *auth.TokenManager, sessions SessionValidator) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			cookie, err := r.Cookie(auth.CookieName)
			if err != nil || cookie.Value == "" {
				httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized,
					"Silakan login terlebih dahulu")
				return
			}

			identity, err := tokens.Verify(cookie.Value)
			if err != nil {
				httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized,
					"Sesi tidak valid atau sudah berakhir, silakan login kembali")
				return
			}

			if sessions == nil {
				slog.Error("validator sesi server belum terkonfigurasi",
					"request_id", chimw.GetReqID(r.Context()),
				)
				httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal,
					httpx.DefaultInternalErrorMessage)
				return
			}

			state, err := sessions.FindSessionStateByID(r.Context(), identity.UserID)
			if err != nil {
				if errors.Is(err, repository.ErrUserNotFound) {
					httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized,
						"Sesi Anda telah berakhir. Silakan masuk kembali.")
					return
				}
				slog.Error("gagal memverifikasi status sesi pengguna",
					"request_id", chimw.GetReqID(r.Context()),
					"user_id", identity.UserID,
					"error", err,
				)
				httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal,
					httpx.DefaultInternalErrorMessage)
				return
			}

			if !state.IsActive || state.TokenVersion != identity.TokenVersion || !auth.IsValidRole(state.Role) {
				httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized,
					"Sesi tidak valid atau sudah berakhir, silakan login kembali")
				return
			}

			liveIdentity := auth.Identity{
				UserID:             state.ID,
				Username:           state.Username,
				Role:               state.Role,
				OPDName:            state.OPDName,
				TokenVersion:       state.TokenVersion,
				MustChangePassword: state.MustChangePassword,
			}

			next.ServeHTTP(w, r.WithContext(auth.WithIdentity(r.Context(), liveIdentity)))
		})
	}
}

// EnforcePasswordChanged menolak akses endpoint operasional saat pengguna wajib mengganti kata sandi
// pasca reset oleh admin (kecuali endpoint /auth/me, /auth/logout, dan /auth/change-password).
func EnforcePasswordChanged(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		identity, ok := auth.FromContext(r.Context())
		if ok && identity.MustChangePassword {
			httpx.Error(w, http.StatusForbidden, httpx.CodePasswordChangeRequired,
				"Kata sandi Anda wajib diperbarui terlebih dahulu sebelum mengakses sistem")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// RequireRole membatasi akses endpoint hanya untuk role yang ditentukan.
// Middleware ini harus dipasang setelah RequireAuth.
func RequireRole(allowedRoles ...string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(allowedRoles))
	for _, role := range allowedRoles {
		allowed[role] = struct{}{}
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			identity, ok := auth.FromContext(r.Context())
			if !ok {
				httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized,
					"Silakan login terlebih dahulu")
				return
			}

			if _, permitted := allowed[identity.Role]; !permitted {
				httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden,
					"Anda tidak memiliki hak akses untuk tindakan ini")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}
