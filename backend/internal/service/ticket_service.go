package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/notifier"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

// Konstanta status tiket (alur sah: open -> in_progress -> resolved -> closed).
const (
	TicketStatusOpen       = "open"
	TicketStatusInProgress = "in_progress"
	TicketStatusResolved   = "resolved"
	TicketStatusClosed     = "closed"
)

// Konstanta prioritas tiket.
const (
	TicketPriorityLow      = "low"
	TicketPriorityMedium   = "medium"
	TicketPriorityHigh     = "high"
	TicketPriorityCritical = "critical"
)

// Konstanta kategori masalah tiket.
const (
	TicketCategoryDowntime        = "downtime"
	TicketCategorySSL             = "ssl"
	TicketCategoryContentAnomaly  = "content_anomaly"
	TicketCategoryDataHygiene     = "data_hygiene"
	TicketCategoryRationalization = "rationalization"
	TicketCategoryOther           = "other"
)

// Konstanta sumber temuan tiket.
const (
	TicketSourceManual      = "manual"
	TicketSourceHealthCheck = "health_check"
	TicketSourceDataHygiene = "data_hygiene"
	TicketSourceSimilarity  = "similarity"
)

// Konstanta target eskalasi tiket.
const (
	EscalationPICOPD         = "pic_opd"
	EscalationAdminPemdigi   = "admin_pemdigi"
	EscalationBekasikabCSIRT = "bekasikab_csirt"
)

// Konstanta aksi audit trail ticket_logs.
const (
	TicketLogActionCreated         = "created"
	TicketLogActionStatusChanged   = "status_changed"
	TicketLogActionAssigned        = "assigned"
	TicketLogActionEscalated       = "escalated"
	TicketLogActionPriorityChanged = "priority_changed"
	TicketLogActionCommented       = "commented"
)

// TicketStore adalah kontrak repository tiket yang dibutuhkan TicketService.
type TicketStore interface {
	List(ctx context.Context, filter repository.TicketFilter) ([]repository.TicketRecord, int, repository.TicketSummary, error)
	GetByID(ctx context.Context, id int64) (repository.TicketDetail, error)
	Create(ctx context.Context, in repository.CreateTicketInput) (repository.TicketDetail, error)
	UpdateStatus(ctx context.Context, in repository.UpdateTicketInput) (repository.TicketDetail, error)
	AddComment(ctx context.Context, ticketID int64, logIn repository.TicketLogInput) (repository.TicketLogRecord, error)
}

// TicketUserLookup adalah kontrak lookup akun pengguna untuk assignee tiket.
type TicketUserLookup interface {
	FindByID(ctx context.Context, id int64) (repository.UserRecord, error)
	ListActiveAssignees(ctx context.Context) ([]repository.AssigneeOption, error)
}

// TicketListMeta menggabungkan metadata pagination standar dengan ringkasan agregasi tiket.
type TicketListMeta struct {
	PaginationMeta
	Summary repository.TicketSummary `json:"summary"`
}

// TicketListResult menyimpan daftar tiket terpaginasi beserta ringkasan status.
type TicketListResult struct {
	Items []repository.TicketRecord
	Meta  TicketListMeta
}

// CreateTicketPayload adalah payload POST /api/v1/tickets.
type CreateTicketPayload struct {
	ServiceID        int64   `json:"service_id"`
	HealthCheckID    *int64  `json:"health_check_id"`
	SimilarityPairID *int64  `json:"similarity_pair_id"`
	HygieneIssueType *string `json:"hygiene_issue_type"`
	Source           string  `json:"source"`
	Title            string  `json:"title"`
	Description      string  `json:"description"`
	Category         string  `json:"category"`
	Priority         string  `json:"priority"`
	EscalationTarget string  `json:"escalation_target"`
	EscalateCSIRT    bool    `json:"escalate_csirt"`
	AssigneeID       *int64  `json:"assignee_id"`
}

// UpdateTicketStatusPayload adalah payload PATCH /api/v1/tickets/{id}/status.
type UpdateTicketStatusPayload struct {
	Status           string `json:"status"`
	EscalateCSIRT    bool   `json:"escalate_csirt"`
	EscalationTarget string `json:"escalation_target"`
	Priority         string `json:"priority"`
	AssigneeID       *int64 `json:"assignee_id"`
	ClearAssignee    bool   `json:"clear_assignee"`
	Note             string `json:"note"`
}

// TicketCommentPayload adalah payload POST /api/v1/tickets/{id}/comments.
type TicketCommentPayload struct {
	Note string `json:"note"`
}

// TicketService mengoordinasikan manajemen tiket, state machine, eskalasi CSIRT, RBAC, dan audit trail.
type TicketService struct {
	tickets  TicketStore
	services ServiceLookup
	users    TicketUserLookup
	notifier notifier.Notifier
}

