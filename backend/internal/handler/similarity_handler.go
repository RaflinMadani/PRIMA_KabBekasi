package handler

import (
	"context"
	"encoding/json"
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

// SimilarityManager adalah kontrak service yang dibutuhkan SimilarityHandler.
type SimilarityManager interface {
	StartRun(appCtx context.Context) (service.SimilarityRunStatus, error)
	GetRunStatus() service.SimilarityRunStatus
	ListPairs(ctx context.Context, filter repository.SimilarityPairFilter) (service.SimilarityListResult, error)
	UpdateReview(ctx context.Context, actor auth.Identity, pairID int64, payload service.SimilarityReviewPayload) (repository.SimilarityPairRecord, error)
}

// SimilarityHandler melayani endpoint Pilar 3 (Penyaring Kemiripan Fungsi).
type SimilarityHandler struct {
	svc    SimilarityManager
	appCtx context.Context
	logger *slog.Logger
}

// NewSimilarityHandler membuat SimilarityHandler.
func NewSimilarityHandler(svc SimilarityManager, appCtx context.Context, logger *slog.Logger) *SimilarityHandler {
	if appCtx == nil {
		appCtx = context.Background()
	}
	return &SimilarityHandler{svc: svc, appCtx: appCtx, logger: logger}
}

// Run menangani POST /api/v1/similarity/run (khusus admin_kominfo) secara asinkron (202 Accepted).
func (h *SimilarityHandler) Run(w http.ResponseWriter, r *http.Request) {
	status, err := h.svc.StartRun(h.appCtx)
	if err != nil {
		h.writeError(w, r, "gagal memulai analisis kemiripan layanan", err)
		return
	}
	httpx.OK(w, http.StatusAccepted, "Analisis kemiripan fungsi layanan dimulai di latar belakang", status, nil)
}

// RunStatus menangani GET /api/v1/similarity/status (admin_kominfo & tim_csirt).
func (h *SimilarityHandler) RunStatus(w http.ResponseWriter, _ *http.Request) {
	httpx.OK(w, http.StatusOK, "Status analisis kemiripan layanan berhasil dimuat", h.svc.GetRunStatus(), nil)
}

// ListPairs menangani GET /api/v1/similarity/pairs.
func (h *SimilarityHandler) ListPairs(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	filter := repository.SimilarityPairFilter{
		Category:     strings.TrimSpace(q.Get("category")),
		ReviewStatus: strings.TrimSpace(q.Get("review_status")),
		Search:       q.Get("search"),
		Page:         parsePositiveInt(q.Get("page"), 1),
		PerPage:      parsePositiveInt(q.Get("per_page"), 15),
	}

	result, err := h.svc.ListPairs(r.Context(), filter)
	if err != nil {
		h.writeError(w, r, "gagal memuat daftar pasangan kemiripan layanan", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Daftar pasangan kemiripan layanan berhasil dimuat", result.Items, result.Meta)
}

// ReviewPair menangani PATCH /api/v1/similarity/pairs/{id}/review (khusus admin_kominfo).
func (h *SimilarityHandler) ReviewPair(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseIDParam(w, r)
	if !ok {
		return
	}

	var payload service.SimilarityReviewPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	updated, err := h.svc.UpdateReview(r.Context(), actor, id, payload)
	if err != nil {
		h.writeError(w, r, "gagal memperbarui status tinjauan pasangan kemiripan", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Keputusan tinjauan pasangan layanan berhasil disimpan", updated, nil)
}

func (h *SimilarityHandler) writeError(w http.ResponseWriter, r *http.Request, logMsg string, err error) {
	switch {
	case errors.Is(err, service.ErrSimilarityAlreadyRunning):
		httpx.Error(w, http.StatusConflict, httpx.CodeConflict, err.Error())
	case errors.Is(err, service.ErrValidation):
		msg := strings.TrimPrefix(err.Error(), service.ErrValidation.Error()+": ")
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, msg)
	case errors.Is(err, service.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, httpx.CodeNotFound, "Pasangan kemiripan tidak ditemukan")
	case errors.Is(err, service.ErrForbidden):
		msg := strings.TrimPrefix(err.Error(), service.ErrForbidden.Error()+": ")
		httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, msg)
	default:
		h.logger.Error(logMsg, "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan pada server")
	}
}
