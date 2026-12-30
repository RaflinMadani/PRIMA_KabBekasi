package service

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/notifier"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

type fakeTicketStore struct {
	nextID       int64
	nextLogID    int64
	tickets      map[int64]repository.TicketRecord
	logs         map[int64][]repository.TicketLogRecord
	services     map[int64]repository.ServiceRecord
	lastFilter   repository.TicketFilter
	updateCalls  int
	commentCalls int
}

func newFakeTicketStore(services map[int64]repository.ServiceRecord) *fakeTicketStore {
	return &fakeTicketStore{
		nextID:   1,
		nextLogID: 1,
		tickets:  make(map[int64]repository.TicketRecord),
		logs:     make(map[int64][]repository.TicketLogRecord),
		services: services,
	}
}

func (f *fakeTicketStore) List(_ context.Context, filter repository.TicketFilter) ([]repository.TicketRecord, int, repository.TicketSummary, error) {
	f.lastFilter = filter
	items := make([]repository.TicketRecord, 0)
	for _, t := range f.tickets {
		if filter.ScopedOPD != "" && t.OPDName != filter.ScopedOPD {
			continue
		}
		items = append(items, t)
	}
	return items, len(items), repository.TicketSummary{Total: len(items)}, nil
}

func (f *fakeTicketStore) GetByID(_ context.Context, id int64) (repository.TicketDetail, error) {
	rec, ok := f.tickets[id]
	if !ok {
		return repository.TicketDetail{}, repository.ErrTicketNotFound
	}
	logsCopy := append([]repository.TicketLogRecord(nil), f.logs[id]...)
	return repository.TicketDetail{TicketRecord: rec, Logs: logsCopy}, nil
}

func (f *fakeTicketStore) Create(_ context.Context, in repository.CreateTicketInput) (repository.TicketDetail, error) {
	// Simulasikan proteksi anti-duplikasi tiket aktif pada (service_id, category).
	for _, existing := range f.tickets {
		if existing.ServiceID == in.ServiceID &&
			existing.Category == in.Category &&
			(existing.Status == TicketStatusOpen || existing.Status == TicketStatusInProgress) {
			return repository.TicketDetail{}, &repository.DuplicateActiveTicketError{
				ExistingTicketID:     existing.ID,
				ExistingTicketCode:   existing.TicketCode,
				ExistingTicketStatus: existing.Status,
			}
		}
	}

	id := f.nextID
	f.nextID++
	svc := f.services[in.ServiceID]
	now := time.Now().UTC()
	rec := repository.TicketRecord{
		ID:               id,
		TicketCode:       fmt.Sprintf("INC-2026-%04d", id),
		ServiceID:        in.ServiceID,
		ServiceName:      svc.Name,
		OPDName:          svc.OPDName,
		HealthCheckID:    in.HealthCheckID,
		SimilarityPairID: in.SimilarityPairID,
		HygieneIssueType: in.HygieneIssueType,
		Source:           in.Source,
		Title:            in.Title,
		Description:      in.Description,
		Category:         in.Category,
		Priority:         in.Priority,
		Status:           TicketStatusOpen,
		EscalationTarget: in.EscalationTarget,
		EscalatedCSIRT:   in.EscalationTarget == EscalationBekasikabCSIRT,
		EscalatedAt:      in.EscalatedAt,
		ReporterID:       in.ReporterID,
		AssigneeID:       in.AssigneeID,
		CreatedAt:        now,
		UpdatedAt:        now,
	}
	f.tickets[id] = rec

	for _, l := range in.Logs {
		f.logs[id] = append(f.logs[id], repository.TicketLogRecord{
			ID:         f.nextLogID,
			TicketID:   id,
			ActorID:    l.ActorID,
			Action:     l.Action,
			FromStatus: l.FromStatus,
			ToStatus:   l.ToStatus,
			Note:       l.Note,
			CreatedAt:  now,
		})
		f.nextLogID++
	}

	return f.GetByID(context.Background(), id)
}

