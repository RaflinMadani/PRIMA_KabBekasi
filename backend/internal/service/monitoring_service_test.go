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
		ID:            int64(len(f.recorded)),
		ServiceID:     in.ServiceID,
		CheckedAt:     time.Now().UTC(),
		Status:        in.Status,
		LatencyMs:     in.LatencyMs,
		AnomalyFlags:  in.AnomalyFlags,
		TriggerSource: in.TriggerSource,
		TriggeredBy:   in.TriggeredBy,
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
