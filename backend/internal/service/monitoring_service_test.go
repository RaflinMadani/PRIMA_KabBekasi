package service

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/monitor"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/notifier"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

type fakeHealthCheckStore struct {
	mu       sync.Mutex
	targets  []repository.ServiceRecord
	recorded []repository.HealthCheckInput
}

func (f *fakeHealthCheckStore) RecordCheck(_ context.Context, in repository.HealthCheckInput) (repository.HealthCheckRecord, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.recorded = append(f.recorded, in)
	return repository.HealthCheckRecord{
		ID:               int64(len(f.recorded)),
		ServiceID:        in.ServiceID,
		CheckedAt:        time.Now().UTC(),
		Status:           in.Status,
		HTTPStatusCode:   in.HTTPStatusCode,
		LatencyMs:        in.LatencyMs,
		SSLExpiresAt:     in.SSLExpiresAt,
		SSLDaysRemaining: in.SSLDaysRemaining,
		AnomalyFlags:     in.AnomalyFlags,
		ErrorMessage:     in.ErrorMessage,
		TriggerSource:    in.TriggerSource,
		TriggeredBy:      in.TriggeredBy,
	}, nil
}

func (f *fakeHealthCheckStore) ListByService(_ context.Context, _ int64, _, _ int) ([]repository.HealthCheckRecord, int, error) {
	return nil, 0, nil
}

func (f *fakeHealthCheckStore) ListMonitorableServices(_ context.Context) ([]repository.ServiceRecord, error) {
	return f.targets, nil
}

func (f *fakeHealthCheckStore) GetDashboardSummary(_ context.Context, _ string) (repository.DashboardSummary, error) {
	return repository.DashboardSummary{}, nil
}

type fakeServiceLookup struct {
	items map[int64]repository.ServiceRecord
}

func (f *fakeServiceLookup) GetByID(_ context.Context, id int64) (repository.ServiceRecord, error) {
	if item, ok := f.items[id]; ok {
		return item, nil
	}
	return repository.ServiceRecord{}, repository.ErrServiceNotFound
}

type slowStubChecker struct {
	delay         time.Duration
	active        atomic.Int32
	maxConcurrent atomic.Int32
}

func (c *slowStubChecker) Check(_ context.Context, _ string) monitor.CheckResult {
	cur := c.active.Add(1)
	for {
		prev := c.maxConcurrent.Load()
		if cur <= prev || c.maxConcurrent.CompareAndSwap(prev, cur) {
			break
		}
	}
	time.Sleep(c.delay)
	c.active.Add(-1)

	code := 200
	lat := 120
	return monitor.CheckResult{
		Status:         monitor.StatusUp,
		HTTPStatusCode: &code,
		LatencyMs:      &lat,
		AnomalyFlags:   []string{},
	}
}

func TestMonitoringServiceWorkerPoolConcurrencyAndAntiOverlap(t *testing.T) {
	url1 := "https://simpad.bekasikab.go.id"
	targets := make([]repository.ServiceRecord, 12)
	for i := range targets {
		targets[i] = repository.ServiceRecord{ID: int64(i + 1), Name: "Layanan", URL: &url1, OPDName: "Diskominfosantik"}
	}

	store := &fakeHealthCheckStore{targets: targets}
	lookup := &fakeServiceLookup{}
	checker := &slowStubChecker{delay: 30 * time.Millisecond}

	const maxWorkers = 3
	svc := NewMonitoringService(store, lookup, checker, maxWorkers, nil)
	actor := &auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	status, err := svc.StartRunAll(context.Background(), actor, "manual")
	if err != nil {
		t.Fatalf("expected StartRunAll to succeed, got %v", err)
	}
	if !status.Running || status.Total != 12 {
		t.Fatalf("expected running=true total=12, got %+v", status)
	}

	// Panggilan kedua saat batch masih berjalan wajib ditolak (anti-overlap).
	if _, err := svc.StartRunAll(context.Background(), actor, "manual"); !errors.Is(err, ErrBatchAlreadyRunning) {
		t.Fatalf("expected ErrBatchAlreadyRunning on overlapping call, got %v", err)
	}

	svc.WaitActiveBatch()

	finalStatus := svc.GetRunStatus()
	if finalStatus.Running {
		t.Fatalf("expected running=false after completion")
	}
	if finalStatus.Completed != 12 || finalStatus.Counts.Up != 12 {
		t.Fatalf("expected 12 completed & 12 up, got %+v", finalStatus)
	}
	if gotMax := checker.maxConcurrent.Load(); gotMax > maxWorkers {
		t.Fatalf("worker pool exceeded max concurrency %d: peaked at %d", maxWorkers, gotMax)
	}
}