func (f *fakeTicketStore) UpdateStatus(_ context.Context, in repository.UpdateTicketInput) (repository.TicketDetail, error) {
	f.updateCalls++
	rec, ok := f.tickets[in.ID]
	if !ok {
		return repository.TicketDetail{}, repository.ErrTicketNotFound
	}
	rec.Status = in.Status
	rec.Priority = in.Priority
	rec.EscalationTarget = in.EscalationTarget
	rec.EscalatedCSIRT = in.EscalationTarget == EscalationBekasikabCSIRT
	rec.EscalatedAt = in.EscalatedAt
	rec.AssigneeID = in.AssigneeID
	rec.ResolutionNote = in.ResolutionNote
	rec.ResolvedAt = in.ResolvedAt
	rec.ClosedAt = in.ClosedAt
	rec.UpdatedAt = time.Now().UTC()
	f.tickets[in.ID] = rec

	now := time.Now().UTC()
	for _, l := range in.Logs {
		f.logs[in.ID] = append(f.logs[in.ID], repository.TicketLogRecord{
			ID:         f.nextLogID,
			TicketID:   in.ID,
			ActorID:    l.ActorID,
			Action:     l.Action,
			FromStatus: l.FromStatus,
			ToStatus:   l.ToStatus,
			Note:       l.Note,
			CreatedAt:  now,
		})
		f.nextLogID++
	}
	return f.GetByID(context.Background(), in.ID)
}

func (f *fakeTicketStore) AddComment(_ context.Context, ticketID int64, logIn repository.TicketLogInput) (repository.TicketLogRecord, error) {
	f.commentCalls++
	rec := repository.TicketLogRecord{
		ID:         f.nextLogID,
		TicketID:   ticketID,
		ActorID:    logIn.ActorID,
		Action:     logIn.Action,
		FromStatus: logIn.FromStatus,
		ToStatus:   logIn.ToStatus,
		Note:       logIn.Note,
		CreatedAt:  time.Now().UTC(),
	}
	f.nextLogID++
	f.logs[ticketID] = append(f.logs[ticketID], rec)
	return rec, nil
}

type fakeTicketUserLookup struct {
	users map[int64]repository.UserRecord
}

func (f *fakeTicketUserLookup) FindByID(_ context.Context, id int64) (repository.UserRecord, error) {
	if u, ok := f.users[id]; ok {
		return u, nil
	}
	return repository.UserRecord{}, repository.ErrUserNotFound
}

func (f *fakeTicketUserLookup) ListActiveAssignees(_ context.Context) ([]repository.AssigneeOption, error) {
	out := make([]repository.AssigneeOption, 0, len(f.users))
	for _, u := range f.users {
		if u.IsActive {
			out = append(out, repository.AssigneeOption{
				ID:       u.ID,
				Username: u.Username,
				FullName: u.FullName,
				Role:     u.Role,
				OPDName:  u.OPDName,
			})
		}
	}
	return out, nil
}

func setupTicketTestEnv() (*TicketService, *fakeTicketStore) {
	services := map[int64]repository.ServiceRecord{
		10: {ID: 10, Name: "PPDB Online", OPDName: "Dinas Pendidikan"},
		20: {ID: 20, Name: "SIMRS RSUD", OPDName: "Dinas Kesehatan"},
	}
	store := newFakeTicketStore(services)
	svcLookup := &fakeServiceLookup{items: services}
	disdik := "Dinas Pendidikan"
	userLookup := &fakeTicketUserLookup{
		users: map[int64]repository.UserRecord{
			1: {ID: 1, Username: "admin", FullName: "Admin Kominfo", Role: auth.RoleAdminKominfo, IsActive: true},
			2: {ID: 2, Username: "csirt", FullName: "Analis CSIRT", Role: auth.RoleTimCSIRT, IsActive: true},
			3: {ID: 3, Username: "op_disdik", FullName: "Operator Disdik", Role: auth.RoleOperatorOPD, OPDName: &disdik, IsActive: true},
		},
	}
	return NewTicketService(store, svcLookup, userLookup), store
}

