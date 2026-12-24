package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// TicketManager adalah kontrak service yang dibutuhkan TicketHandler.
type TicketManager interface {
	List(ctx context.Context, actor auth.Identity, filter repository.TicketFilter) (service.TicketListResult, error)
	ListAssignees(ctx context.Context, actor auth.Identity) ([]repository.AssigneeOption, error)
	GetByID(ctx context.Context, actor auth.Identity, ticketID int64) (repository.TicketDetail, error)
	Create(ctx context.Context, actor auth.Identity, payload service.CreateTicketPayload) (repository.TicketDetail, error)
	UpdateStatus(ctx context.Context, actor auth.Identity, ticketID int64, payload service.UpdateTicketStatusPayload) (repository.TicketDetail, error)
	AddComment(ctx context.Context, actor auth.Identity, ticketID int64, payload service.TicketCommentPayload) (repository.TicketLogRecord, error)
}

// TicketHandler melayani endpoint Pilar 4 (Manajemen Tiket, Eskalasi BEKASIKAB-CSIRT, & Audit Trail).
type TicketHandler struct {
	svc    TicketManager
	logger *slog.Logger
}

// NewTicketHandler membuat TicketHandler.
func NewTicketHandler(svc TicketManager, logger *slog.Logger) *TicketHandler {
	return &TicketHandler{svc: svc, logger: logger}
}

// List menangani GET /api/v1/tickets.
func (h *TicketHandler) List(w http.ResponseWriter, r *http.Request) {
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

	result, err := h.svc.List(r.Context(), actor, filter)
	if err != nil {
		h.writeError(w, r, "gagal memuat daftar tiket", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Daftar tiket berhasil dimuat", result.Items, result.Meta)
}

// ListAssignees menangani GET /api/v1/tickets/assignees (khusus admin_kominfo & tim_csirt).
func (h *TicketHandler) ListAssignees(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	items, err := h.svc.ListAssignees(r.Context(), actor)
	if err != nil {
		h.writeError(w, r, "gagal memuat daftar penanggung jawab tiket", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Daftar penanggung jawab berhasil dimuat", items, nil)
}

// Get menangani GET /api/v1/tickets/{id}.
func (h *TicketHandler) Get(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseTicketIDParam(w, r)
	if !ok {
		return
	}

	detail, err := h.svc.GetByID(r.Context(), actor, id)
	if err != nil {
		h.writeError(w, r, "gagal memuat detail tiket", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Detail tiket berhasil dimuat", detail, nil)
}

// Create menangani POST /api/v1/tickets.
func (h *TicketHandler) Create(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	var payload service.CreateTicketPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	created, err := h.svc.Create(r.Context(), actor, payload)
	if err != nil {
		h.writeError(w, r, "gagal membuat tiket baru", err)
		return
	}
	httpx.OK(w, http.StatusCreated, "Tiket berhasil dibuat", created, nil)
}

// UpdateStatus menangani PATCH /api/v1/tickets/{id}/status.
func (h *TicketHandler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseTicketIDParam(w, r)
	if !ok {
		return
	}

	var payload service.UpdateTicketStatusPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	updated, err := h.svc.UpdateStatus(r.Context(), actor, id, payload)
	if err != nil {
		h.writeError(w, r, "gagal memperbarui status tiket", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Tiket berhasil diperbarui", updated, nil)
}

// AddComment menangani POST /api/v1/tickets/{id}/comments.
func (h *TicketHandler) AddComment(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseTicketIDParam(w, r)
	if !ok {
		return
	}

	var payload service.TicketCommentPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	logRec, err := h.svc.AddComment(r.Context(), actor, id, payload)
	if err != nil {
		h.writeError(w, r, "gagal menambahkan catatan tindak lanjut tiket", err)
		return
	}
	httpx.OK(w, http.StatusCreated, "Catatan tindak lanjut berhasil ditambahkan", logRec, nil)
}

func (h *TicketHandler) writeError(w http.ResponseWriter, r *http.Request, logMsg string, err error) {
	var dupErr *repository.DuplicateActiveTicketError
	switch {
	case errors.As(err, &dupErr):
		details := map[string]any{}
		if dupErr.ExistingTicketID > 0 {
			details["existing_ticket_id"] = dupErr.ExistingTicketID
		}
		if dupErr.ExistingTicketCode != "" {
			details["existing_ticket_code"] = dupErr.ExistingTicketCode
		}
		httpx.ErrorWithDetails(w, http.StatusConflict, httpx.CodeConflict, repository.ErrMsgDuplicateActiveTicket, details)
	case repository.IsDuplicateActiveTicketPgError(err):
		httpx.ErrorWithDetails(w, http.StatusConflict, httpx.CodeConflict, repository.ErrMsgDuplicateActiveTicket, map[string]any{})
	case errors.Is(err, service.ErrValidation):
		msg := strings.TrimPrefix(err.Error(), service.ErrValidation.Error()+": ")
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, msg)
	case errors.Is(err, service.ErrNotFound):
		msg := strings.TrimPrefix(err.Error(), service.ErrNotFound.Error()+": ")
		if msg == "" || msg == service.ErrNotFound.Error() {
			msg = "Tiket tidak ditemukan"
		}
		httpx.Error(w, http.StatusNotFound, httpx.CodeNotFound, msg)
	case errors.Is(err, service.ErrForbidden):
		msg := strings.TrimPrefix(err.Error(), service.ErrForbidden.Error()+": ")
		httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, msg)
	default:
		h.logger.Error(logMsg, "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan pada server")
	}
}

func parseTicketIDParam(w http.ResponseWriter, r *http.Request) (int64, bool) {
	raw := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "ID tiket tidak valid")
		return 0, false
	}
	return id, true
}

func parseTicketFilterQuery(r *http.Request) (repository.TicketFilter, error) {
	q := r.URL.Query()
	opdName := strings.TrimSpace(q.Get("opd_name"))
	if opdName == "" {
		opdName = strings.TrimSpace(q.Get("opd"))
	}

	var escalatedCSIRT *bool
	if raw := strings.TrimSpace(q.Get("escalated_csirt")); raw != "" {
		switch strings.ToLower(raw) {
		case "true", "1", "ya":
			v := true
			escalatedCSIRT = &v
		case "false", "0", "tidak":
			v := false
			escalatedCSIRT = &v
		default:
			return repository.TicketFilter{}, errors.New("parameter escalated_csirt harus true atau false")
		}
	}

	var serviceID *int64
	if raw := strings.TrimSpace(q.Get("service_id")); raw != "" {
		parsed, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || parsed <= 0 {
			return repository.TicketFilter{}, errors.New("parameter service_id tidak valid")
		}
		serviceID = &parsed
	}

	return repository.TicketFilter{
		Status:         strings.TrimSpace(q.Get("status")),
		Priority:       strings.TrimSpace(q.Get("priority")),
		Category:       strings.TrimSpace(q.Get("category")),
		Source:         strings.TrimSpace(q.Get("source")),
		EscalatedCSIRT: escalatedCSIRT,
		OPDName:        opdName,
		ServiceID:      serviceID,
		Search:         q.Get("search"),
		Page:           parsePositiveInt(q.Get("page"), 1),
		PerPage:        parsePositiveInt(q.Get("per_page"), 15),
	}, nil
}
