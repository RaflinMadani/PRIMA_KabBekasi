package handler

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// ReportManager adalah kontrak service yang dibutuhkan ReportHandler.
type ReportManager interface {
	ExportServicesCSV(ctx context.Context, actor auth.Identity, filter repository.ServiceFilter) (service.CSVReportResult, error)
	ExportSimilarityCSV(ctx context.Context, actor auth.Identity, filter repository.SimilarityPairFilter) (service.CSVReportResult, error)
	ExportTicketsCSV(ctx context.Context, actor auth.Identity, filter repository.TicketFilter) (service.CSVReportResult, error)
	ExportTicketsJSON(ctx context.Context, actor auth.Identity, filter repository.TicketFilter) (service.TicketsJSONReportResult, error)
}

// ReportHandler melayani endpoint ekspor laporan eksekutif CSV (UTF-8 BOM).
type ReportHandler struct {
	svc    ReportManager
	logger *slog.Logger
}

// NewReportHandler membuat ReportHandler.
func NewReportHandler(svc ReportManager, logger *slog.Logger) *ReportHandler {
	return &ReportHandler{svc: svc, logger: logger}
}

// ServicesCSV menangani GET /api/v1/reports/services.csv.
func (h *ReportHandler) ServicesCSV(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	q := r.URL.Query()
	opdName := strings.TrimSpace(q.Get("opd"))
	if opdName == "" {
		opdName = strings.TrimSpace(q.Get("opd_name"))
	}
	includeArchived := strings.EqualFold(q.Get("include_archived"), "true") || q.Get("include_archived") == "1"

	filter := repository.ServiceFilter{
		Search:          q.Get("search"),
		Category:        strings.TrimSpace(q.Get("category")),
		OPDName:         opdName,
		LifecycleStatus: strings.TrimSpace(q.Get("lifecycle_status")),
		HealthStatus:    strings.TrimSpace(q.Get("health_status")),
		IncludeArchived: includeArchived,
	}

	report, err := h.svc.ExportServicesCSV(r.Context(), actor, filter)
	if err != nil {
		h.writeError(w, r, "gagal mengekspor laporan CSV katalog layanan", err)
		return
	}
	writeCSVDownload(w, report)
}

// SimilarityCSV menangani GET /api/v1/reports/similarity.csv (khusus admin_kominfo & tim_csirt).
func (h *ReportHandler) SimilarityCSV(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	q := r.URL.Query()
	filter := repository.SimilarityPairFilter{
		Category:     strings.TrimSpace(q.Get("category")),
		ReviewStatus: strings.TrimSpace(q.Get("review_status")),
		Search:       q.Get("search"),
	}

	report, err := h.svc.ExportSimilarityCSV(r.Context(), actor, filter)
	if err != nil {
		h.writeError(w, r, "gagal mengekspor laporan CSV kemiripan layanan", err)
		return
	}
	writeCSVDownload(w, report)
}

// TicketsCSV menangani GET /api/v1/reports/tickets.csv.
func (h *ReportHandler) TicketsCSV(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	filter, err := parseTicketFilterQuery(r)
	if err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, err.Error())
		return
	}

	report, err := h.svc.ExportTicketsCSV(r.Context(), actor, filter)
	if err != nil {
		h.writeError(w, r, "gagal mengekspor laporan CSV tiket", err)
		return
	}
	writeCSVDownload(w, report)
}

// TicketsJSON menangani GET /api/v1/reports/tickets.json (ekspor non-paginasi semua status untuk PDF/laporan).
func (h *ReportHandler) TicketsJSON(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	filter, err := parseTicketFilterQuery(r)
	if err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, err.Error())
		return
	}

	result, err := h.svc.ExportTicketsJSON(r.Context(), actor, filter)
	if err != nil {
		h.writeError(w, r, "gagal mengekspor data JSON tiket", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Data ekspor tiket berhasil dimuat", result.Items, result.Meta)
}

func writeCSVDownload(w http.ResponseWriter, report service.CSVReportResult) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, report.Filename))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(report.Data)
}

func (h *ReportHandler) writeError(w http.ResponseWriter, r *http.Request, logMsg string, err error) {
	switch {
	case errors.Is(err, service.ErrValidation):
		msg := strings.TrimPrefix(err.Error(), service.ErrValidation.Error()+": ")
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, msg)
	case errors.Is(err, service.ErrForbidden):
		msg := strings.TrimPrefix(err.Error(), service.ErrForbidden.Error()+": ")
		httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, msg)
	default:
		h.logger.Error(logMsg, "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan pada server")
	}
}