// NewTicketService membuat TicketService.
func NewTicketService(tickets TicketStore, services ServiceLookup, users TicketUserLookup) *TicketService {
	return &TicketService{
		tickets:  tickets,
		services: services,
		users:    users,
		notifier: notifier.NewNoopNotifier(false, "", 30, 14),
	}
}

// SetNotifier menyuntikkan Notifier opsional (fallback ke NoopNotifier jika nil).
func (s *TicketService) SetNotifier(n notifier.Notifier) {
	if n == nil {
		n = notifier.NewNoopNotifier(false, "", 30, 14)
	}
	s.notifier = n
}

// CanTransitionStatus memeriksa apakah transisi status mengikuti alur sah:
// open -> in_progress -> resolved -> closed.
func CanTransitionStatus(from, to string) bool {
	switch from {
	case TicketStatusOpen:
		return to == TicketStatusInProgress
	case TicketStatusInProgress:
		return to == TicketStatusResolved
	case TicketStatusResolved:
		return to == TicketStatusClosed
	default:
		return false
	}
}

// isCSIRTManaged menentukan apakah tiket berada dalam cakupan tindak lanjut Tim CSIRT
// (dieskalasi ke BEKASIKAB-CSIRT atau kategori anomali konten).
func isCSIRTManaged(rec repository.TicketRecord) bool {
	return rec.EscalationTarget == EscalationBekasikabCSIRT || rec.Category == TicketCategoryContentAnomaly
}

// ListAssignees mengembalikan daftar pengguna aktif yang dapat ditugaskan menangani tiket.
func (s *TicketService) ListAssignees(ctx context.Context, actor auth.Identity) ([]repository.AssigneeOption, error) {
	if actor.Role != auth.RoleAdminKominfo && actor.Role != auth.RoleTimCSIRT {
		return nil, fmt.Errorf("%w: hanya Admin Kominfo dan Tim CSIRT yang dapat melihat daftar penanggung jawab", ErrForbidden)
	}
	return s.users.ListActiveAssignees(ctx)
}

// List mengembalikan daftar tiket berpaginasi sesuai filter & cakupan RBAC pengguna.
func (s *TicketService) List(ctx context.Context, actor auth.Identity, filter repository.TicketFilter) (TicketListResult, error) {
	scopedOPD, err := resolveScopedOPD(actor)
	if err != nil {
		return TicketListResult{}, err
	}
	filter.ScopedOPD = scopedOPD

	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.PerPage < 1 {
		filter.PerPage = 15
	}
	if filter.PerPage > 100 {
		filter.PerPage = 100
	}

	filter.Status = strings.ToLower(strings.TrimSpace(filter.Status))
	if filter.Status != "" && filter.Status != "active" && !isValidTicketStatus(filter.Status) {
		return TicketListResult{}, fmt.Errorf("%w: filter status tiket tidak valid", ErrValidation)
	}

	filter.Priority = strings.ToLower(strings.TrimSpace(filter.Priority))
	if filter.Priority != "" && !isValidTicketPriority(filter.Priority) {
		return TicketListResult{}, fmt.Errorf("%w: filter prioritas tiket tidak valid", ErrValidation)
	}

	filter.Category = strings.ToLower(strings.TrimSpace(filter.Category))
	if filter.Category != "" && !isValidTicketCategory(filter.Category) {
		return TicketListResult{}, fmt.Errorf("%w: filter kategori tiket tidak valid", ErrValidation)
	}

	filter.Source = strings.ToLower(strings.TrimSpace(filter.Source))
	if filter.Source != "" && !isValidTicketSource(filter.Source) {
		return TicketListResult{}, fmt.Errorf("%w: filter sumber tiket tidak valid", ErrValidation)
	}

	items, total, summary, err := s.tickets.List(ctx, filter)
	if err != nil {
		return TicketListResult{}, err
	}

	totalPages := 0
	if total > 0 {
		totalPages = (total + filter.PerPage - 1) / filter.PerPage
	}

	return TicketListResult{
		Items: items,
		Meta: TicketListMeta{
			PaginationMeta: PaginationMeta{
				Page:       filter.Page,
				PerPage:    filter.PerPage,
				Total:      total,
				TotalPages: totalPages,
			},
			Summary: summary,
		},
	}, nil
}

// GetByID mengambil detail satu tiket beserta kronologi audit trail ticket_logs.
func (s *TicketService) GetByID(ctx context.Context, actor auth.Identity, ticketID int64) (repository.TicketDetail, error) {
	if ticketID <= 0 {
		return repository.TicketDetail{}, fmt.Errorf("%w: id tiket tidak valid", ErrValidation)
	}

	detail, err := s.tickets.GetByID(ctx, ticketID)
	if err != nil {
		if errors.Is(err, repository.ErrTicketNotFound) {
			return repository.TicketDetail{}, ErrNotFound
		}
		return repository.TicketDetail{}, err
	}

	if actor.Role == auth.RoleOperatorOPD {
		if !sameOPD(actor.OPDName, detail.OPDName) {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD hanya dapat melihat tiket milik OPD-nya", ErrForbidden)
		}
	}

	return detail, nil
}

