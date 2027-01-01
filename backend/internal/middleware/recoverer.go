package middleware

import (
	"log/slog"
	"net/http"
	"runtime/debug"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

// Recoverer menangkap panic di handler, mencatat stack trace ke log,
// dan mengembalikan response JSON 500 standar tanpa membocorkan detail ke klien.
func Recoverer(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				rec := recover()
				if rec == nil {
					return
				}
				if rec == http.ErrAbortHandler {
					panic(rec)
				}
				logger.Error("panic pada handler",
					"request_id", chimw.GetReqID(r.Context()),
					"panic", rec,
					"stack", string(debug.Stack()),
				)
				httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, httpx.DefaultInternalErrorMessage)
			}()
			next.ServeHTTP(w, r)
		})
	}
}