func TestTicketService_StatusTransitionsAndAuditLogs(t *testing.T) {
	svc, _ := setupTicketTestEnv()
	ctx := context.Background()
	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	// 1. Buat tiket baru -> wajib mencatat log 'created'.
	created, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID:   10,
		Title:       "PPDB tidak dapat diakses (HTTP 503)",
		Description: "Timeout sejak pukul 08.00 WIB",
		Category:    TicketCategoryDowntime,
		Priority:    TicketPriorityHigh,
		Source:      TicketSourceHealthCheck,
	})
	if err != nil {
		t.Fatalf("Create gagal: %v", err)
	}
	if created.Status != TicketStatusOpen {
		t.Fatalf("status awal diharapkan open, dapat %q", created.Status)
	}
	if len(created.Logs) != 1 || created.Logs[0].Action != TicketLogActionCreated {
		t.Fatalf("log awal harus 1 entri 'created', dapat %+v", created.Logs)
	}

	// 2. Transisi ilegal: open -> resolved dan open -> closed wajib ditolak.
	if _, err := svc.UpdateStatus(ctx, admin, created.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "Langsung selesai",
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("open -> resolved seharusnya ErrValidation, dapat %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, admin, created.ID, UpdateTicketStatusPayload{
		Status: TicketStatusClosed,
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("open -> closed seharusnya ErrValidation, dapat %v", err)
	}

	// 3. Transisi sah: open -> in_progress disertai penugasan & perubahan prioritas -> semua tercatat ke ticket_logs.
	assigneeID := int64(3)
	inProg, err := svc.UpdateStatus(ctx, admin, created.ID, UpdateTicketStatusPayload{
		Status:     TicketStatusInProgress,
		Priority:   TicketPriorityCritical,
		AssigneeID: &assigneeID,
		Note:       "Tim infrastruktur sedang memeriksa server aplikasi",
	})
	if err != nil {
		t.Fatalf("open -> in_progress gagal: %v", err)
	}
	if inProg.Status != TicketStatusInProgress || inProg.Priority != TicketPriorityCritical || inProg.AssigneeID == nil || *inProg.AssigneeID != 3 {
		t.Fatalf("perubahan tiket tidak sesuai: %+v", inProg.TicketRecord)
	}
	// Harus ada 4 log total: created + status_changed + priority_changed + assigned.
	if len(inProg.Logs) != 4 {
		t.Fatalf("diharapkan 4 entri audit log, dapat %d: %+v", len(inProg.Logs), inProg.Logs)
	}

	// 4. Resolve tanpa catatan wajib ditolak.
	if _, err := svc.UpdateStatus(ctx, admin, created.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "   ",
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("resolved tanpa catatan seharusnya ErrValidation, dapat %v", err)
	}

	// 5. Transisi sah: in_progress -> resolved dengan catatan bukti perbaikan.
	resolved, err := svc.UpdateStatus(ctx, admin, created.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "Service Nginx & PHP-FPM telah direstart, HTTP 200 normal",
	})
	if err != nil {
		t.Fatalf("in_progress -> resolved gagal: %v", err)
	}
	if resolved.Status != TicketStatusResolved || resolved.ResolvedAt == nil || resolved.ResolutionNote == nil {
		t.Fatalf("metadata resolved tidak lengkap: %+v", resolved.TicketRecord)
	}

	// 6. Tambah komentar tindak lanjut -> tercatat sebagai action 'commented'.
	commentLog, err := svc.AddComment(ctx, admin, created.ID, TicketCommentPayload{
		Note: "Monitoring 30 menit terakhir stabil",
	})
	if err != nil {
		t.Fatalf("AddComment gagal: %v", err)
	}
	if commentLog.Action != TicketLogActionCommented {
		t.Fatalf("aksi komentar diharapkan 'commented', dapat %q", commentLog.Action)
	}

	// 7. Transisi sah: resolved -> closed.
	closed, err := svc.UpdateStatus(ctx, admin, created.ID, UpdateTicketStatusPayload{
		Status: TicketStatusClosed,
		Note:   "Diverifikasi normal oleh Diskominfosantik",
	})
	if err != nil {
		t.Fatalf("resolved -> closed gagal: %v", err)
	}
	if closed.Status != TicketStatusClosed || closed.ClosedAt == nil {
		t.Fatalf("metadata closed tidak lengkap: %+v", closed.TicketRecord)
	}

	// 8. Tiket closed tidak boleh diubah lagi maupun ditambah komentar.
	if _, err := svc.UpdateStatus(ctx, admin, created.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("mutasi tiket closed seharusnya ErrValidation, dapat %v", err)
	}
	if _, err := svc.AddComment(ctx, admin, created.ID, TicketCommentPayload{Note: "Terlambat"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("komentar pada tiket closed seharusnya ErrValidation, dapat %v", err)
	}
}

