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

// UserManager adalah kontrak service yang dibutuhkan UserHandler.
type UserManager interface {
	List(ctx context.Context, filter repository.UserFilter) (service.UserListResult, error)
	Create(ctx context.Context, payload service.CreateUserPayload) (repository.UserRecord, error)
	Update(ctx context.Context, actor auth.Identity, targetID int64, payload service.UpdateUserPayload) (repository.UserRecord, error)
	UpdateStatus(ctx context.Context, actor auth.Identity, targetID int64, payload service.UpdateUserStatusPayload) (repository.UserRecord, error)
	ResetPassword(ctx context.Context, targetID int64, payload service.ResetPasswordPayload) error
}

// UserHandler melayani endpoint Manajemen User khusus admin_kominfo.
type UserHandler struct {
	svc      UserManager
	audit    AuditRecorder
	clientIP ClientIPFunc
	logger   *slog.Logger
}

// NewUserHandler membuat UserHandler.
func NewUserHandler(svc UserManager, logger *slog.Logger) *UserHandler {
	return &UserHandler{svc: svc, logger: logger}
}

// SetAudit menyuntikkan AuditRecorder dan extractor IP klien.
func (h *UserHandler) SetAudit(audit AuditRecorder, clientIP ClientIPFunc) {
	h.audit = audit
	h.clientIP = clientIP
}

func (h *UserHandler) extractIP(r *http.Request) string {
	if h.clientIP != nil {
		return h.clientIP(r)
	}
	return r.RemoteAddr
}

// List menangani GET /api/v1/users.
func (h *UserHandler) List(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	perPage, _ := strconv.Atoi(q.Get("per_page"))

	opd := strings.TrimSpace(q.Get("opd"))
	if opd == "" {
		opd = strings.TrimSpace(q.Get("opd_name"))
	}

	var isActivePtr *bool
	if rawActive := strings.TrimSpace(q.Get("is_active")); rawActive != "" {
		v, err := strconv.ParseBool(rawActive)
		if err != nil {
			httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, "Parameter is_active harus true atau false")
			return
		}
		isActivePtr = &v
	}

	result, err := h.svc.List(r.Context(), repository.UserFilter{
		Search:       q.Get("search"),
		Role:         strings.TrimSpace(q.Get("role")),
		OPDName:      opd,
		IsActive:     isActivePtr,
		AuthProvider: strings.TrimSpace(q.Get("auth_provider")),
		Page:         page,
		PerPage:      perPage,
	})
	if err != nil {
		h.writeError(w, r, "gagal mengambil daftar pengguna", err)
		return
	}

	httpx.OK(w, http.StatusOK, "Daftar pengguna berhasil dimuat", result.Items, result.Meta)
}

// Create menangani POST /api/v1/users.
func (h *UserHandler) Create(w http.ResponseWriter, r *http.Request) {
	var payload service.CreateUserPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	created, err := h.svc.Create(r.Context(), payload)
	if err != nil {
		h.writeError(w, r, "gagal membuat akun pengguna", err)
		return
	}

	if actor, ok := auth.FromContext(r.Context()); ok {
		actorID := actor.UserID
		recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
			ActorUserID:   &actorID,
			ActorUsername: actor.Username,
			Action:        "user.create",
			TargetType:    "user",
			TargetID:      strconv.FormatInt(created.ID, 10),
			IPAddress:     h.extractIP(r),
			UserAgent:     r.UserAgent(),
			Status:        repository.AuditStatusSuccess,
			Summary:       "Admin membuat akun pengguna baru",
			Metadata: map[string]any{
				"username":      created.Username,
				"role":          created.Role,
				"opd_name":      created.OPDName,
				"auth_provider": created.AuthProvider,
			},
		})
	}

	httpx.OK(w, http.StatusCreated, "Akun pengguna berhasil dibuat", created, nil)
}

// Update menangani PUT /api/v1/users/{id}.
func (h *UserHandler) Update(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	targetID, ok := parsePositiveUserID(w, r)
	if !ok {
		return
	}

	var payload service.UpdateUserPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	updated, err := h.svc.Update(r.Context(), actor, targetID, payload)
	if err != nil {
		h.writeError(w, r, "gagal memperbarui akun pengguna", err)
		return
	}

	actorID := actor.UserID
	recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
		ActorUserID:   &actorID,
		ActorUsername: actor.Username,
		Action:        "user.update",
		TargetType:    "user",
		TargetID:      strconv.FormatInt(targetID, 10),
		IPAddress:     h.extractIP(r),
		UserAgent:     r.UserAgent(),
		Status:        repository.AuditStatusSuccess,
		Summary:       "Admin memperbarui profil/role/OPD akun pengguna",
		Metadata: map[string]any{
			"target_username": updated.Username,
			"role":            updated.Role,
			"opd_name":        updated.OPDName,
		},
	})

	httpx.OK(w, http.StatusOK, "Profil pengguna berhasil diperbarui", updated, nil)
}