// Create membuat tiket baru (manual atau 1-klik dari Pilar 1/2/3), menerapkan anti-duplikasi tiket aktif
// dan mencatat audit trail awal secara atomik.
func (s *TicketService) Create(ctx context.Context, actor auth.Identity, payload CreateTicketPayload) (repository.TicketDetail, error) {
	if payload.ServiceID <= 0 {
		return repository.TicketDetail{}, fmt.Errorf("%w: layanan terdampak wajib dipilih", ErrValidation)
	}

	svc, err := s.services.GetByID(ctx, payload.ServiceID)
	if err != nil {
		if errors.Is(err, repository.ErrServiceNotFound) {
			return repository.TicketDetail{}, fmt.Errorf("%w: layanan tidak ditemukan", ErrNotFound)
		}
		return repository.TicketDetail{}, err
	}

	title := strings.TrimSpace(payload.Title)
	if title == "" {
		return repository.TicketDetail{}, fmt.Errorf("%w: judul tiket wajib diisi", ErrValidation)
	}
	if utf8.RuneCountInString(title) > 200 {
		return repository.TicketDetail{}, fmt.Errorf("%w: judul tiket maksimal 200 karakter", ErrValidation)
	}

	description := strings.TrimSpace(payload.Description)
	if utf8.RuneCountInString(description) > 5000 {
		return repository.TicketDetail{}, fmt.Errorf("%w: deskripsi tiket maksimal 5000 karakter", ErrValidation)
	}

	category := strings.ToLower(strings.TrimSpace(payload.Category))
	if !isValidTicketCategory(category) {
		return repository.TicketDetail{}, fmt.Errorf(
			"%w: kategori tiket harus salah satu dari downtime, ssl, content_anomaly, data_hygiene, rationalization, atau other",
			ErrValidation,
		)
	}

	source := strings.ToLower(strings.TrimSpace(payload.Source))
	if source == "" {
		switch {
		case payload.HealthCheckID != nil:
			source = TicketSourceHealthCheck
		case payload.SimilarityPairID != nil:
			source = TicketSourceSimilarity
		case payload.HygieneIssueType != nil && strings.TrimSpace(*payload.HygieneIssueType) != "":
			source = TicketSourceDataHygiene
		default:
			source = TicketSourceManual
		}
	}
	if !isValidTicketSource(source) {
		return repository.TicketDetail{}, fmt.Errorf("%w: sumber tiket tidak valid", ErrValidation)
	}

	var hygieneIssueType *string
	if payload.HygieneIssueType != nil && strings.TrimSpace(*payload.HygieneIssueType) != "" {
		t := strings.ToLower(strings.TrimSpace(*payload.HygieneIssueType))
		if !hygiene.ValidIssueTypes[t] {
			return repository.TicketDetail{}, fmt.Errorf("%w: jenis isu data hygiene tidak valid", ErrValidation)
		}
		hygieneIssueType = &t
	}

	escalationTarget := strings.ToLower(strings.TrimSpace(payload.EscalationTarget))
	if payload.EscalateCSIRT {
		escalationTarget = EscalationBekasikabCSIRT
	} else if escalationTarget == "" {
		if actor.Role == auth.RoleTimCSIRT && category == TicketCategoryContentAnomaly {
			escalationTarget = EscalationBekasikabCSIRT
		} else {
			escalationTarget = EscalationPICOPD
		}
	}
	if !isValidEscalationTarget(escalationTarget) {
		return repository.TicketDetail{}, fmt.Errorf("%w: target eskalasi harus pic_opd, admin_pemdigi, atau bekasikab_csirt", ErrValidation)
	}

	priority := strings.ToLower(strings.TrimSpace(payload.Priority))
	if priority == "" {
		if escalationTarget == EscalationBekasikabCSIRT || category == TicketCategoryContentAnomaly {
			priority = TicketPriorityCritical
		} else {
			priority = TicketPriorityMedium
		}
	}
	if !isValidTicketPriority(priority) {
		return repository.TicketDetail{}, fmt.Errorf("%w: prioritas harus low, medium, high, atau critical", ErrValidation)
	}

	// Aturan RBAC pembuatan tiket.
	switch actor.Role {
	case auth.RoleOperatorOPD:
		if !sameOPD(actor.OPDName, svc.OPDName) {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD hanya dapat membuat tiket untuk layanan milik OPD-nya", ErrForbidden)
		}
		if payload.EscalateCSIRT || escalationTarget != EscalationPICOPD {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD tidak berhak melakukan eskalasi lintas OPD atau ke BEKASIKAB-CSIRT", ErrForbidden)
		}
		if payload.AssigneeID != nil {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD tidak berhak menetapkan penanggung jawab tiket", ErrForbidden)
		}
	case auth.RoleTimCSIRT:
		if !isCSIRTSecurityCategory(category) && escalationTarget != EscalationBekasikabCSIRT {
			return repository.TicketDetail{}, fmt.Errorf("%w: tim CSIRT hanya dapat membuat tiket keamanan (anomali konten, SSL, downtime) atau eskalasi CSIRT", ErrForbidden)
		}
	case auth.RoleAdminKominfo:
		// Akses penuh.
	default:
		return repository.TicketDetail{}, ErrForbidden
	}

	// Validasi assignee bila diberikan.
	var assigneeName string
	if payload.AssigneeID != nil {
		if *payload.AssigneeID <= 0 {
			return repository.TicketDetail{}, fmt.Errorf("%w: id penanggung jawab tidak valid", ErrValidation)
		}
		u, err := s.users.FindByID(ctx, *payload.AssigneeID)
		if err != nil {
			if errors.Is(err, repository.ErrUserNotFound) {
				return repository.TicketDetail{}, fmt.Errorf("%w: pengguna penanggung jawab tidak ditemukan", ErrValidation)
			}
			return repository.TicketDetail{}, err
		}
		if !u.IsActive {
			return repository.TicketDetail{}, fmt.Errorf("%w: akun penanggung jawab tidak aktif", ErrValidation)
		}
		assigneeName = u.FullName
	}

	now := time.Now().UTC()
	var escalatedAt *time.Time
	openStatus := TicketStatusOpen
	createNote := fmt.Sprintf("Tiket dibuat untuk layanan %s (%s) — kategori %s, prioritas %s.", svc.Name, svc.OPDName, ticketCategoryLabel(category), ticketPriorityLabel(priority))

	logs := []repository.TicketLogInput{
		{
			ActorID:  actor.UserID,
			Action:   TicketLogActionCreated,
			ToStatus: &openStatus,
			Note:     &createNote,
		},
	}

	if escalationTarget == EscalationBekasikabCSIRT {
		escalatedAt = &now
		escNote := "Dieskalasi langsung ke BEKASIKAB-CSIRT saat pembuatan tiket."
		logs = append(logs, repository.TicketLogInput{
			ActorID:    actor.UserID,
			Action:     TicketLogActionEscalated,
			FromStatus: &openStatus,
			ToStatus:   &openStatus,
			Note:       &escNote,
		})
	}

	if payload.AssigneeID != nil {
		asgNote := fmt.Sprintf("Ditugaskan kepada %s.", assigneeName)
		logs = append(logs, repository.TicketLogInput{
			ActorID: actor.UserID,
			Action:  TicketLogActionAssigned,
			Note:    &asgNote,
		})
	}

	in := repository.CreateTicketInput{
		ServiceID:        svc.ID,
		HealthCheckID:    payload.HealthCheckID,
		SimilarityPairID: payload.SimilarityPairID,
		HygieneIssueType: hygieneIssueType,
		Source:           source,
		Title:            title,
		Description:      description,
		Category:         category,
		Priority:         priority,
		EscalationTarget: escalationTarget,
		EscalatedAt:      escalatedAt,
		ReporterID:       actor.UserID,
		AssigneeID:       payload.AssigneeID,
		Logs:             logs,
	}

	created, err := s.tickets.Create(ctx, in)
	if err != nil {
		return repository.TicketDetail{}, err
	}

	if s.notifier != nil && shouldNotifyTicketCreated(created.TicketRecord) {
		s.notifier.NotifyTicketEvent(notifier.TicketAlertEvent{
			Kind:             notifier.TicketEventCreated,
			TicketID:         created.ID,
			TicketCode:       created.TicketCode,
			ServiceID:        created.ServiceID,
			ServiceName:      created.ServiceName,
			OPDName:          created.OPDName,
			Title:            created.Title,
			Category:         created.Category,
			Priority:         created.Priority,
			Status:           created.Status,
			EscalationTarget: created.EscalationTarget,
			ActorName:        s.resolveActorName(ctx, actor, created.ReporterName),
			Note:             created.Description,
			OccurredAt:       created.CreatedAt,
		})
	}

	return created, nil
}