func TestMonitoringServiceCheckOneEnforcesOperatorOPDScope(t *testing.T) {
	urlStr := "https://disdik.bekasikab.go.id"
	lookup := &fakeServiceLookup{
		items: map[int64]repository.ServiceRecord{
			10: {ID: 10, Name: "PPDB", OPDName: "Dinas Pendidikan", URL: &urlStr},
			11: {ID: 11, Name: "SIMRS", OPDName: "Dinas Kesehatan", URL: &urlStr},
		},
	}
	store := &fakeHealthCheckStore{}
	checker := &slowStubChecker{delay: 0}
	svc := NewMonitoringService(store, lookup, checker, 4, nil)

	opd := "Dinas Pendidikan"
	operator := auth.Identity{UserID: 5, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &opd}

	// OPD milik sendiri diizinkan
	if _, err := svc.CheckOne(context.Background(), operator, 10); err != nil {
		t.Fatalf("expected own OPD check to succeed, got %v", err)
	}
	// OPD lain wajib ditolak
	if _, err := svc.CheckOne(context.Background(), operator, 11); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for other OPD, got %v", err)
	}
}

type recordingNotifier struct {
	mu           sync.Mutex
	healthEvents []notifier.HealthAlertEvent
	ticketEvents []notifier.TicketAlertEvent
}

func (r *recordingNotifier) NotifyHealthEvent(event notifier.HealthAlertEvent) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.healthEvents = append(r.healthEvents, event)
}

func (r *recordingNotifier) NotifyTicketEvent(event notifier.TicketAlertEvent) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.ticketEvents = append(r.ticketEvents, event)
}

func (r *recordingNotifier) SendTest(_ context.Context, _ string) error { return nil }
func (r *recordingNotifier) Status() notifier.TelegramStatus            { return notifier.TelegramStatus{} }
func (r *recordingNotifier) Wait()                                      {}

type mapStubChecker struct {
	results map[string]monitor.CheckResult
}

func (c *mapStubChecker) Check(_ context.Context, rawURL string) monitor.CheckResult {
	return c.results[rawURL]
}

func TestMonitoringService_NotifierTriggersDownAnomalyRecoveryAndSSL(t *testing.T) {
	downPrev := monitor.StatusDown
	upPrev := monitor.StatusUp
	urlDown := "https://down.bekasikab.go.id"
	urlAnomaly := "https://anom.bekasikab.go.id"
	urlRecover := "https://recover.bekasikab.go.id"
	urlSteady := "https://steady.bekasikab.go.id"
	code500 := 500
	code200 := 200
	sslDays := 7

	lookup := &fakeServiceLookup{
		items: map[int64]repository.ServiceRecord{
			1: {ID: 1, Name: "Layanan Down", OPDName: "Bapenda", URL: &urlDown, LastHealthStatus: &upPrev},
			2: {ID: 2, Name: "Layanan Anomali", OPDName: "Dispar", URL: &urlAnomaly, LastHealthStatus: &upPrev},
			3: {ID: 3, Name: "Layanan Pulih", OPDName: "Diskominfo", URL: &urlRecover, LastHealthStatus: &downPrev},
			4: {ID: 4, Name: "Layanan Stabil", OPDName: "Diskominfo", URL: &urlSteady, LastHealthStatus: &upPrev},
		},
	}
	checker := &mapStubChecker{
		results: map[string]monitor.CheckResult{
			urlDown:    {Status: monitor.StatusDown, HTTPStatusCode: &code500},
			urlAnomaly: {Status: monitor.StatusAnomaly, HTTPStatusCode: &code200, AnomalyFlags: []string{"indikasi_judol"}},
			urlRecover: {Status: monitor.StatusUp, HTTPStatusCode: &code200, SSLDaysRemaining: &sslDays},
			urlSteady:  {Status: monitor.StatusUp, HTTPStatusCode: &code200},
		},
	}
	store := &fakeHealthCheckStore{
		targets: []repository.ServiceRecord{lookup.items[1]},
	}
	recNotifier := &recordingNotifier{}
	svc := NewMonitoringService(store, lookup, checker, 2, nil)
	svc.SetNotifier(recNotifier, 14)

	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	for _, id := range []int64{1, 2, 3, 4} {
		if _, err := svc.CheckOne(context.Background(), admin, id); err != nil {
			t.Fatalf("CheckOne(%d) failed: %v", id, err)
		}
	}

	// Harus memicu: down (1), anomaly (2), recovery (3), ssl_warning (3). Layanan 4 (up->up) tidak memicu.
	if len(recNotifier.healthEvents) != 4 {
		t.Fatalf("expected 4 health alert events, got %d: %+v", len(recNotifier.healthEvents), recNotifier.healthEvents)
	}
	wantKinds := []notifier.HealthEventKind{
		notifier.HealthEventDown,
		notifier.HealthEventAnomaly,
		notifier.HealthEventRecovery,
		notifier.HealthEventSSLWarning,
	}
	for i, want := range wantKinds {
		if recNotifier.healthEvents[i].Kind != want {
			t.Fatalf("event[%d] expected kind %q, got %q", i, want, recNotifier.healthEvents[i].Kind)
		}
	}

	// Uji batch run-all juga memicu notifikasi untuk layanan down.
	if _, err := svc.StartRunAll(context.Background(), &admin, "manual"); err != nil {
		t.Fatalf("StartRunAll failed: %v", err)
	}
	svc.WaitActiveBatch()
	if len(recNotifier.healthEvents) != 5 || recNotifier.healthEvents[4].Kind != notifier.HealthEventDown {
		t.Fatalf("expected batch run-all to emit 5th down event, got %+v", recNotifier.healthEvents)
	}
}

