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

// HealthHandler melayani endpoint GET /api/v1/health.
type HealthHandler struct {
	svc    HealthChecker
	logger *slog.Logger
}

// NewHealthHandler membuat HealthHandler.
func NewHealthHandler(svc HealthChecker, logger *slog.Logger) *HealthHandler {
	return &HealthHandler{svc: svc, logger: logger}
}

// Get mengembalikan 200 bila database terhubung, 503 bila tidak.
func (h *HealthHandler) Get(w http.ResponseWriter, r *http.Request) {
	report, err := h.svc.Check(r.Context())
	if err != nil {
		h.logger.Error("health check gagal",
			"request_id", chimw.GetReqID(r.Context()),
			"error", err,
		)
		if errors.Is(err, service.ErrDatabaseUnavailable) {
			httpx.Error(w, http.StatusServiceUnavailable, httpx.CodeDatabaseUnavailable,
				"Database tidak dapat dihubungi")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal,
			"Terjadi kesalahan saat memeriksa kesehatan sistem")
		return
	}

	message := "Layanan berjalan normal"
	if report.Status == "degraded" {
		message = "Database terhubung, namun migrasi skema belum lengkap"
	}
	httpx.OK(w, http.StatusOK, message, report, nil)
}