// UpdateStatus mengubah status tiket, eskalasi CSIRT, prioritas, dan/atau assignee secara terkendali
// sesuai state machine & RBAC, lalu mencatat seluruh perubahan ke ticket_logs dalam satu transaksi atomik.
func (s *TicketService) UpdateStatus(
	ctx context.Context,
	actor auth.Identity,
	ticketID int64,
	payload UpdateTicketStatusPayload,
) (repository.TicketDetail, error) {
	if ticketID <= 0 {
		return repository.TicketDetail{}, fmt.Errorf("%w: id tiket tidak valid", ErrValidation)
	}

	existing, err := s.tickets.GetByID(ctx, ticketID)
	if err != nil {
		if errors.Is(err, repository.ErrTicketNotFound) {
			return repository.TicketDetail{}, ErrNotFound
		}
		return repository.TicketDetail{}, err
	}

	// Cek otorisasi cakupan tiket terlebih dahulu.
	switch actor.Role {
	case auth.RoleOperatorOPD:
		if !sameOPD(actor.OPDName, existing.OPDName) {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD hanya dapat menindaklanjuti tiket milik OPD-nya", ErrForbidden)
		}
	case auth.RoleTimCSIRT:
		if !isCSIRTManaged(existing.TicketRecord) {
			return repository.TicketDetail{}, fmt.Errorf("%w: tim CSIRT hanya dapat menindaklanjuti tiket yang dieskalasi ke BEKASIKAB-CSIRT atau kategori anomali konten", ErrForbidden)
		}
	case auth.RoleAdminKominfo:
		// Akses penuh.
	default:
		return repository.TicketDetail{}, ErrForbidden
	}

	if existing.Status == TicketStatusClosed {
		return repository.TicketDetail{}, fmt.Errorf("%w: tiket yang sudah berstatus closed tidak dapat diubah lagi", ErrValidation)
	}

	// Tentukan target status.
	targetStatus := strings.TrimSpace(payload.Status)
	if targetStatus == "" {
		targetStatus = existing.Status
	}
	if !isValidTicketStatus(targetStatus) {
		return repository.TicketDetail{}, fmt.Errorf("%w: status tiket tidak valid (gunakan open, in_progress, resolved, atau closed)", ErrValidation)
	}
	statusChanged := targetStatus != existing.Status

	// Tentukan target prioritas.
	targetPriority := strings.TrimSpace(payload.Priority)
	if targetPriority == "" {
		targetPriority = existing.Priority
	}
	if !isValidTicketPriority(targetPriority) {
		return repository.TicketDetail{}, fmt.Errorf("%w: prioritas tiket tidak valid (gunakan low, medium, high, atau critical)", ErrValidation)
	}
	priorityChanged := targetPriority != existing.Priority

	// Tentukan target eskalasi.
	targetEscalation := strings.TrimSpace(payload.EscalationTarget)
	if payload.EscalateCSIRT {
		targetEscalation = EscalationBekasikabCSIRT
	} else if targetEscalation == "" {
		targetEscalation = existing.EscalationTarget
	}
	if !isValidEscalationTarget(targetEscalation) {
		return repository.TicketDetail{}, fmt.Errorf("%w: target eskalasi tidak valid", ErrValidation)
	}
	escalationChanged := targetEscalation != existing.EscalationTarget
	escalatingToCSIRT := escalationChanged && targetEscalation == EscalationBekasikabCSIRT

	// Tentukan target assignee.
	var targetAssigneeID *int64
	if payload.ClearAssignee {
		targetAssigneeID = nil
	} else if payload.AssigneeID != nil {
		id := *payload.AssigneeID
		targetAssigneeID = &id
	} else {
		targetAssigneeID = existing.AssigneeID
	}
	assigneeChanged := !equalInt64Ptr(targetAssigneeID, existing.AssigneeID)

	// Pembatasan aksi khusus role operator_opd.
	if actor.Role == auth.RoleOperatorOPD {
		if targetStatus == TicketStatusClosed {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD tidak dapat menutup tiket (closed); penutupan dilakukan oleh Admin Kominfo atau Tim CSIRT", ErrForbidden)
		}
		if payload.EscalateCSIRT || escalationChanged {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD tidak dapat melakukan eskalasi lintas OPD atau ke BEKASIKAB-CSIRT", ErrForbidden)
		}
		if priorityChanged || assigneeChanged {
			return repository.TicketDetail{}, fmt.Errorf("%w: operator OPD tidak dapat mengubah prioritas atau penanggung jawab tiket", ErrForbidden)
		}
	}

	if !statusChanged && !escalationChanged && !priorityChanged && !assigneeChanged {
		if payload.EscalateCSIRT && existing.EscalationTarget == EscalationBekasikabCSIRT {
			return repository.TicketDetail{}, fmt.Errorf("%w: tiket ini sudah dieskalasi ke BEKASIKAB-CSIRT", ErrValidation)
		}
		return repository.TicketDetail{}, fmt.Errorf("%w: tidak ada perubahan status, eskalasi, prioritas, atau penanggung jawab yang diminta", ErrValidation)
	}

	// Validasi state machine untuk transisi status.
	if statusChanged && !CanTransitionStatus(existing.Status, targetStatus) {
		return repository.TicketDetail{}, fmt.Errorf(
			"%w: transisi status dari '%s' ke '%s' tidak diizinkan (alur sah: open -> in_progress -> resolved -> closed)",
			ErrValidation, existing.Status, targetStatus,
		)
	}

	// Eskalasi hanya boleh pada tiket aktif (open / in_progress).
	if escalationChanged && (existing.Status == TicketStatusResolved || targetStatus == TicketStatusResolved || targetStatus == TicketStatusClosed) {
		return repository.TicketDetail{}, fmt.Errorf("%w: eskalasi hanya dapat dilakukan pada tiket aktif (open / in_progress)", ErrValidation)
	}

	note := strings.TrimSpace(payload.Note)
	if utf8.RuneCountInString(note) > 2000 {
		return repository.TicketDetail{}, fmt.Errorf("%w: catatan maksimal 2000 karakter", ErrValidation)
	}

	// Catatan wajib saat resolve atau eskalasi CSIRT.
	if statusChanged && targetStatus == TicketStatusResolved && note == "" {
		return repository.TicketDetail{}, fmt.Errorf("%w: catatan penyelesaian / bukti perbaikan wajib diisi saat mengubah status ke resolved", ErrValidation)
	}
	if escalatingToCSIRT && note == "" {
		return repository.TicketDetail{}, fmt.Errorf("%w: catatan alasan eskalasi wajib diisi saat mengeskalasi ke BEKASIKAB-CSIRT", ErrValidation)
	}

	// Validasi assignee baru jika berubah.
	var assigneeName string
	if assigneeChanged && targetAssigneeID != nil {
		if *targetAssigneeID <= 0 {
			return repository.TicketDetail{}, fmt.Errorf("%w: id penanggung jawab tidak valid", ErrValidation)
		}
		u, err := s.users.FindByID(ctx, *targetAssigneeID)
		if err != nil {
			if errors.Is(err, repository.ErrUserNotFound) {
				return repository.TicketDetail{}, fmt.Errorf("%w: pengguna penanggung jawab tidak ditemukan", ErrValidation)
			}
			return repository.TicketDetail{}, err
		}
		if !u.IsActive {
			return repository.TicketDetail{}, fmt.Errorf("%w: akun penanggung jawab tidak aktif", ErrValidation)
		}
		assigneeName = u.FullName
	}

	now := time.Now().UTC()
	resolvedAt := existing.ResolvedAt
	closedAt := existing.ClosedAt
	resolutionNote := existing.ResolutionNote
	escalatedAt := existing.EscalatedAt

	if statusChanged && targetStatus == TicketStatusResolved {
		if resolvedAt == nil {
			resolvedAt = &now
		}
		n := note
		resolutionNote = &n
	}
	if statusChanged && targetStatus == TicketStatusClosed {
		if resolvedAt == nil {
			resolvedAt = &now
		}
		closedAt = &now
	}
	if escalatingToCSIRT {
		escalatedAt = &now
	}

	// Susun seluruh entri audit trail untuk transaksi atomik.
	logs := make([]repository.TicketLogInput, 0, 4)
	fromStatus := existing.Status
	toStatus := targetStatus
	var notePtr *string
	if note != "" {
		n := note
		notePtr = &n
	}

	if escalationChanged {
		escNote := note
		if escalatingToCSIRT {
			escNote = fmt.Sprintf("Eskalasi ke BEKASIKAB-CSIRT: %s", note)
		} else if escNote == "" {
			escNote = fmt.Sprintf("Target eskalasi diubah dari %s menjadi %s.", escalationTargetLabel(existing.EscalationTarget), escalationTargetLabel(targetEscalation))
		} else {
			escNote = fmt.Sprintf("Target eskalasi diubah ke %s: %s", escalationTargetLabel(targetEscalation), note)
		}
		curSt := existing.Status
		logs = append(logs, repository.TicketLogInput{
			ActorID:    actor.UserID,
			Action:     TicketLogActionEscalated,
			FromStatus: &curSt,
			ToStatus:   &toStatus,
			Note:       &escNote,
		})
	}

	if statusChanged {
		logs = append(logs, repository.TicketLogInput{
			ActorID:    actor.UserID,
			Action:     TicketLogActionStatusChanged,
			FromStatus: &fromStatus,
			ToStatus:   &toStatus,
			Note:       notePtr,
		})
	}

	if priorityChanged {
		pNote := fmt.Sprintf("Prioritas diubah dari %s menjadi %s.", ticketPriorityLabel(existing.Priority), ticketPriorityLabel(targetPriority))
		if !statusChanged && !escalationChanged && note != "" {
			pNote += " Catatan: " + note
		}
		logs = append(logs, repository.TicketLogInput{
			ActorID: actor.UserID,
			Action:  TicketLogActionPriorityChanged,
			Note:    &pNote,
		})
	}

	if assigneeChanged {
		var aNote string
		if targetAssigneeID == nil {
			aNote = "Penugasan tiket dilepas."
		} else {
			aNote = fmt.Sprintf("Tiket ditugaskan kepada %s.", assigneeName)
		}
		if !statusChanged && !escalationChanged && !priorityChanged && note != "" {
			aNote += " Catatan: " + note
		}
		logs = append(logs, repository.TicketLogInput{
			ActorID: actor.UserID,
			Action:  TicketLogActionAssigned,
			Note:    &aNote,
		})
	}

	updated, err := s.tickets.UpdateStatus(ctx, repository.UpdateTicketInput{
		ID:               existing.ID,
		Status:           targetStatus,
		Priority:         targetPriority,
		EscalationTarget: targetEscalation,
		EscalatedAt:      escalatedAt,
		AssigneeID:       targetAssigneeID,
		ResolutionNote:   resolutionNote,
		ResolvedAt:       resolvedAt,
		ClosedAt:         closedAt,
		Logs:             logs,
	})
	if err != nil {
		return repository.TicketDetail{}, err
	}

	if s.notifier != nil {
		shouldEscalate := escalatingToCSIRT
		shouldResolve := statusChanged && targetStatus == TicketStatusResolved &&
			(updated.EscalationTarget == EscalationBekasikabCSIRT || updated.Priority == TicketPriorityCritical)

		if shouldEscalate || shouldResolve {
			actorName := s.resolveActorName(ctx, actor, "")
			if shouldEscalate {
				s.notifier.NotifyTicketEvent(notifier.TicketAlertEvent{
					Kind:             notifier.TicketEventEscalated,
					TicketID:         updated.ID,
					TicketCode:       updated.TicketCode,
					ServiceID:        updated.ServiceID,
					ServiceName:      updated.ServiceName,
					OPDName:          updated.OPDName,
					Title:            updated.Title,
					Category:         updated.Category,
					Priority:         updated.Priority,
					Status:           updated.Status,
					EscalationTarget: updated.EscalationTarget,
					ActorName:        actorName,
					Note:             note,
					OccurredAt:       updated.UpdatedAt,
				})
			}
			if shouldResolve {
				s.notifier.NotifyTicketEvent(notifier.TicketAlertEvent{
					Kind:             notifier.TicketEventResolved,
					TicketID:         updated.ID,
					TicketCode:       updated.TicketCode,
					ServiceID:        updated.ServiceID,
					ServiceName:      updated.ServiceName,
					OPDName:          updated.OPDName,
					Title:            updated.Title,
					Category:         updated.Category,
					Priority:         updated.Priority,
					Status:           updated.Status,
					EscalationTarget: updated.EscalationTarget,
					ActorName:        actorName,
					Note:             note,
					OccurredAt:       updated.UpdatedAt,
				})
			}
		}
	}

	return updated, nil
}

