package handler

import (
	"context"
	"errors"
	"io"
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

const maxCSVUploadBytes = 5 << 20 // 5 MB

// ServiceManager adalah kontrak service yang dibutuhkan ServiceHandler.
type ServiceManager interface {
	ListForActor(ctx context.Context, actor auth.Identity, filter repository.ServiceFilter) (service.ServiceListResult, error)
	ListOPDs(ctx context.Context) ([]string, error)
	GetByIDForActor(ctx context.Context, actor auth.Identity, id int64) (repository.ServiceRecord, error)
	Create(ctx context.Context, actor auth.Identity, payload service.ServicePayload) (repository.ServiceRecord, error)
	Update(ctx context.Context, actor auth.Identity, id int64, payload service.ServicePayload) (repository.ServiceRecord, error)
	Archive(ctx context.Context, actor auth.Identity, id int64) (repository.ServiceRecord, error)
	ImportCSV(ctx context.Context, actor auth.Identity, reader io.Reader) (service.CSVImportResult, error)
}

// ServiceHandler melayani endpoint CRUD katalog layanan & impor CSV.
type ServiceHandler struct {
	svc      ServiceManager
	audit    AuditRecorder
	clientIP ClientIPFunc
	logger   *slog.Logger
}

// NewServiceHandler membuat ServiceHandler.
func NewServiceHandler(svc ServiceManager, logger *slog.Logger) *ServiceHandler {
	return &ServiceHandler{svc: svc, logger: logger}
}

// SetAudit menyuntikkan AuditRecorder dan extractor IP klien.
func (h *ServiceHandler) SetAudit(audit AuditRecorder, clientIP ClientIPFunc) {
	h.audit = audit
	h.clientIP = clientIP
}

func (h *ServiceHandler) extractIP(r *http.Request) string {
	if h.clientIP != nil {
		return h.clientIP(r)
	}
	return r.RemoteAddr
}

// List menangani GET /api/v1/services.
func (h *ServiceHandler) List(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	q := r.URL.Query()
	page := parsePositiveInt(q.Get("page"), 1)
	perPage := parsePositiveInt(q.Get("per_page"), 20)
	includeArchived := strings.EqualFold(q.Get("include_archived"), "true") || q.Get("include_archived") == "1"

	filter := repository.ServiceFilter{
		Search:          q.Get("search"),
		Category:        strings.TrimSpace(q.Get("category")),
		OPDName:         strings.TrimSpace(q.Get("opd")),
		LifecycleStatus: strings.TrimSpace(q.Get("lifecycle_status")),
		HealthStatus:    strings.TrimSpace(q.Get("health_status")),
		IncludeArchived: includeArchived,
		Page:            page,
		PerPage:         perPage,
	}

	result, err := h.svc.ListForActor(r.Context(), actor, filter)
	if err != nil {
		h.writeError(w, r, "gagal mengambil daftar layanan", err)
		return
	}

	httpx.OK(w, http.StatusOK, "Daftar layanan berhasil dimuat", result.Items, result.Meta)
}

// ListOPDs menangani GET /api/v1/services/opds.
func (h *ServiceHandler) ListOPDs(w http.ResponseWriter, r *http.Request) {
	opds, err := h.svc.ListOPDs(r.Context())
	if err != nil {
		h.writeError(w, r, "gagal mengambil daftar OPD", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Daftar OPD berhasil dimuat", opds, nil)
}

// Get menangani GET /api/v1/services/{id}.
func (h *ServiceHandler) Get(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseIDParam(w, r)
	if !ok {
		return
	}

	item, err := h.svc.GetByIDForActor(r.Context(), actor, id)
	if err != nil {
		h.writeError(w, r, "gagal mengambil detail layanan", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Detail layanan berhasil dimuat", item, nil)
}

// Create menangani POST /api/v1/services.
func (h *ServiceHandler) Create(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	var payload service.ServicePayload
	if !httpx.DecodeJSON(w, r, 1<<20, &payload, h.logger) {
		return
	}

	created, err := h.svc.Create(r.Context(), actor, payload)
	if err != nil {
		h.writeError(w, r, "gagal menambah layanan", err)
		return
	}
	httpx.OK(w, http.StatusCreated, "Layanan berhasil ditambahkan", created, nil)
}

// Update menangani PUT /api/v1/services/{id}.
func (h *ServiceHandler) Update(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseIDParam(w, r)
	if !ok {
		return
	}

	var payload service.ServicePayload
	if !httpx.DecodeJSON(w, r, 1<<20, &payload, h.logger) {
		return
	}

	updated, err := h.svc.Update(r.Context(), actor, id, payload)
	if err != nil {
		h.writeError(w, r, "gagal memperbarui layanan", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Layanan berhasil diperbarui", updated, nil)
}

// Delete menangani DELETE /api/v1/services/{id} (soft delete ke status 'diarsipkan').
func (h *ServiceHandler) Delete(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	id, ok := parseIDParam(w, r)
	if !ok {
		return
	}

	archived, err := h.svc.Archive(r.Context(), actor, id)
	if err != nil {
		h.writeError(w, r, "gagal mengarsipkan layanan", err)
		return
	}
	httpx.OK(w, http.StatusOK, "Layanan berhasil diarsipkan", archived, nil)
}

// ImportCSV menangani POST /api/v1/services/import-csv (khusus admin_kominfo).
func (h *ServiceHandler) ImportCSV(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxCSVUploadBytes)
	if err := r.ParseMultipartForm(maxCSVUploadBytes); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			h.logger.Warn("ukuran unggahan CSV melebihi batas",
				"request_id", chimw.GetReqID(r.Context()),
				"error", err,
			)
			httpx.Error(w, http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge,
				"Ukuran berkas yang dikirim melebihi batas maksimal 5 MB.")
			return
		}
		h.logger.Warn("gagal mem-parsing unggahan berkas CSV",
			"request_id", chimw.GetReqID(r.Context()),
			"error", err,
		)
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest,
			"Format unggahan berkas tidak valid. Pastikan Anda mengunggah berkas CSV yang sesuai.")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		h.logger.Warn("field berkas CSV tidak ditemukan pada unggahan",
			"request_id", chimw.GetReqID(r.Context()),
			"error", err,
		)
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Berkas CSV wajib dipilih sebelum mengimpor.")
		return
	}
	defer file.Close()

	if !strings.HasSuffix(strings.ToLower(header.Filename), ".csv") {
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, "Format file harus .csv")
		return
	}

	actorID := actor.UserID
	result, err := h.svc.ImportCSV(r.Context(), actor, file)
	if err != nil {
		recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
			ActorUserID:   &actorID,
			ActorUsername: actor.Username,
			Action:        "service.import_csv",
			TargetType:    "service_catalog",
			IPAddress:     h.extractIP(r),
			UserAgent:     r.UserAgent(),
			Status:        repository.AuditStatusFailure,
			Summary:       "Impor CSV layanan gagal",
			Metadata: map[string]any{
				"filename": header.Filename,
			},
		})
		h.writeError(w, r, "gagal mengimpor CSV layanan", err)
		return
	}

	recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
		ActorUserID:   &actorID,
		ActorUsername: actor.Username,
		Action:        "service.import_csv",
		TargetType:    "service_catalog",
		IPAddress:     h.extractIP(r),
		UserAgent:     r.UserAgent(),
		Status:        repository.AuditStatusSuccess,
		Summary:       "Impor CSV layanan selesai diproses",
		Metadata: map[string]any{
			"filename":       header.Filename,
			"total_rows":     result.TotalRows,
			"imported_count": result.ImportedCount,
			"failed_count":   result.FailedCount,
		},
	})

	message := "Impor CSV selesai"
	if result.FailedCount > 0 {
		message = "Impor CSV selesai dengan beberapa baris gagal"
	}
	httpx.OK(w, http.StatusOK, message, result, nil)
}

func (h *ServiceHandler) writeError(w http.ResponseWriter, r *http.Request, logMsg string, err error) {
	switch {
	case errors.Is(err, service.ErrCSVRowLimitExceeded):
		msg := strings.TrimPrefix(err.Error(), service.ErrCSVRowLimitExceeded.Error()+": ")
		httpx.Error(w, http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge, msg)
	case errors.Is(err, service.ErrValidation):
		msg := strings.TrimPrefix(err.Error(), service.ErrValidation.Error()+": ")
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, msg)
	case errors.Is(err, service.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, httpx.CodeNotFound, "Layanan tidak ditemukan")
	case errors.Is(err, service.ErrForbidden):
		msg := strings.TrimPrefix(err.Error(), service.ErrForbidden.Error()+": ")
		httpx.Error(w, http.StatusForbidden, httpx.CodeForbidden, msg)
	default:
		h.logger.Error(logMsg, "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, httpx.DefaultInternalErrorMessage)
	}
}

func parseIDParam(w http.ResponseWriter, r *http.Request) (int64, bool) {
	raw := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "ID layanan tidak valid")
		return 0, false
	}
	return id, true
}

func parsePositiveInt(raw string, fallback int) int {
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v <= 0 {
		return fallback
	}
	return v
}
