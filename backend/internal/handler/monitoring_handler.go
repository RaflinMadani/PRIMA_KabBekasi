package handler

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// MonitoringManager adalah kontrak service yang dibutuhkan MonitoringHandler.
type MonitoringManager interface {
	CheckOne(ctx context.Context, actor auth.Identity, serviceID int64) (repository.HealthCheckRecord, error)
	StartRunAll(appCtx context.Context, actor *auth.Identity, triggerSource string) (service.BatchRunStatus, error)
	GetRunStatus() service.BatchRunStatus
	ListHistory(ctx context.Context, serviceID int64, page, perPage int) (service.HealthCheckListResult, error)
	GetDashboardSummary(ctx context.Context, actor auth.Identity) (service.DashboardSummaryResponse, error)
}

// MonitoringHandler melayani endpoint Pilar 1 (health check manual/massal, riwayat, & ringkasan dashboard).
type MonitoringHandler struct {
	svc    MonitoringManager
	appCtx context.Context
	logger *slog.Logger
}

// NewMonitoringHandler membuat MonitoringHandler.
// appCtx digunakan untuk background worker pool run-all agar tidak dibatalkan ketika response HTTP 202 selesai dikirim.
func NewMonitoringHandler(svc MonitoringManager, appCtx context.Context, logger *slog.Logger) *MonitoringHandler {
	if appCtx == nil {
		appCtx = context.Background()
	}
	return &MonitoringHandler{svc: svc, appCtx: appCtx, logger: logger}
}

// CheckService menangani POST /api/v1/services/{id}/check.
func (h *MonitoringHandler) CheckService(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseIDParam(w, r)
	if !ok {
		return
	}

	rec, err := h.svc.CheckOne(r.Context(), actor, id)
	if err != nil {
		h.writeError(w, r, "gagal menjalankan health check layanan", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Pengecekan layanan selesai", rec, nil)
}

// RunAll menangani POST /api/v1/health-checks/run-all (khusus admin_kominfo & tim_csirt).
func (h *MonitoringHandler) RunAll(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	status, err := h.svc.StartRunAll(h.appCtx, &actor, "manual")
	if err != nil {
		h.writeError(w, r, "gagal memulai pengecekan massal layanan", err)
		return
	}

	if status.Total == 0 {
		httpx.OK(w, http.StatusOK, "Tidak ada layanan aktif yang memenuhi syarat untuk dicek", status, nil)
		return
	}
	httpx.OK(w, http.StatusAccepted, "Pengecekan seluruh layanan aktif dimulai", status, nil)
}

// RunStatus menangani GET /api/v1/health-checks/status.
func (h *MonitoringHandler) RunStatus(w http.ResponseWriter, _ *http.Request) {
	status := h.svc.GetRunStatus()
	httpx.OK(w, http.StatusOK, "Status pengecekan massal berhasil dimuat", status, nil)
}

// ListServiceHealthChecks menangani GET /api/v1/services/{id}/health-checks.
func (h *MonitoringHandler) ListServiceHealthChecks(w http.ResponseWriter, r *http.Request) {
	id, ok := parseIDParam(w, r)
	if !ok {
		return
	}

	q := r.URL.Query()
	page := parsePositiveInt(q.Get("page"), 1)
	perPageRaw := q.Get("per_page")
	if perPageRaw == "" {
		perPageRaw = q.Get("limit")
	}
	perPage := parsePositiveInt(perPageRaw, 20)

	result, err := h.svc.ListHistory(r.Context(), id, page, perPage)
	if err != nil {
		h.writeError(w, r, "gagal memuat riwayat health check layanan", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Riwayat pengecekan layanan berhasil dimuat", result.Items, result.Meta)
}

// DashboardSummary menangani GET /api/v1/dashboard/summary.
func (h *MonitoringHandler) DashboardSummary(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	summary, err := h.svc.GetDashboardSummary(r.Context(), actor)
	if err != nil {
		h.writeError(w, r, "gagal memuat ringkasan dashboard monitoring", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Ringkasan dashboard berhasil dimuat", summary, nil)
}

func (h *MonitoringHandler) writeError(w http.ResponseWriter, r *http.Request, logMsg string, err error) {
	switch {
	case errors.Is(err, service.ErrValidation):
		msg := strings.TrimPrefix(err.Error(), service.ErrValidation.Error()+": ")
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, msg)
	case errors.Is(err, service.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, httpx.CodeNotFound, "Layanan tidak ditemukan")
	case errors.Is(err, service.ErrForbidden):
		msg := strings.TrimPrefix(err.Error(), service.ErrForbidden.Error()+": ")
		httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, msg)
	case errors.Is(err, service.ErrBatchAlreadyRunning):
		httpx.Error(w, http.StatusConflict, httpx.CodeConflict, service.ErrBatchAlreadyRunning.Error())
	default:
		h.logger.Error(logMsg, "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, httpx.DefaultInternalErrorMessage)
	}
}
