package middleware

import (
	"net/http"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

// RequireAuth memverifikasi JWT dari HttpOnly cookie lalu menyisipkan Identity ke context.
func RequireAuth(tokens *auth.TokenManager) func(http.Handler) http.Handler {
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

			next.ServeHTTP(w, r.WithContext(auth.WithIdentity(r.Context(), identity)))
		})
	}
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