// AddComment menambahkan catatan tindak lanjut / bukti perbaikan ke ticket_logs (append-only).
func (s *TicketService) AddComment(
	ctx context.Context,
	actor auth.Identity,
	ticketID int64,
	payload TicketCommentPayload,
) (repository.TicketLogRecord, error) {
	if ticketID <= 0 {
		return repository.TicketLogRecord{}, fmt.Errorf("%w: id tiket tidak valid", ErrValidation)
	}

	existing, err := s.tickets.GetByID(ctx, ticketID)
	if err != nil {
		if errors.Is(err, repository.ErrTicketNotFound) {
			return repository.TicketLogRecord{}, ErrNotFound
		}
		return repository.TicketLogRecord{}, err
	}

	switch actor.Role {
	case auth.RoleOperatorOPD:
		if !sameOPD(actor.OPDName, existing.OPDName) {
			return repository.TicketLogRecord{}, fmt.Errorf("%w: operator OPD hanya dapat menambahkan catatan pada tiket milik OPD-nya", ErrForbidden)
		}
	case auth.RoleTimCSIRT:
		if !isCSIRTManaged(existing.TicketRecord) {
			return repository.TicketLogRecord{}, fmt.Errorf("%w: tim CSIRT hanya dapat menindaklanjuti tiket yang dieskalasi ke BEKASIKAB-CSIRT atau kategori anomali konten", ErrForbidden)
		}
	case auth.RoleAdminKominfo:
		// Akses penuh.
	default:
		return repository.TicketLogRecord{}, ErrForbidden
	}

	if existing.Status == TicketStatusClosed {
		return repository.TicketLogRecord{}, fmt.Errorf("%w: tiket yang sudah ditutup tidak dapat menerima catatan baru", ErrValidation)
	}

	note := strings.TrimSpace(payload.Note)
	if note == "" {
		return repository.TicketLogRecord{}, fmt.Errorf("%w: catatan tindak lanjut wajib diisi", ErrValidation)
	}
	if utf8.RuneCountInString(note) > 2000 {
		return repository.TicketLogRecord{}, fmt.Errorf("%w: catatan maksimal 2000 karakter", ErrValidation)
	}

	curStatus := existing.Status
	return s.tickets.AddComment(ctx, existing.ID, repository.TicketLogInput{
		ActorID:    actor.UserID,
		Action:     TicketLogActionCommented,
		FromStatus: &curStatus,
		ToStatus:   &curStatus,
		Note:       &note,
	})
}

