package service

import (
	"context"
	"errors"
	"testing"
	"time"
)

type fakeStore struct {
	pingErr error
	missing []string
}

func (f fakeStore) Ping(context.Context) error                    { return f.pingErr }
func (f fakeStore) ServerVersion(context.Context) (string, error) { return "16.4", nil }
func (f fakeStore) MissingTables(context.Context, []string) ([]string, error) {
	return f.missing, nil
}

func TestHealthService_Check(t *testing.T) {
	tests := []struct {
		name        string
		store       fakeStore
		wantErr     error
		wantStatus  string
		schemaReady bool
	}{
		{name: "database up dan skema lengkap", store: fakeStore{missing: []string{}}, wantStatus: "ok", schemaReady: true},
		{name: "database up tapi migrasi belum jalan", store: fakeStore{missing: []string{"users"}}, wantStatus: "degraded"},
		{name: "database down", store: fakeStore{pingErr: errors.New("connection refused")}, wantErr: ErrDatabaseUnavailable},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			report, err := NewHealthService(tt.store, "test").Check(context.Background())
			if tt.wantErr != nil {
				if !errors.Is(err, tt.wantErr) {
					t.Fatalf("error = %v, ingin %v", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("error tak terduga: %v", err)
			}
			if report.Status != tt.wantStatus {
				t.Errorf("status = %q, ingin %q", report.Status, tt.wantStatus)
			}
			if report.Database.SchemaReady != tt.schemaReady {
				t.Errorf("schema_ready = %v, ingin %v", report.Database.SchemaReady, tt.schemaReady)
			}
		})
	}
}

type fakeSchedulerProvider struct {
	status SchedulerHealthStatus
}

func (f fakeSchedulerProvider) SchedulerHealth() SchedulerHealthStatus {
	return f.status
}

func TestHealthService_SchedulerStaleSetsDegraded(t *testing.T) {
	svc := NewHealthService(fakeStore{missing: []string{}}, "test")
	svc.SetSchedulerProvider(fakeSchedulerProvider{
		status: SchedulerHealthStatus{Enabled: true, IntervalMinutes: 30, Stale: false},
	})

	okReport, err := svc.Check(context.Background())
	if err != nil {
		t.Fatalf("error tak terduga: %v", err)
	}
	if okReport.Status != "ok" {
		t.Fatalf("expected status ok when scheduler healthy, got %q", okReport.Status)
	}
	if okReport.Scheduler == nil || !okReport.Scheduler.Enabled || okReport.Scheduler.Stale {
		t.Fatalf("unexpected scheduler status: %+v", okReport.Scheduler)
	}

	svc.SetSchedulerProvider(fakeSchedulerProvider{
		status: SchedulerHealthStatus{Enabled: true, IntervalMinutes: 30, Stale: true},
	})
	degradedReport, err := svc.Check(context.Background())
	if err != nil {
		t.Fatalf("error tak terduga: %v", err)
	}
	if degradedReport.Status != "degraded" {
		t.Fatalf("expected status degraded when scheduler stale, got %q", degradedReport.Status)
	}
	if degradedReport.Scheduler == nil || !degradedReport.Scheduler.Stale {
		t.Fatalf("expected scheduler.stale=true, got %+v", degradedReport.Scheduler)
	}
}

func TestMonitoringService_SchedulerStale(t *testing.T) {
	baseTime := time.Date(2026, 12, 31, 10, 0, 0, 0, time.UTC)
	now := baseTime

	svc := NewMonitoringService(&fakeHealthCheckStore{}, &fakeServiceLookup{}, nil, 2, nil)
	svc.nowFn = func() time.Time { return now }
	svc.schedulerEnabled = true
	svc.schedulerInterval = 30 * time.Minute
	started := baseTime
	svc.schedulerStartedAt = &started

	// Baru mulai: belum stale
	if st := svc.SchedulerHealth(); st.Stale {
		t.Fatalf("expected not stale right after start, got %+v", st)
	}

	// Lewat 2x interval (61 menit) tanpa selesai: stale = true
	now = baseTime.Add(61 * time.Minute)
	if st := svc.SchedulerHealth(); !st.Stale {
		t.Fatalf("expected stale after >2x interval without completion, got %+v", st)
	}

	// Jalankan batch scheduler (0 targets -> langsung selesai)
	if _, err := svc.StartRunAll(context.Background(), nil, "scheduler"); err != nil {
		t.Fatalf("StartRunAll failed: %v", err)
	}
	if st := svc.SchedulerHealth(); st.Stale || st.LastBatchFinishedAt == nil {
		t.Fatalf("expected healthy scheduler with last_batch_finished_at after run, got %+v", st)
	}
}
