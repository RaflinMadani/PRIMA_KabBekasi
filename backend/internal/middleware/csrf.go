package middleware

import (
	"mime"
	"net/http"
	"strings"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

// CSRFHeaderName adalah nama custom header anti-CSRF yang dikirim frontend pada seluruh request mutasi.
const CSRFHeaderName = "X-PRIMA-CSRF"

// CSRFProtection melindungi seluruh endpoint mutasi (POST, PUT, PATCH, DELETE) yang diautentikasi
// dengan HttpOnly cookie dari serangan CSRF lintas-origin maupun lintas-subdomain (same-site).
//
// Lapisan verifikasi:
//  1. Bila header Origin ada, nilainya wajib cocok persis dengan daftar allowedOrigins.
//  2. Bila header Origin tidak ada, header Sec-Fetch-Site (jika ada) wajib bernilai "same-origin"
//     (menolak "cross-site" dan "same-site" dari subdomain saudara pada eTLD+1 yang sama).
//  3. Wajib menyertakan custom header X-PRIMA-CSRF: 1 atau X-Requested-With: XMLHttpRequest,
//     sehingga browser tidak dapat menembakkan form/simple request tanpa lolos CORS preflight.
func CSRFProtection(allowedOrigins []string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	for _, o := range allowedOrigins {
		trimmed := strings.TrimRight(strings.TrimSpace(o), "/")
		if trimmed != "" {
			allowed[trimmed] = struct{}{}
		}
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if isSafeMethod(r.Method) {
				next.ServeHTTP(w, r)
				return
			}

			origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/")
			if origin != "" {
				if _, ok := allowed[origin]; !ok {
					httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden,
						"Permintaan ditolak karena asal permintaan tidak diizinkan. Muat ulang halaman lalu coba lagi.")
					return
				}
			} else if sfs := strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")); sfs != "" {
				if !strings.EqualFold(sfs, "same-origin") {
					httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden,
						"Permintaan ditolak karena asal permintaan tidak diizinkan. Muat ulang halaman lalu coba lagi.")
					return
				}
			}

			primaHeader := strings.TrimSpace(r.Header.Get(CSRFHeaderName))
			xrwHeader := strings.TrimSpace(r.Header.Get("X-Requested-With"))
			if primaHeader != "1" && !strings.EqualFold(xrwHeader, "XMLHttpRequest") {
				httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden,
					"Permintaan ditolak demi keamanan sesi. Muat ulang halaman lalu coba lagi.")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// RequireContentType mewajibkan media type application/json pada seluruh request mutasi
// yang membawa body, dan multipart/form-data khusus untuk daftar multipartPaths.
// Request mutasi tanpa body (Content-Length == 0, tanpa Transfer-Encoding & tanpa Content-Type)
// tetap diizinkan agar endpoint seperti logout atau trigger tanpa payload tetap berjalan normal.
func RequireContentType(multipartPaths ...string) func(http.Handler) http.Handler {
	multipartSet := make(map[string]struct{}, len(multipartPaths))
	for _, p := range multipartPaths {
		multipartSet[strings.TrimRight(strings.TrimSpace(p), "/")] = struct{}{}
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if isSafeMethod(r.Method) {
				next.ServeHTTP(w, r)
				return
			}

			cleanPath := strings.TrimRight(r.URL.Path, "/")
			rawCT := strings.TrimSpace(r.Header.Get("Content-Type"))

			if _, isMultipart := multipartSet[cleanPath]; isMultipart {
				mediaType, _, err := mime.ParseMediaType(rawCT)
				if err != nil || !strings.EqualFold(mediaType, "multipart/form-data") {
					httpx.Error(w, http.StatusUnsupportedMediaType, httpx.CodeUnsupportedMediaType,
						"Format unggahan berkas tidak didukung. Gunakan formulir unggah yang tersedia.")
					return
				}
				next.ServeHTTP(w, r)
				return
			}

			// Izinkan request mutasi yang benar-benar tidak membawa body maupun header Content-Type.
			hasBody := r.ContentLength > 0 || len(r.TransferEncoding) > 0 || r.ContentLength == -1
			if !hasBody && rawCT == "" {
				next.ServeHTTP(w, r)
				return
			}

			mediaType, _, err := mime.ParseMediaType(rawCT)
			if err != nil || !strings.EqualFold(mediaType, "application/json") {
				httpx.Error(w, http.StatusUnsupportedMediaType, httpx.CodeUnsupportedMediaType,
					"Format data yang dikirim tidak didukung oleh sistem.")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func isSafeMethod(method string) bool {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodOptions, http.MethodTrace:
		return true
	default:
		return false
	}
}