func shouldNotifyTicketCreated(rec repository.TicketRecord) bool {
	return rec.EscalationTarget == EscalationBekasikabCSIRT ||
		rec.Priority == TicketPriorityCritical ||
		rec.Priority == TicketPriorityHigh ||
		rec.Category == TicketCategoryContentAnomaly
}

func (s *TicketService) resolveActorName(ctx context.Context, actor auth.Identity, fallback string) string {
	if trimmed := strings.TrimSpace(fallback); trimmed != "" {
		return trimmed
	}
	if s.users != nil && actor.UserID > 0 {
		if u, err := s.users.FindByID(ctx, actor.UserID); err == nil && strings.TrimSpace(u.FullName) != "" {
			return u.FullName
		}
	}
	if strings.TrimSpace(actor.Username) != "" {
		return actor.Username
	}
	return "Pengguna PRIMA"
}

func sameOPD(actorOPD *string, targetOPD string) bool {
	if actorOPD == nil || strings.TrimSpace(*actorOPD) == "" {
		return false
	}
	return strings.EqualFold(strings.TrimSpace(*actorOPD), strings.TrimSpace(targetOPD))
}

func equalInt64Ptr(a, b *int64) bool {
	if a == nil && b == nil {
		return true
	}
	if a == nil || b == nil {
		return false
	}
	return *a == *b
}

