// Package handler berisi lapisan HTTP: menerima request, memanggil service, menulis response standar.
package handler

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// HealthChecker adalah kontrak service yang dibutuhkan HealthHandler.
type HealthChecker interface {
	Check(ctx context.Context) (service.HealthReport, error)
}

// PublicHealthStatus adalah payload minimal untuk endpoint publik /api/v1/health di mode production
// agar versi server, latensi DB, dan nama tabel internal tidak bocor ke publik.
type PublicHealthStatus struct {
	Status string `json:"status"`
}

// HealthHandler melayani endpoint GET /api/v1/health (publik) dan GET /api/v1/health/details (admin_kominfo).
type HealthHandler struct {
	svc          HealthChecker
	logger       *slog.Logger
	isProduction bool
}

// NewHealthHandler membuat HealthHandler.
func NewHealthHandler(svc HealthChecker, logger *slog.Logger) *HealthHandler {
	return &HealthHandler{svc: svc, logger: logger}
}

// SetProduction mengaktifkan mode payload minimal pada endpoint publik GET /api/v1/health.
func (h *HealthHandler) SetProduction(isProduction bool) {
	h.isProduction = isProduction
}

func healthStatusMessage(report service.HealthReport) string {
	if report.Status != "degraded" {
		return "Layanan berjalan normal"
	}
	if !report.Database.SchemaReady {
		return "Database terhubung, namun migrasi skema belum lengkap"
	}
	if report.Scheduler != nil && report.Scheduler.Stale {
		return "Scheduler monitoring mengalami keterlambatan"
	}
	return "Layanan berjalan dalam kondisi degraded"
}

// Get menangani GET /api/v1/health (publik).
// Di mode production hanya mengembalikan {"status": "ok"|"degraded"}; di development mengembalikan payload lengkap.
func (h *HealthHandler) Get(w http.ResponseWriter, r *http.Request) {
	report, ok := h.fetchReport(w, r)
	if !ok {
		return
	}

	message := healthStatusMessage(report)

	if h.isProduction {
		httpx.OK(w, http.StatusOK, message, PublicHealthStatus{Status: report.Status}, nil)
		return
	}
	httpx.OK(w, http.StatusOK, message, report, nil)
}

// Details menangani GET /api/v1/health/details (khusus admin_kominfo) dan selalu mengembalikan diagnostik lengkap.
func (h *HealthHandler) Details(w http.ResponseWriter, r *http.Request) {
	report, ok := h.fetchReport(w, r)
	if !ok {
		return
	}

	httpx.OK(w, http.StatusOK, healthStatusMessage(report), report, nil)
}

func (h *HealthHandler) fetchReport(w http.ResponseWriter, r *http.Request) (service.HealthReport, bool) {
	report, err := h.svc.Check(r.Context())
	if err != nil {
		h.logger.Error("health check gagal",
			"request_id", chimw.GetReqID(r.Context()),
			"error", err,
		)
		if errors.Is(err, service.ErrDatabaseUnavailable) {
			httpx.Error(w, http.StatusServiceUnavailable, httpx.CodeDatabaseUnavailable,
				"Database tidak dapat dihubungi")
			return service.HealthReport{}, false
		}
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal,
			"Terjadi kesalahan saat memeriksa kesehatan sistem")
		return service.HealthReport{}, false
	}
	return report, true
}