func TestTicketService_DuplicateActiveTicketProtection(t *testing.T) {
	svc, _ := setupTicketTestEnv()
	ctx := context.Background()
	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	first, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10,
		Title:     "SSL hampir kedaluwarsa",
		Category:  TicketCategorySSL,
		Priority:  TicketPriorityHigh,
	})
	if err != nil {
		t.Fatalf("Create tiket pertama gagal: %v", err)
	}

	// Duplikat aktif (service_id=10, category=ssl) harus mengembalikan DuplicateActiveTicketError beserta ID tiket eksisting.
	// Sekaligus pastikan pencocokan kategori konsisten meski memiliki spasi atau huruf kapital.
	_, err = svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10,
		Title:     "SSL kedaluwarsa lagi",
		Category:  " SSL ",
		Priority:  TicketPriorityCritical,
	})
	var dupErr *repository.DuplicateActiveTicketError
	if !errors.As(err, &dupErr) {
		t.Fatalf("diharapkan DuplicateActiveTicketError, dapat %v", err)
	}
	if dupErr.ExistingTicketID != first.ID || dupErr.ExistingTicketCode != first.TicketCode {
		t.Fatalf("detail duplikat tidak cocok: got id=%d code=%s, want id=%d code=%s",
			dupErr.ExistingTicketID, dupErr.ExistingTicketCode, first.ID, first.TicketCode)
	}
	if dupErr.Error() != repository.ErrMsgDuplicateActiveTicket {
		t.Fatalf("pesan DuplicateActiveTicketError tidak sesuai: got %q, want %q", dupErr.Error(), repository.ErrMsgDuplicateActiveTicket)
	}

	// Kategori berbeda untuk layanan yang sama tetap diizinkan.
	if _, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10,
		Title:     "PIC layanan kosong",
		Category:  TicketCategoryDataHygiene,
		Priority:  TicketPriorityMedium,
	}); err != nil {
		t.Fatalf("kategori berbeda pada layanan sama seharusnya diizinkan, dapat %v", err)
	}

	// Setelah tiket pertama diselesaikan (resolved), tiket baru dengan kategori yang sama boleh dibuat kembali.
	if _, err := svc.UpdateStatus(ctx, admin, first.ID, UpdateTicketStatusPayload{Status: TicketStatusInProgress}); err != nil {
		t.Fatalf("open -> in_progress gagal: %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, admin, first.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "Sertifikat diperbarui",
	}); err != nil {
		t.Fatalf("in_progress -> resolved gagal: %v", err)
	}

	if _, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10,
		Title:     "SSL baru bermasalah kembali",
		Category:  TicketCategorySSL,
		Priority:  TicketPriorityHigh,
	}); err != nil {
		t.Fatalf("setelah tiket lama resolved, pembuatan tiket baru seharusnya berhasil, dapat %v", err)
	}
}

