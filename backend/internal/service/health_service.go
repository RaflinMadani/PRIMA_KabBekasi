// Package service berisi logika bisnis. Service bergantung pada interface, bukan implementasi konkret.
package service

import (
	"context"
	"errors"
	"fmt"
	"time"
)

// ErrDatabaseUnavailable dikembalikan bila PostgreSQL tidak dapat dihubungi.
var ErrDatabaseUnavailable = errors.New("database tidak dapat dihubungi")

// CoreTables adalah 7 tabel inti yang wajib tersedia setelah seluruh migrasi skema dijalankan.
var CoreTables = []string{"users", "services", "health_checks", "similarity_pairs", "tickets", "ticket_logs", "audit_logs"}

const healthCheckTimeout = 3 * time.Second

// HealthStore adalah kontrak akses data yang dibutuhkan HealthService.
type HealthStore interface {
	Ping(ctx context.Context) error
	ServerVersion(ctx context.Context) (string, error)
	MissingTables(ctx context.Context, tables []string) ([]string, error)
}

// DatabaseHealth adalah hasil cek database.
type DatabaseHealth struct {
	Status        string   `json:"status"` // "up"
	LatencyMs     float64  `json:"latency_ms"`
	ServerVersion string   `json:"server_version"`
	SchemaReady   bool     `json:"schema_ready"`
	MissingTables []string `json:"missing_tables"`
}

// SchedulerHealthProvider menyediakan status kesehatan scheduler monitoring untuk HealthService.
type SchedulerHealthProvider interface {
	SchedulerHealth() SchedulerHealthStatus
}

// HealthReport adalah hasil cek kesehatan sistem secara keseluruhan.
type HealthReport struct {
	Status     string                 `json:"status"` // "ok" | "degraded"
	Version    string                 `json:"version"`
	ServerTime time.Time              `json:"server_time"`
	Database   DatabaseHealth         `json:"database"`
	Scheduler  *SchedulerHealthStatus `json:"scheduler,omitempty"`
}

// HealthService mengecek kesehatan backend beserta dependensinya.
type HealthService struct {
	store     HealthStore
	version   string
	scheduler SchedulerHealthProvider
}

// NewHealthService membuat HealthService.
func NewHealthService(store HealthStore, version string) *HealthService {
	return &HealthService{store: store, version: version}
}

// SetSchedulerProvider menyuntikkan provider status scheduler monitoring.
func (s *HealthService) SetSchedulerProvider(p SchedulerHealthProvider) {
	s.scheduler = p
}

// Check menjalankan db.Ping() sungguhan, mengukur latensinya, lalu memeriksa kesiapan skema.
// Mengembalikan ErrDatabaseUnavailable (terbungkus) bila ping gagal.
func (s *HealthService) Check(ctx context.Context) (HealthReport, error) {
	ctx, cancel := context.WithTimeout(ctx, healthCheckTimeout)
	defer cancel()

	start := time.Now()
	if err := s.store.Ping(ctx); err != nil {
		return HealthReport{}, fmt.Errorf("%w: %v", ErrDatabaseUnavailable, err)
	}
	latency := time.Since(start)

	version, err := s.store.ServerVersion(ctx)
	if err != nil {
		return HealthReport{}, fmt.Errorf("membaca versi server: %w", err)
	}

	missing, err := s.store.MissingTables(ctx, CoreTables)
	if err != nil {
		return HealthReport{}, fmt.Errorf("memeriksa tabel inti: %w", err)
	}

	report := HealthReport{
		Status:     "ok",
		Version:    s.version,
		ServerTime: time.Now().UTC(),
		Database: DatabaseHealth{
			Status:        "up",
			LatencyMs:     float64(latency.Microseconds()) / 1000,
			ServerVersion: version,
			SchemaReady:   len(missing) == 0,
			MissingTables: missing,
		},
	}
	if !report.Database.SchemaReady {
		report.Status = "degraded"
	}
	if s.scheduler != nil {
		sched := s.scheduler.SchedulerHealth()
		report.Scheduler = &sched
		if sched.Stale {
			report.Status = "degraded"
		}
	}
	return report, nil
}
