package middleware

import "net/http"

// SecurityHeaders menambahkan header keamanan dasar untuk response API JSON (tanpa HSTS).
func SecurityHeaders(next http.Handler) http.Handler {
	return SecurityHeadersWithConfig(false)(next)
}

// SecurityHeadersWithConfig menambahkan header keamanan dasar untuk response API JSON.
// Header Strict-Transport-Security (HSTS) hanya disematkan saat isProduction=true
// agar workflow localhost/development tidak terganggu.
func SecurityHeadersWithConfig(isProduction bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("X-Frame-Options", "DENY")
			h.Set("Referrer-Policy", "no-referrer")
			h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
			h.Set("Cache-Control", "no-store")
			if isProduction {
				h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
			}
			next.ServeHTTP(w, r)
		})
	}
}
