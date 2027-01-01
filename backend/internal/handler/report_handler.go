package handler

import (
	"context"
	"errors"
	"fmt"
	"io"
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
	StreamServicesCSV(ctx context.Context, actor auth.Identity, filter repository.ServiceFilter, w io.Writer, beforeWrite func(filename string)) error
	StreamSimilarityCSV(ctx context.Context, actor auth.Identity, filter repository.SimilarityPairFilter, w io.Writer, beforeWrite func(filename string)) error
	StreamTicketsCSV(ctx context.Context, actor auth.Identity, filter repository.TicketFilter, w io.Writer, beforeWrite func(filename string)) error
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

	headersSent := false
	err := h.svc.StreamServicesCSV(r.Context(), actor, filter, w, func(filename string) {
		writeCSVDownloadHeaders(w, filename)
		headersSent = true
	})
	if err != nil {
		if !headersSent {
			h.writeError(w, r, "gagal mengekspor laporan CSV katalog layanan", err)
			return
		}
		h.logger.Warn("streaming CSV katalog layanan terhenti setelah header terkirim",
			"request_id", chimw.GetReqID(r.Context()),
			"error", err,
		)
	}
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

	headersSent := false
	err := h.svc.StreamSimilarityCSV(r.Context(), actor, filter, w, func(filename string) {
		writeCSVDownloadHeaders(w, filename)
		headersSent = true
	})
	if err != nil {
		if !headersSent {
			h.writeError(w, r, "gagal mengekspor laporan CSV kemiripan layanan", err)
			return
		}
		h.logger.Warn("streaming CSV kemiripan layanan terhenti setelah header terkirim",
			"request_id", chimw.GetReqID(r.Context()),
			"error", err,
		)
	}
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

	headersSent := false
	err = h.svc.StreamTicketsCSV(r.Context(), actor, filter, w, func(filename string) {
		writeCSVDownloadHeaders(w, filename)
		headersSent = true
	})
	if err != nil {
		if !headersSent {
			h.writeError(w, r, "gagal mengekspor laporan CSV tiket", err)
			return
		}
		h.logger.Warn("streaming CSV tiket terhenti setelah header terkirim",
			"request_id", chimw.GetReqID(r.Context()),
			"error", err,
		)
	}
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

func writeCSVDownloadHeaders(w http.ResponseWriter, filename string) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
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
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, httpx.DefaultInternalErrorMessage)
	}
}