// UpdateStatus menangani PATCH /api/v1/users/{id}/status.
func (h *UserHandler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.FromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, httpx.CodeUnauthorized, "Silakan login terlebih dahulu")
		return
	}

	targetID, ok := parsePositiveUserID(w, r)
	if !ok {
		return
	}

	var payload service.UpdateUserStatusPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	updated, err := h.svc.UpdateStatus(r.Context(), actor, targetID, payload)
	if err != nil {
		h.writeError(w, r, "gagal memperbarui status akun pengguna", err)
		return
	}

	actorID := actor.UserID
	recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
		ActorUserID:   &actorID,
		ActorUsername: actor.Username,
		Action:        "user.update_status",
		TargetType:    "user",
		TargetID:      strconv.FormatInt(targetID, 10),
		IPAddress:     h.extractIP(r),
		UserAgent:     r.UserAgent(),
		Status:        repository.AuditStatusSuccess,
		Summary:       "Admin mengubah status aktif akun pengguna",
		Metadata: map[string]any{
			"target_username": updated.Username,
			"is_active":       updated.IsActive,
		},
	})

	msg := "Akun pengguna berhasil dinonaktifkan"
	if updated.IsActive {
		msg = "Akun pengguna berhasil diaktifkan kembali"
	}
	httpx.OK(w, http.StatusOK, msg, updated, nil)
}

// ResetPassword menangani POST /api/v1/users/{id}/reset-password.
func (h *UserHandler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	targetID, ok := parsePositiveUserID(w, r)
	if !ok {
		return
	}

	var payload service.ResetPasswordPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&payload); err != nil {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "Format JSON tidak valid")
		return
	}

	if err := h.svc.ResetPassword(r.Context(), targetID, payload); err != nil {
		h.writeError(w, r, "gagal mengatur ulang kata sandi pengguna", err)
		return
	}

	if actor, ok := auth.FromContext(r.Context()); ok {
		actorID := actor.UserID
		recordAuditEvent(r.Context(), h.audit, h.logger, repository.AuditLogInput{
			ActorUserID:   &actorID,
			ActorUsername: actor.Username,
			Action:        "user.reset_password",
			TargetType:    "user",
			TargetID:      strconv.FormatInt(targetID, 10),
			IPAddress:     h.extractIP(r),
			UserAgent:     r.UserAgent(),
			Status:        repository.AuditStatusSuccess,
			Summary:       "Admin mereset kata sandi akun lokal (must_change_password=true, sesi lama dicabut)",
			Metadata: map[string]any{
				"must_change_password": true,
			},
		})
	}

	httpx.OK(w, http.StatusOK, "Kata sandi akun lokal berhasil diperbarui", map[string]bool{"reset": true}, nil)
}

func parsePositiveUserID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	raw := strings.TrimSpace(chi.URLParam(r, "id"))
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(w, http.StatusBadRequest, httpx.CodeBadRequest, "ID pengguna tidak valid")
		return 0, false
	}
	return id, true
}

func (h *UserHandler) writeError(w http.ResponseWriter, r *http.Request, logMsg string, err error) {
	switch {
	case errors.Is(err, service.ErrValidation):
		msg := strings.TrimPrefix(err.Error(), service.ErrValidation.Error()+": ")
		httpx.Error(w, http.StatusUnprocessableEntity, httpx.CodeValidation, msg)
	case errors.Is(err, service.ErrUserConflict):
		msg := strings.TrimPrefix(err.Error(), service.ErrUserConflict.Error()+": ")
		httpx.Error(w, http.StatusConflict, httpx.CodeConflict, msg)
	case errors.Is(err, repository.ErrUserNotFound):
		httpx.Error(w, http.StatusNotFound, httpx.CodeNotFound, "Akun pengguna tidak ditemukan")
	default:
		h.logger.Error(logMsg, "request_id", chimw.GetReqID(r.Context()), "error", err)
		httpx.Error(w, http.StatusInternalServerError, httpx.CodeInternal, "Terjadi kesalahan pada server")
	}
}