func TestTicketService_OperatorOPDRBACRestrictions(t *testing.T) {
	svc, store := setupTicketTestEnv()
	ctx := context.Background()
	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	disdik := "Dinas Pendidikan"
	opDisdik := auth.Identity{UserID: 3, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &disdik}

	// Tiket untuk OPD lain (Dinas Kesehatan, service 20).
	otherOPDTicket, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 20,
		Title:     "SIMRS melambat",
		Category:  TicketCategoryDowntime,
	})
	if err != nil {
		t.Fatalf("setup tiket OPD lain gagal: %v", err)
	}

	// 1. Operator OPD tidak boleh membuat tiket untuk OPD lain.
	if _, err := svc.Create(ctx, opDisdik, CreateTicketPayload{
		ServiceID: 20,
		Title:     "Coba lapor OPD lain",
		Category:  TicketCategoryDataHygiene,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator OPD membuat tiket lintas OPD seharusnya ErrForbidden, dapat %v", err)
	}

	// 2. Operator OPD tidak boleh melihat detail / ubah status / komentar tiket OPD lain.
	if _, err := svc.GetByID(ctx, opDisdik, otherOPDTicket.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("GetByID lintas OPD seharusnya ErrForbidden, dapat %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, opDisdik, otherOPDTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("UpdateStatus lintas OPD seharusnya ErrForbidden, dapat %v", err)
	}
	if _, err := svc.AddComment(ctx, opDisdik, otherOPDTicket.ID, TicketCommentPayload{
		Note: "Coba komentar lintas OPD",
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("AddComment lintas OPD seharusnya ErrForbidden, dapat %v", err)
	}

	// 3. Operator OPD tidak boleh melakukan eskalasi CSIRT saat membuat tiket.
	if _, err := svc.Create(ctx, opDisdik, CreateTicketPayload{
		ServiceID:     10,
		Title:         "Indikasi defacement",
		Category:      TicketCategoryContentAnomaly,
		EscalateCSIRT: true,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator OPD tidak boleh eskalasi CSIRT saat create, dapat %v", err)
	}

	// 4. Operator OPD dapat membuat tiket untuk OPD-nya sendiri.
	ownTicket, err := svc.Create(ctx, opDisdik, CreateTicketPayload{
		ServiceID: 10,
		Title:     "Lengkapi kontak PIC PPDB",
		Category:  TicketCategoryDataHygiene,
		Priority:  TicketPriorityMedium,
	})
	if err != nil {
		t.Fatalf("operator OPD membuat tiket OPD sendiri gagal: %v", err)
	}

	// 5. List oleh operator OPD wajib otomatis membatasi ScopedOPD ke OPD miliknya.
	listRes, err := svc.List(ctx, opDisdik, repository.TicketFilter{OPDName: "Dinas Kesehatan"})
	if err != nil {
		t.Fatalf("List oleh operator OPD gagal: %v", err)
	}
	if store.lastFilter.ScopedOPD != disdik {
		t.Fatalf("ScopedOPD diharapkan %q, dapat %q", disdik, store.lastFilter.ScopedOPD)
	}
	if len(listRes.Items) != 1 || listRes.Items[0].ID != ownTicket.ID {
		t.Fatalf("operator OPD hanya boleh melihat tiket OPD-nya sendiri, dapat %+v", listRes.Items)
	}

	// 6. Operator OPD tidak boleh mengeskalasi ke CSIRT atau mengubah prioritas/assignee.
	if _, err := svc.UpdateStatus(ctx, opDisdik, ownTicket.ID, UpdateTicketStatusPayload{
		EscalateCSIRT: true,
		Note:          "Minta eskalasi",
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator OPD eskalasi CSIRT seharusnya ErrForbidden, dapat %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, opDisdik, ownTicket.ID, UpdateTicketStatusPayload{
		Priority: TicketPriorityCritical,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator OPD ubah prioritas seharusnya ErrForbidden, dapat %v", err)
	}

	// 7. Operator OPD boleh open -> in_progress -> resolved + tambah komentar bukti perbaikan.
	if _, err := svc.UpdateStatus(ctx, opDisdik, ownTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
		Note:   "Sedang melengkapi data PIC",
	}); err != nil {
		t.Fatalf("operator OPD open -> in_progress gagal: %v", err)
	}
	if _, err := svc.AddComment(ctx, opDisdik, ownTicket.ID, TicketCommentPayload{
		Note: "Sudah berkoordinasi dengan Kasubbag Umum Disdik",
	}); err != nil {
		t.Fatalf("operator OPD tambah komentar gagal: %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, opDisdik, ownTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "Nama dan kontak PIC sudah dilengkapi pada katalog",
	}); err != nil {
		t.Fatalf("operator OPD in_progress -> resolved gagal: %v", err)
	}

	// 8. Operator OPD TIDAK boleh menutup tiket (closed).
	if _, err := svc.UpdateStatus(ctx, opDisdik, ownTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusClosed,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator OPD menutup tiket seharusnya ErrForbidden, dapat %v", err)
	}
}

func TestTicketService_CSIRTEscalationAndScope(t *testing.T) {
	svc, _ := setupTicketTestEnv()
	ctx := context.Background()
	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	csirt := auth.Identity{UserID: 2, Username: "csirt", Role: auth.RoleTimCSIRT}

	// Tim CSIRT tidak boleh membuat tiket non-keamanan (data_hygiene).
	if _, err := svc.Create(ctx, csirt, CreateTicketPayload{
		ServiceID: 10,
		Title:     "Deskripsi singkat",
		Category:  TicketCategoryDataHygiene,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("tim_csirt membuat tiket data_hygiene seharusnya ErrForbidden, dapat %v", err)
	}

	// Buat tiket downtime biasa (non-CSIRT) oleh admin.
	nonCSIRTTicket, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10,
		Title:     "Server lambat sementara",
		Category:  TicketCategoryDowntime,
	})
	if err != nil {
		t.Fatalf("create tiket non-CSIRT gagal: %v", err)
	}

	// Tim CSIRT tidak boleh mengubah status tiket yang belum dieskalasi ke CSIRT dan bukan anomali.
	if _, err := svc.UpdateStatus(ctx, csirt, nonCSIRTTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("tim_csirt ubah status tiket non-CSIRT seharusnya ErrForbidden, dapat %v", err)
	}

	// Eskalasi ke BEKASIKAB-CSIRT tanpa catatan wajib ditolak.
	if _, err := svc.UpdateStatus(ctx, admin, nonCSIRTTicket.ID, UpdateTicketStatusPayload{
		EscalateCSIRT: true,
		Note:          "",
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("eskalasi CSIRT tanpa catatan seharusnya ErrValidation, dapat %v", err)
	}

	// Admin mengeskalasi tiket ke BEKASIKAB-CSIRT dengan catatan wajib -> log 'escalated' tercatat.
	escalated, err := svc.UpdateStatus(ctx, admin, nonCSIRTTicket.ID, UpdateTicketStatusPayload{
		EscalateCSIRT: true,
		Note:          "Dicurigai serangan DDoS pada jam kerja",
	})
	if err != nil {
		t.Fatalf("eskalasi CSIRT gagal: %v", err)
	}
	if !escalated.EscalatedCSIRT || escalated.EscalatedAt == nil {
		t.Fatalf("flag eskalasi CSIRT tidak terpasang: %+v", escalated.TicketRecord)
	}
	lastLog := escalated.Logs[len(escalated.Logs)-1]
	if lastLog.Action != TicketLogActionEscalated {
		t.Fatalf("log terakhir diharapkan 'escalated', dapat %q", lastLog.Action)
	}

	// Setelah dieskalasi ke CSIRT, Tim CSIRT kini dapat menindaklanjuti hingga closed.
	if _, err := svc.UpdateStatus(ctx, csirt, escalated.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
		Note:   "Tim BEKASIKAB-CSIRT melakukan mitigasi WAF",
	}); err != nil {
		t.Fatalf("tim_csirt tindak lanjut tiket eskalasi gagal: %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, csirt, escalated.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "Mitigasi selesai, lalu lintas kembali normal",
	}); err != nil {
		t.Fatalf("tim_csirt resolve tiket eskalasi gagal: %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, csirt, escalated.ID, UpdateTicketStatusPayload{
		Status: TicketStatusClosed,
		Note:   "Insiden ditutup setelah verifikasi CSIRT",
	}); err != nil {
		t.Fatalf("tim_csirt tutup tiket eskalasi gagal: %v", err)
	}
}

func TestTicketService_NotifierTriggersOnHighCriticalCSIRTCreateEscalateResolve(t *testing.T) {
	svc, _ := setupTicketTestEnv()
	recNotifier := &recordingNotifier{}
	svc.SetNotifier(recNotifier)

	ctx := context.Background()
	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	csirt := auth.Identity{UserID: 2, Username: "csirt", Role: auth.RoleTimCSIRT}

	// 1. Tiket medium data_hygiene -> tidak mengirim notifikasi.
	lowTicket, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10,
		Title:     "Lengkapi metadata PIC",
		Category:  TicketCategoryDataHygiene,
		Priority:  TicketPriorityMedium,
	})
	if err != nil {
		t.Fatalf("Create medium ticket failed: %v", err)
	}
	if len(recNotifier.ticketEvents) != 0 {
		t.Fatalf("expected 0 events for medium data_hygiene ticket, got %d", len(recNotifier.ticketEvents))
	}

	// 2. Tiket high -> mengirim TicketEventCreated.
	highTicket, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10,
		Title:     "Server PPDB down 500",
		Category:  TicketCategoryDowntime,
		Priority:  TicketPriorityHigh,
	})
	if err != nil {
		t.Fatalf("Create high ticket failed: %v", err)
	}
	if len(recNotifier.ticketEvents) != 1 || recNotifier.ticketEvents[0].Kind != notifier.TicketEventCreated {
		t.Fatalf("expected TicketEventCreated for high ticket, got %+v", recNotifier.ticketEvents)
	}

	// 3. Eskalasi tiket ke BEKASIKAB-CSIRT -> mengirim TicketEventEscalated dengan catatan & nama aktor.
	if _, err := svc.UpdateStatus(ctx, admin, highTicket.ID, UpdateTicketStatusPayload{
		Status:        TicketStatusInProgress,
		EscalateCSIRT: true,
		Note:          "Indikasi serangan brute force",
	}); err != nil {
		t.Fatalf("Escalate to CSIRT failed: %v", err)
	}
	if len(recNotifier.ticketEvents) != 2 {
		t.Fatalf("expected 2 ticket events after escalation, got %d", len(recNotifier.ticketEvents))
	}
	escEvt := recNotifier.ticketEvents[1]
	if escEvt.Kind != notifier.TicketEventEscalated || escEvt.ActorName != "Admin Kominfo" || escEvt.Note != "Indikasi serangan brute force" {
		t.Fatalf("unexpected escalated event: %+v", escEvt)
	}

	// 4. Resolve tiket CSIRT -> mengirim TicketEventResolved.
	if _, err := svc.UpdateStatus(ctx, csirt, highTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "Mitigasi WAF selesai",
	}); err != nil {
		t.Fatalf("Resolve CSIRT ticket failed: %v", err)
	}
	if len(recNotifier.ticketEvents) != 3 || recNotifier.ticketEvents[2].Kind != notifier.TicketEventResolved {
		t.Fatalf("expected TicketEventResolved, got %+v", recNotifier.ticketEvents)
	}

	// 5. Resolve tiket medium non-CSIRT -> tidak mengirim notifikasi.
	if _, err := svc.UpdateStatus(ctx, admin, lowTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
	}); err != nil {
		t.Fatalf("lowTicket in_progress failed: %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, admin, lowTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved,
		Note:   "PIC dilengkapi",
	}); err != nil {
		t.Fatalf("lowTicket resolved failed: %v", err)
	}
	if len(recNotifier.ticketEvents) != 3 {
		t.Fatalf("expected no notification on resolving medium non-CSIRT ticket, got %d", len(recNotifier.ticketEvents))
	}
}

