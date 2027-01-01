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
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// HygieneManager adalah kontrak service yang dibutuhkan HygieneHandler.
type HygieneManager interface {
	GetSummary(ctx context.Context, actor auth.Identity) (hygiene.Summary, error)
	ListIssues(ctx context.Context, actor auth.Identity, filter service.HygieneIssueFilter) (service.HygieneIssueListResult, error)
}

// HygieneHandler melayani endpoint Pilar 2 (Audit Data Hygiene).
type HygieneHandler struct {
	svc    HygieneManager
	logger *slog.Logger
}

// NewHygieneHandler membuat HygieneHandler.
func NewHygieneHandler(svc HygieneManager, logger *slog.Logger) *HygieneHandler {
	return &HygieneHandler{svc: svc, logger: logger}
}

// Summary menangani GET /api/v1/hygiene/summary.
func (h *HygieneHandler) Summary(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	summary, err := h.svc.GetSummary(r.Context(), actor)
	if err != nil {
		h.writeError(w, r, "gagal menjalankan audit ringkasan data hygiene", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Ringkasan audit Data Hygiene berhasil dimuat", summary, nil)
}

// Issues menangani GET /api/v1/hygiene/issues.
func (h *HygieneHandler) Issues(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	q := r.URL.Query()
	opdName := strings.TrimSpace(q.Get("opd_name"))
	if opdName == "" {
		opdName = strings.TrimSpace(q.Get("opd"))
	}

	filter := service.HygieneIssueFilter{
		IssueType: strings.TrimSpace(q.Get("issue_type")),
		OPDName:   opdName,
		Search:    q.Get("search"),
		Page:      parsePositiveInt(q.Get("page"), 1),
		PerPage:   parsePositiveInt(q.Get("per_page"), 20),
	}

	result, err := h.svc.ListIssues(r.Context(), actor, filter)
	if err != nil {
		h.writeError(w, r, "gagal memuat daftar temuan data hygiene", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Daftar temuan Data Hygiene berhasil dimuat", result.Items, result.Meta)
}

func (h *HygieneHandler) writeError(w http.ResponseWriter, r *http.Request, logMsg string, err error) {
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
