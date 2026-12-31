// Package router merakit middleware global dan mendaftarkan seluruh route API.
package router

import (
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/handler"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/middleware"
)

// Handlers mengelompokkan semua handler yang didaftarkan ke router.
type Handlers struct {
	Health           *handler.HealthHandler
	Auth             *handler.AuthHandler
	Services         *handler.ServiceHandler
	Monitoring       *handler.MonitoringHandler
	Hygiene          *handler.HygieneHandler
	Similarity       *handler.SimilarityHandler
	Tickets          *handler.TicketHandler
	Reports          *handler.ReportHandler
	Notifications    *handler.NotificationHandler
	Users            *handler.UserHandler
	Audit            *handler.AuditHandler
	Tokens           *auth.TokenManager
	Sessions         middleware.SessionValidator
	IsProduction     bool
	LoginRateLimit   func(http.Handler) http.Handler
	CheckRateLimit   func(http.Handler) http.Handler
	HeavyRateLimit   func(http.Handler) http.Handler
	ReportsRateLimit func(http.Handler) http.Handler
}

func withOptionalMiddleware(mw func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	if mw != nil {
		return mw
	}
	return func(next http.Handler) http.Handler { return next }
}

// New membuat http.Handler utama aplikasi.
func New(logger *slog.Logger, allowedOrigins []string, h Handlers) http.Handler {
	r := chi.NewRouter()

	// Urutan penting: RequestID → Logging → Recoverer → SecurityHeaders → CORS → CSRF → Content-Type → Compress.
	r.Use(chimw.RequestID)
	r.Use(middleware.Logging(logger))
	r.Use(middleware.Recoverer(logger))
	r.Use(middleware.SecurityHeadersWithConfig(h.IsProduction))
	r.Use(middleware.CORS(allowedOrigins))
	r.Use(middleware.CSRFProtection(allowedOrigins))
	r.Use(middleware.RequireContentType("/api/v1/services/import-csv"))
	r.Use(chimw.Compress(5, "application/json", "text/csv", "text/plain", "text/html", "application/javascript", "text/css"))

	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		httpx.Error(w, http.StatusNotFound, httpx.CodeNotFound, "Endpoint tidak ditemukan")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		httpx.Error(w, http.StatusMethodNotAllowed, httpx.CodeMethodNotAllowed, "Method HTTP tidak diizinkan")
	})

	r.Route("/api/v1", func(r chi.Router) {
		r.Get("/health", h.Health.Get)

		// Autentikasi
		r.Route("/auth", func(r chi.Router) {
			if h.LoginRateLimit != nil {
				r.With(h.LoginRateLimit).Post("/login", h.Auth.Login)
			} else {
				r.Post("/login", h.Auth.Login)
			}
			r.Post("/logout", h.Auth.Logout)
			r.With(middleware.RequireAuth(h.Tokens, h.Sessions)).Get("/me", h.Auth.Me)
			r.With(middleware.RequireAuth(h.Tokens, h.Sessions)).Post("/change-password", h.Auth.ChangePassword)
			r.Route("/sso", func(r chi.Router) {
				r.Get("/status", h.Auth.SSOStatus)
				r.Get("/login", h.Auth.SSOLogin)
				r.Get("/callback", h.Auth.SSOCallback)
			})
		})

		// Route terproteksi autentikasi (wajib ganti password terlebih dahulu bila must_change_password=true)
		r.Group(func(r chi.Router) {
			r.Use(middleware.RequireAuth(h.Tokens, h.Sessions))
			r.Use(middleware.EnforcePasswordChanged)

			// Diagnostik kesehatan lengkap khusus admin_kominfo
			if h.Health != nil {
				r.With(middleware.RequireRole(auth.RoleAdminKominfo)).Get("/health/details", h.Health.Details)
			}

			// Audit trail keamanan append-only (khusus admin_kominfo, read-only)
			if h.Audit != nil {
				r.With(middleware.RequireRole(auth.RoleAdminKominfo)).Get("/audit-logs", h.Audit.List)
			}

			r.Get("/dashboard/summary", h.Monitoring.DashboardSummary)

			r.Route("/health-checks", func(r chi.Router) {
				r.Get("/status", h.Monitoring.RunStatus)
				r.With(middleware.RequireRole(auth.RoleAdminKominfo, auth.RoleTimCSIRT), withOptionalMiddleware(h.HeavyRateLimit)).
					Post("/run-all", h.Monitoring.RunAll)
			})

			// Pilar 2 — Data Hygiene Audit (operator_opd dibatasi ke OPD miliknya di service layer)
			r.Route("/hygiene", func(r chi.Router) {
				r.Get("/summary", h.Hygiene.Summary)
				r.Get("/issues", h.Hygiene.Issues)
			})

			// Pilar 3 — Penyaring Kemiripan Fungsi (TF-IDF + Cosine/Jaccard)
			// Selaras dengan GET /reports/similarity.csv: hanya admin_kominfo & tim_csirt.
			r.Route("/similarity", func(r chi.Router) {
				r.With(middleware.RequireRole(auth.RoleAdminKominfo, auth.RoleTimCSIRT)).Group(func(r chi.Router) {
					r.Get("/pairs", h.Similarity.ListPairs)
					r.Get("/status", h.Similarity.RunStatus)
				})
				r.With(middleware.RequireRole(auth.RoleAdminKominfo)).Group(func(r chi.Router) {
					r.With(withOptionalMiddleware(h.HeavyRateLimit)).Post("/run", h.Similarity.Run)
					r.Patch("/pairs/{id}/review", h.Similarity.ReviewPair)
				})
			})

			// Pilar 4 — Manajemen Tiket, Eskalasi BEKASIKAB-CSIRT, & Audit Trail Append-Only
			r.Route("/tickets", func(r chi.Router) {
				r.Get("/", h.Tickets.List)
				r.With(middleware.RequireRole(auth.RoleAdminKominfo, auth.RoleTimCSIRT)).
					Get("/assignees", h.Tickets.ListAssignees)
				r.Post("/", h.Tickets.Create)
				r.Get("/{id}", h.Tickets.Get)
				r.Patch("/{id}/status", h.Tickets.UpdateStatus)
				r.Post("/{id}/comments", h.Tickets.AddComment)
			})

			// Ekspor Laporan Eksekutif (CSV UTF-8 BOM & JSON non-paginasi untuk PDF)
			r.Route("/reports", func(r chi.Router) {
				r.Use(withOptionalMiddleware(h.ReportsRateLimit))
				r.Get("/services.csv", h.Reports.ServicesCSV)
				r.With(middleware.RequireRole(auth.RoleAdminKominfo, auth.RoleTimCSIRT)).
					Get("/similarity.csv", h.Reports.SimilarityCSV)
				r.Get("/tickets.csv", h.Reports.TicketsCSV)
				r.Get("/tickets.json", h.Reports.TicketsJSON)
			})

			// Administrasi Notifikasi Telegram (khusus admin_kominfo)
			if h.Notifications != nil {
				r.Route("/notifications", func(r chi.Router) {
					r.With(middleware.RequireRole(auth.RoleAdminKominfo)).Group(func(r chi.Router) {
						r.Get("/telegram/status", h.Notifications.GetTelegramStatus)
						r.With(withOptionalMiddleware(h.HeavyRateLimit)).Post("/telegram/test", h.Notifications.SendTelegramTest)
					})
				})
			}

			// Manajemen User (khusus admin_kominfo)
			if h.Users != nil {
				r.Route("/users", func(r chi.Router) {
					r.With(middleware.RequireRole(auth.RoleAdminKominfo)).Group(func(r chi.Router) {
						r.Get("/", h.Users.List)
						r.Post("/", h.Users.Create)
						r.Put("/{id}", h.Users.Update)
						r.Patch("/{id}/status", h.Users.UpdateStatus)
						r.Post("/{id}/reset-password", h.Users.ResetPassword)
					})
				})
			}

			r.Route("/services", func(r chi.Router) {
				// Semua role terautentikasi dapat melihat katalog dan riwayat health check.
				r.Get("/", h.Services.List)
				r.Get("/opds", h.Services.ListOPDs)
				r.Get("/{id}", h.Services.Get)
				r.Get("/{id}/health-checks", h.Monitoring.ListServiceHealthChecks)

				// Cek satu layanan secara manual (admin_kominfo, tim_csirt, atau operator_opd untuk OPD miliknya).
				r.With(middleware.RequireRole(auth.RoleAdminKominfo, auth.RoleTimCSIRT, auth.RoleOperatorOPD), withOptionalMiddleware(h.CheckRateLimit)).
					Post("/{id}/check", h.Monitoring.CheckService)

				// Impor massal CSV khusus admin_kominfo.
				r.With(middleware.RequireRole(auth.RoleAdminKominfo), withOptionalMiddleware(h.HeavyRateLimit)).
					Post("/import-csv", h.Services.ImportCSV)

				// Tambah, ubah, dan arsip layanan diizinkan untuk admin_kominfo & operator_opd
				// (pembatasan OPD milik sendiri dijaga di service layer).
				r.With(middleware.RequireRole(auth.RoleAdminKominfo, auth.RoleOperatorOPD)).Group(func(r chi.Router) {
					r.Post("/", h.Services.Create)
					r.Put("/{id}", h.Services.Update)
					r.Delete("/{id}", h.Services.Delete)
				})
			})
		})
	})

	return r
}
