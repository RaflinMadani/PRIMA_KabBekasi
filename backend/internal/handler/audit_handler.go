package handler

import (
	"context"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// AuditRecorder adalah kontrak penulisan append-only audit log keamanan dari handler.
type AuditRecorder interface {
	Record(ctx context.Context, in repository.AuditLogInput) error
}

// AuditReader adalah kontrak pembacaan daftar audit log khusus admin_kominfo.
type AuditReader interface {
	List(ctx context.Context, filter repository.AuditLogFilter) ([]repository.AuditLogRecord, int, error)
}

// ClientIPFunc mengekstrak IP klien dengan aturan trusted proxy yang konsisten dengan rate limiter.
type ClientIPFunc func(r *http.Request) string

// AuditHandler melayani endpoint read-only GET /api/v1/audit-logs (khusus admin_kominfo).
type AuditHandler struct {
	store  AuditReader
	logger *slog.Logger
}

// NewAuditHandler membuat AuditHandler.
func NewAuditHandler(store AuditReader, logger *slog.Logger) *AuditHandler {
	return &AuditHandler{store: store, logger: logger}
}

// List menangani GET /api/v1/audit-logs.
func (h *AuditHandler) List(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	perPage, _ := strconv.Atoi(q.Get("per_page"))
	if page < 1 {
		page = 1
	}
	if perPage < 1 {
		perPage = 25
	}
	if perPage > 100 {
		perPage = 100
	}

	status := strings.ToLower(strings.TrimSpace(q.Get("status")))
	if status != "" && status != repository.AuditStatusSuccess && status != repository.AuditStatusFailure {
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, "Parameter status harus 'success' atau 'failure'")
		return
	}

	items, total, err := h.store.List(r.Context(), repository.AuditLogFilter{
		Action:        strings.TrimSpace(q.Get("action")),
		Status:        status,
		ActorUsername: strings.TrimSpace(q.Get("actor_username")),
		TargetType:    strings.TrimSpace(q.Get("target_type")),
		Page:          page,
		PerPage:       perPage,
	})
	if err != nil {
		h.logger.Error("gagal mengambil audit logs", "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan saat memuat audit log")
		return
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(perPage)))
	}

	httpx.OK(w, http.StatusOK, "Audit log keamanan berhasil dimuat", items, service.PaginationMeta{
		Page:       page,
		PerPage:    perPage,
		Total:      total,
		TotalPages: totalPages,
	})
}

func recordAuditEvent(ctx context.Context, recorder AuditRecorder, logger *slog.Logger, in repository.AuditLogInput) {
	if recorder == nil {
		return
	}
	if err := recorder.Record(ctx, in); err != nil && logger != nil {
		logger.Warn("gagal mencatat audit log keamanan",
			"request_id", chimw.GetReqID(ctx),
			"action", in.Action,
			"error", err,
		)
	}
}