func isValidTicketStatus(v string) bool {
	switch v {
	case TicketStatusOpen, TicketStatusInProgress, TicketStatusResolved, TicketStatusClosed:
		return true
	default:
		return false
	}
}

func isValidTicketPriority(v string) bool {
	switch v {
	case TicketPriorityLow, TicketPriorityMedium, TicketPriorityHigh, TicketPriorityCritical:
		return true
	default:
		return false
	}
}

func isValidTicketCategory(v string) bool {
	switch v {
	case TicketCategoryDowntime, TicketCategorySSL, TicketCategoryContentAnomaly,
		TicketCategoryDataHygiene, TicketCategoryRationalization, TicketCategoryOther:
		return true
	default:
		return false
	}
}

func isCSIRTSecurityCategory(v string) bool {
	switch v {
	case TicketCategoryContentAnomaly, TicketCategorySSL, TicketCategoryDowntime:
		return true
	default:
		return false
	}
}

func isValidTicketSource(v string) bool {
	switch v {
	case TicketSourceManual, TicketSourceHealthCheck, TicketSourceDataHygiene, TicketSourceSimilarity:
		return true
	default:
		return false
	}
}

func isValidEscalationTarget(v string) bool {
	switch v {
	case EscalationPICOPD, EscalationAdminPemdigi, EscalationBekasikabCSIRT:
		return true
	default:
		return false
	}
}

func ticketCategoryLabel(v string) string {
	switch v {
	case TicketCategoryDowntime:
		return "Downtime / Gangguan"
	case TicketCategorySSL:
		return "Sertifikat SSL/TLS"
	case TicketCategoryContentAnomaly:
		return "Anomali Konten / Keamanan"
	case TicketCategoryDataHygiene:
		return "Kebersihan Data"
	case TicketCategoryRationalization:
		return "Rasionalisasi / Kemiripan"
	case TicketCategoryOther:
		return "Lainnya"
	default:
		return v
	}
}

func ticketPriorityLabel(v string) string {
	switch v {
	case TicketPriorityLow:
		return "Rendah"
	case TicketPriorityMedium:
		return "Sedang"
	case TicketPriorityHigh:
		return "Tinggi"
	case TicketPriorityCritical:
		return "Kritis"
	default:
		return v
	}
}

func escalationTargetLabel(v string) string {
	switch v {
	case EscalationPICOPD:
		return "PIC OPD"
	case EscalationAdminPemdigi:
		return "Admin Pemdigi"
	case EscalationBekasikabCSIRT:
		return "BEKASIKAB-CSIRT"
	default:
		return v
	}
}