type fakeRetentionHealthStore struct {
	fakeHealthCheckStore
	batches []int64
	calls   int
}

func (f *fakeRetentionHealthStore) DeleteOlderThanBatch(_ context.Context, _ time.Time, _ int) (int64, error) {
	if f.calls >= len(f.batches) {
		return 0, nil
	}
	n := f.batches[f.calls]
	f.calls++
	return n, nil
}

type basicOnlyServiceLookup struct {
	basicCalls int
	fullCalls  int
}

func (b *basicOnlyServiceLookup) GetByID(_ context.Context, id int64) (repository.ServiceRecord, error) {
	b.fullCalls++
	return repository.ServiceRecord{ID: id, OPDName: "Diskominfosantik"}, nil
}

func (b *basicOnlyServiceLookup) GetBasicByID(_ context.Context, id int64) (repository.ServiceBasicRecord, error) {
	b.basicCalls++
	return repository.ServiceBasicRecord{ID: id, OPDName: "Diskominfosantik"}, nil
}

func TestMonitoringService_PruneOldChecksAndLightweightLookup(t *testing.T) {
	store := &fakeRetentionHealthStore{
		batches: []int64{5000, 5000, 1234},
	}
	lookup := &basicOnlyServiceLookup{}
	svc := NewMonitoringService(store, lookup, &mapStubChecker{}, 2, nil)

	deleted, err := svc.PruneOldChecks(context.Background(), 90)
	if err != nil {
		t.Fatalf("PruneOldChecks error: %v", err)
	}
	if deleted != 11234 || store.calls != 3 {
		t.Fatalf("PruneOldChecks deleted=%d calls=%d, want 11234 and 3", deleted, store.calls)
	}

	// retentionDays=0 menonaktifkan pruning.
	zeroDeleted, err := svc.PruneOldChecks(context.Background(), 0)
	if err != nil || zeroDeleted != 0 {
		t.Fatalf("retentionDays=0 seharusnya tidak menghapus apa pun: deleted=%d err=%v", zeroDeleted, err)
	}

	// ListHistory harus memakai GetBasicByID, bukan GetByID penuh.
	if _, err := svc.ListHistory(context.Background(), 10, 1, 10); err != nil {
		t.Fatalf("ListHistory error: %v", err)
	}
	if lookup.basicCalls != 1 || lookup.fullCalls != 0 {
		t.Fatalf("ListHistory seharusnya memakai GetBasicByID (basic=%d, full=%d)", lookup.basicCalls, lookup.fullCalls)
	}
}