func TestTicketService_RBACExecutionMatrix(t *testing.T) {
	svc, _ := setupTicketTestEnv()
	ctx := context.Background()

	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	csirt := auth.Identity{UserID: 2, Username: "csirt", Role: auth.RoleTimCSIRT}
	opdDisdik := "Dinas Pendidikan"
	operatorDisdik := auth.Identity{UserID: 3, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &opdDisdik}
	opdLain := "Dinas Kesehatan"
	operatorLain := auth.Identity{UserID: 4, Username: "op_dinkes", Role: auth.RoleOperatorOPD, OPDName: &opdLain}

	// 1. Operator OPD dilarang membuat tiket untuk OPD lain, eskalasi CSIRT, atau assign.
	if _, err := svc.Create(ctx, operatorLain, CreateTicketPayload{
		ServiceID: 10, Title: "OPD lain", Category: TicketCategoryDowntime,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator OPD lain seharusnya 403, didapat %v", err)
	}
	if _, err := svc.Create(ctx, operatorDisdik, CreateTicketPayload{
		ServiceID: 10, Title: "Eskalasi oleh operator", Category: TicketCategoryDowntime, EscalateCSIRT: true,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator eskalasi CSIRT seharusnya 403, didapat %v", err)
	}
	assigneeID := int64(2)
	if _, err := svc.Create(ctx, operatorDisdik, CreateTicketPayload{
		ServiceID: 10, Title: "Assign oleh operator", Category: TicketCategoryDowntime, AssigneeID: &assigneeID,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator assign seharusnya 403, didapat %v", err)
	}

	// 2. Tim CSIRT dilarang membuat tiket data_hygiene / rationalization tanpa eskalasi CSIRT,
	// tetapi boleh membuat tiket keamanan (content_anomaly/ssl/downtime).
	for _, cat := range []string{TicketCategoryDataHygiene, TicketCategoryRationalization} {
		if _, err := svc.Create(ctx, csirt, CreateTicketPayload{
			ServiceID: 10, Title: "Non-keamanan CSIRT", Category: cat,
		}); !errors.Is(err, ErrForbidden) {
			t.Fatalf("CSIRT create %s tanpa eskalasi seharusnya 403, didapat %v", cat, err)
		}
	}

	// 3. Admin membuat tiket data_hygiene non-CSIRT untuk service 10 (Dinas Pendidikan).
	hygieneTicket, err := svc.Create(ctx, admin, CreateTicketPayload{
		ServiceID: 10, Title: "Perbaiki PIC", Category: TicketCategoryDataHygiene, Priority: TicketPriorityMedium,
	})
	if err != nil {
		t.Fatalf("admin create hygiene ticket gagal: %v", err)
	}

	// Tim CSIRT hanya baca pada tiket non-CSIRT: dilarang ubah status maupun komentar.
	if _, err := svc.UpdateStatus(ctx, csirt, hygieneTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("CSIRT update tiket non-CSIRT seharusnya 403, didapat %v", err)
	}
	if _, err := svc.AddComment(ctx, csirt, hygieneTicket.ID, TicketCommentPayload{Note: "Komentar CSIRT"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("CSIRT komentar tiket non-CSIRT seharusnya 403, didapat %v", err)
	}

	// Operator OPD lain dilarang melihat tiket Dinas Pendidikan.
	if _, err := svc.GetByID(ctx, operatorLain, hygieneTicket.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator OPD lain GetByID seharusnya 403, didapat %v", err)
	}

	// Operator Dinas Pendidikan boleh open -> in_progress -> resolved + komentar,
	// tetapi dilarang ubah prioritas, assign, eskalasi, atau closed.
	if _, err := svc.UpdateStatus(ctx, operatorDisdik, hygieneTicket.ID, UpdateTicketStatusPayload{
		Priority: TicketPriorityHigh,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator ubah prioritas seharusnya 403, didapat %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, operatorDisdik, hygieneTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusInProgress,
	}); err != nil {
		t.Fatalf("operator open->in_progress gagal: %v", err)
	}
	if _, err := svc.AddComment(ctx, operatorDisdik, hygieneTicket.ID, TicketCommentPayload{Note: "Sedang dilengkapi"}); err != nil {
		t.Fatalf("operator komentar OPD sendiri gagal: %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, operatorDisdik, hygieneTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusResolved, Note: "Kontak PIC sudah diperbarui",
	}); err != nil {
		t.Fatalf("operator in_progress->resolved gagal: %v", err)
	}
	if _, err := svc.UpdateStatus(ctx, operatorDisdik, hygieneTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusClosed,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator closed seharusnya 403, didapat %v", err)
	}

	// Admin menutup tiket (resolved -> closed).
	if _, err := svc.UpdateStatus(ctx, admin, hygieneTicket.ID, UpdateTicketStatusPayload{
		Status: TicketStatusClosed, Note: "Diverifikasi selesai",
	}); err != nil {
		t.Fatalf("admin resolved->closed gagal: %v", err)
	}
}
