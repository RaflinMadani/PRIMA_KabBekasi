package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/monitor"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/notifier"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

// ErrBatchAlreadyRunning dikembalikan ketika run-all dipicu sementara proses sebelumnya belum selesai.
var ErrBatchAlreadyRunning = errors.New("pengecekan massal sedang berjalan, tunggu hingga selesai")

// HealthCheckStore adalah kontrak repository yang dibutuhkan MonitoringService.
type HealthCheckStore interface {
	RecordCheck(ctx context.Context, in repository.HealthCheckInput) (repository.HealthCheckRecord, error)
	ListByService(ctx context.Context, serviceID int64, page, perPage int) ([]repository.HealthCheckRecord, int, error)
	ListMonitorableServices(ctx context.Context) ([]repository.ServiceRecord, error)
	GetDashboardSummary(ctx context.Context, scopedOPD string) (repository.DashboardSummary, error)
}

// HealthCheckRetentionStore adalah interface opsional untuk pembersihan retensi health_checks per batch.
type HealthCheckRetentionStore interface {
	DeleteOlderThanBatch(ctx context.Context, cutoff time.Time, batchSize int) (int64, error)
}

// ServiceBasicLookup adalah interface opsional ringan untuk validasi eksistensi layanan.
type ServiceBasicLookup interface {
	GetBasicByID(ctx context.Context, id int64) (repository.ServiceBasicRecord, error)
}

const (
	// DefaultHealthCheckRetentionDays adalah durasi retensi default riwayat health_checks (90 hari).
	DefaultHealthCheckRetentionDays = 90
	defaultPruneBatchSize           = 5000
)

// ServiceLookup adalah kontrak minimal untuk mencari satu layanan berdasarkan ID.
type ServiceLookup interface {
	GetByID(ctx context.Context, id int64) (repository.ServiceRecord, error)
}

// URLChecker adalah kontrak checker HTTP/TLS anti-SSRF.
type URLChecker interface {
	Check(ctx context.Context, rawURL string) monitor.CheckResult
}

// HealthCheckListResult menyimpan riwayat pengecekan terpaginasi.
type HealthCheckListResult struct {
	Items []repository.HealthCheckRecord
	Meta  PaginationMeta
}

// BatchRunStatus merepresentasikan status progres pengecekan massal (run-all).
type BatchRunStatus struct {
	Running       bool                    `json:"running"`
	TriggerSource string                  `json:"trigger_source,omitempty"`
	Total         int                     `json:"total"`
	Completed     int                     `json:"completed"`
	StartedAt     *time.Time              `json:"started_at"`
	FinishedAt    *time.Time              `json:"finished_at"`
	Counts        repository.StatusCounts `json:"counts"`
}

// SchedulerHealthStatus menyimpan status kesehatan scheduler monitoring untuk observability & /health/details.
type SchedulerHealthStatus struct {
	Enabled             bool       `json:"enabled"`
	IntervalMinutes     int        `json:"interval_minutes,omitempty"`
	LastBatchStartedAt  *time.Time `json:"last_batch_started_at,omitempty"`
	LastBatchFinishedAt *time.Time `json:"last_batch_finished_at,omitempty"`
	LastBatchError      string     `json:"last_batch_error,omitempty"`
	Stale               bool       `json:"stale"`
}

// DashboardSummaryResponse menggabungkan KPI nyata database dengan status run-all terkini.
type DashboardSummaryResponse struct {
	repository.DashboardSummary
	BatchStatus BatchRunStatus `json:"batch_status"`
}

// MonitoringService mengoordinasikan health check tunggal, worker pool massal, dan scheduler.
type MonitoringService struct {
	checks           HealthCheckStore
	services         ServiceLookup
	checker          URLChecker
	workerCount      int
	logger           *slog.Logger
	notifier         notifier.Notifier
	sslWarnDays      int
	cacheInvalidator CacheInvalidator
	nowFn            func() time.Time

	mu                  sync.Mutex
	runState            BatchRunStatus
	schedulerEnabled    bool
	schedulerInterval   time.Duration
	schedulerStartedAt  *time.Time
	lastSchedStartedAt  *time.Time
	lastSchedFinishedAt *time.Time
	lastSchedError      string
	wg                  sync.WaitGroup
}

// NewMonitoringService membuat MonitoringService dengan batas worker yang sopan.
func NewMonitoringService(
	checks HealthCheckStore,
	services ServiceLookup,
	checker URLChecker,
	workerCount int,
	logger *slog.Logger,
) *MonitoringService {
	if workerCount <= 0 {
		workerCount = 8
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &MonitoringService{
		checks:          checks,
		services:        services,
		checker:         checker,
		workerCount:     workerCount,
		logger:          logger,
		notifier:    notifier.NewNoopNotifier(false, "", 30, 14),
		sslWarnDays: 14,
		nowFn:       func() time.Time { return time.Now().UTC() },
	}
}

// SchedulerHealth mengembalikan snapshot status kesehatan scheduler monitoring.
// Scheduler dianggap macet (stale) bila aktif tetapi melewati 2x interval tanpa menyelesaikan batch.
func (s *MonitoringService) SchedulerHealth() SchedulerHealthStatus {
	s.mu.Lock()
	defer s.mu.Unlock()

	status := SchedulerHealthStatus{
		Enabled:             s.schedulerEnabled,
		LastBatchStartedAt:  s.lastSchedStartedAt,
		LastBatchFinishedAt: s.lastSchedFinishedAt,
		LastBatchError:      s.lastSchedError,
	}
	if s.schedulerInterval > 0 {
		status.IntervalMinutes = int(s.schedulerInterval / time.Minute)
	}
	if !s.schedulerEnabled || s.schedulerInterval <= 0 {
		return status
	}

	now := s.nowFn()
	threshold := 2 * s.schedulerInterval

	if s.runState.Running && s.runState.TriggerSource == "scheduler" && s.lastSchedStartedAt != nil {
		status.Stale = now.Sub(*s.lastSchedStartedAt) > threshold
		return status
	}
	if s.lastSchedFinishedAt != nil {
		status.Stale = now.Sub(*s.lastSchedFinishedAt) > threshold
		return status
	}
	if s.schedulerStartedAt != nil {
		status.Stale = now.Sub(*s.schedulerStartedAt) > threshold
	}
	return status
}

// SetNotifier menyuntikkan Notifier opsional dan ambang peringatan SSL (fallback ke NoopNotifier jika nil).
func (s *MonitoringService) SetNotifier(n notifier.Notifier, sslWarnDays int) {
	if n == nil {
		n = notifier.NewNoopNotifier(false, "", 30, 14)
	}
	if sslWarnDays <= 0 {
		sslWarnDays = 14
	}
	s.notifier = n
	s.sslWarnDays = sslWarnDays
}

// SetCacheInvalidator menyuntikkan invalidator cache turunan (mis. HygieneService) saat hasil health check diperbarui.
func (s *MonitoringService) SetCacheInvalidator(inv CacheInvalidator) {
	s.cacheInvalidator = inv
}

func (s *MonitoringService) invalidateCache() {
	if s.cacheInvalidator != nil {
		s.cacheInvalidator.InvalidateCache()
	}
}

// CheckOne menjalankan health check manual untuk satu layanan.
// admin_kominfo & tim_csirt boleh mengecek semua layanan; operator_opd hanya untuk OPD miliknya.
func (s *MonitoringService) CheckOne(ctx context.Context, actor auth.Identity, serviceID int64) (repository.HealthCheckRecord, error) {
	if serviceID <= 0 {
		return repository.HealthCheckRecord{}, fmt.Errorf("%w: id layanan tidak valid", ErrValidation)
	}

	svc, err := s.services.GetByID(ctx, serviceID)
	if err != nil {
		if errors.Is(err, repository.ErrServiceNotFound) {
			return repository.HealthCheckRecord{}, ErrNotFound
		}
		return repository.HealthCheckRecord{}, err
	}

	if actor.Role == auth.RoleOperatorOPD {
		if actor.OPDName == nil || !strings.EqualFold(strings.TrimSpace(*actor.OPDName), strings.TrimSpace(svc.OPDName)) {
			return repository.HealthCheckRecord{}, fmt.Errorf("%w: operator OPD hanya dapat mengecek layanan milik OPD-nya", ErrForbidden)
		}
	}

	rawURL := ""
	if svc.URL != nil {
		rawURL = *svc.URL
	}

	res := s.checker.Check(ctx, rawURL)
	rec, err := s.checks.RecordCheck(ctx, toHealthCheckInput(svc.ID, res, "manual", &actor.UserID))
	if err != nil {
		return repository.HealthCheckRecord{}, err
	}
	s.invalidateCache()
	s.notifyCheckResult(svc, rec)
	return rec, nil
}

// StartRunAll memicu pengecekan seluruh layanan aktif yang dipantau secara paralel menggunakan worker pool.
// Menolak secara atomik bila proses run-all sebelumnya masih berjalan.
func (s *MonitoringService) StartRunAll(appCtx context.Context, actor *auth.Identity, triggerSource string) (BatchRunStatus, error) {
	if triggerSource != "scheduler" {
		triggerSource = "manual"
	}

	s.mu.Lock()
	if s.runState.Running {
		s.mu.Unlock()
		return BatchRunStatus{}, ErrBatchAlreadyRunning
	}
	now := s.nowFn()
	s.runState = BatchRunStatus{
		Running:       true,
		TriggerSource: triggerSource,
		StartedAt:     &now,
	}
	if triggerSource == "scheduler" {
		startedCopy := now
		s.lastSchedStartedAt = &startedCopy
	}
	s.mu.Unlock()

	targets, err := s.checks.ListMonitorableServices(appCtx)
	if err != nil {
		s.mu.Lock()
		fin := s.nowFn()
		s.runState.Running = false
		s.runState.FinishedAt = &fin
		if triggerSource == "scheduler" {
			s.lastSchedError = err.Error()
		}
		s.mu.Unlock()
		return BatchRunStatus{}, err
	}

	if len(targets) == 0 {
		s.mu.Lock()
		fin := s.nowFn()
		s.runState.Running = false
		s.runState.Total = 0
		s.runState.Completed = 0
		s.runState.FinishedAt = &fin
		if triggerSource == "scheduler" {
			finCopy := fin
			s.lastSchedFinishedAt = &finCopy
			s.lastSchedError = ""
		}
		snapshot := s.runState
		s.mu.Unlock()
		return snapshot, nil
	}

	s.mu.Lock()
	s.runState.Total = len(targets)
	snapshot := s.runState
	s.mu.Unlock()

	var triggeredBy *int64
	if actor != nil {
		id := actor.UserID
		triggeredBy = &id
	}

	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		s.executePool(appCtx, targets, triggerSource, triggeredBy)
	}()

	return snapshot, nil
}

// WaitActiveBatch menunggu worker pool batch yang sedang berjalan sampai selesai (berguna untuk shutdown & unit test).
func (s *MonitoringService) WaitActiveBatch() {
	s.wg.Wait()
}

// GetRunStatus mengembalikan snapshot status run-all terkini secara thread-safe.
func (s *MonitoringService) GetRunStatus() BatchRunStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.runState
}

// ListHistory mengembalikan riwayat hasil pengecekan untuk satu layanan dengan pagination.
func (s *MonitoringService) ListHistory(ctx context.Context, serviceID int64, page, perPage int) (HealthCheckListResult, error) {
	if serviceID <= 0 {
		return HealthCheckListResult{}, fmt.Errorf("%w: id layanan tidak valid", ErrValidation)
	}
	if basicLookup, ok := s.services.(ServiceBasicLookup); ok {
		if _, err := basicLookup.GetBasicByID(ctx, serviceID); err != nil {
			if errors.Is(err, repository.ErrServiceNotFound) {
				return HealthCheckListResult{}, ErrNotFound
			}
			return HealthCheckListResult{}, err
		}
	} else if _, err := s.services.GetByID(ctx, serviceID); err != nil {
		if errors.Is(err, repository.ErrServiceNotFound) {
			return HealthCheckListResult{}, ErrNotFound
		}
		return HealthCheckListResult{}, err
	}

	if page < 1 {
		page = 1
	}
	if perPage < 1 {
		perPage = 20
	}
	if perPage > 100 {
		perPage = 100
	}

	items, total, err := s.checks.ListByService(ctx, serviceID, page, perPage)
	if err != nil {
		return HealthCheckListResult{}, err
	}

	totalPages := 0
	if total > 0 {
		totalPages = (total + perPage - 1) / perPage
	}

	return HealthCheckListResult{
		Items: items,
		Meta: PaginationMeta{
			Page:       page,
			PerPage:    perPage,
			Total:      total,
			TotalPages: totalPages,
		},
	}, nil
}

// GetDashboardSummary mengambil ringkasan KPI nyata dari PostgreSQL + status batch run-all terkini.
// Untuk operator_opd, ringkasan tiket dibatasi ke OPD miliknya agar konsisten dengan halaman Tiket.
func (s *MonitoringService) GetDashboardSummary(ctx context.Context, actor auth.Identity) (DashboardSummaryResponse, error) {
	scopedOPD, err := resolveScopedOPD(actor)
	if err != nil {
		return DashboardSummaryResponse{}, err
	}
	summary, err := s.checks.GetDashboardSummary(ctx, scopedOPD)
	if err != nil {
		return DashboardSummaryResponse{}, err
	}
	return DashboardSummaryResponse{
		DashboardSummary: summary,
		BatchStatus:      s.GetRunStatus(),
	}, nil
}

// PruneOldChecks menghapus baris health_checks yang lebih lama dari retentionDays secara bertahap per 5.000 baris.
func (s *MonitoringService) PruneOldChecks(ctx context.Context, retentionDays int) (int64, error) {
	if retentionDays <= 0 {
		return 0, nil
	}
	pruner, ok := s.checks.(HealthCheckRetentionStore)
	if !ok {
		return 0, nil
	}

	cutoff := time.Now().UTC().AddDate(0, 0, -retentionDays)
	var totalDeleted int64
	for {
		if err := ctx.Err(); err != nil {
			return totalDeleted, err
		}
		batchCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
		deleted, err := pruner.DeleteOlderThanBatch(batchCtx, cutoff, defaultPruneBatchSize)
		cancel()
		if err != nil {
			return totalDeleted, err
		}
		totalDeleted += deleted
		if deleted < int64(defaultPruneBatchSize) {
			break
		}
	}
	return totalDeleted, nil
}

// StartRetentionPruner menjalankan pembersihan berkala riwayat health_checks lama sesuai retensi hari.
func (s *MonitoringService) StartRetentionPruner(ctx context.Context, retentionDays int, interval time.Duration) {
	if retentionDays <= 0 {
		s.logger.Info("pruning retensi health_checks nonaktif (HEALTH_CHECK_RETENTION_DAYS=0)")
		return
	}
	if _, ok := s.checks.(HealthCheckRetentionStore); !ok {
		return
	}
	if interval <= 0 {
		interval = 24 * time.Hour
	}

	s.logger.Info("scheduler pruning retensi health_checks aktif",
		"retention_days", retentionDays,
		"interval", interval.String(),
		"batch_size", defaultPruneBatchSize,
	)

	s.wg.Add(1)
	go func() {
		defer s.wg.Done()

		runPrune := func() {
			deleted, err := s.PruneOldChecks(ctx, retentionDays)
			if err != nil {
				if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
					return
				}
				s.logger.Error("gagal membersihkan riwayat health_checks lama", "error", err)
				return
			}
			if deleted > 0 {
				s.logger.Info("pruning riwayat health_checks selesai", "deleted_rows", deleted, "retention_days", retentionDays)
			}
		}

		// Jalankan sekali 1 menit setelah startup (atau berhenti cepat bila ctx dibatalkan), lalu berkala sesuai interval.
		initialTimer := time.NewTimer(time.Minute)
		select {
		case <-ctx.Done():
			initialTimer.Stop()
			return
		case <-initialTimer.C:
			runPrune()
		}

		ticker := time.NewTicker(interval)
		defer ticker.Stop()

		for {
			select {
			case <-ctx.Done():
				s.logger.Info("scheduler pruning retensi health_checks dihentikan")
				return
			case <-ticker.C:
				runPrune()
			}
		}
	}()
}

// StartScheduler menjalankan pengecekan otomatis berkala sesuai interval sampai ctx dibatalkan.
func (s *MonitoringService) StartScheduler(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = 30 * time.Minute
	}
	startedAt := s.nowFn()
	s.mu.Lock()
	s.schedulerEnabled = true
	s.schedulerInterval = interval
	s.schedulerStartedAt = &startedAt
	s.mu.Unlock()

	s.logger.Info("scheduler monitoring otomatis aktif", "interval", interval.String(), "workers", s.workerCount)

	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()

		for {
			select {
			case <-ctx.Done():
				s.logger.Info("scheduler monitoring otomatis dihentikan")
				return
			case <-ticker.C:
				status, err := s.StartRunAll(ctx, nil, "scheduler")
				if err != nil {
					if errors.Is(err, ErrBatchAlreadyRunning) {
						s.logger.Info("lewati jadwal monitoring: proses pengecekan sebelumnya masih berjalan")
						continue
					}
					s.mu.Lock()
					s.lastSchedError = err.Error()
					s.mu.Unlock()
					s.logger.Error("gagal memulai pengecekan terjadwal", "error", err)
					continue
				}
				s.logger.Info("pengecekan terjadwal dimulai", "total_layanan", status.Total)
			}
		}
	}()
}

func (s *MonitoringService) executePool(
	ctx context.Context,
	targets []repository.ServiceRecord,
	triggerSource string,
	triggeredBy *int64,
) {
	defer func() {
		s.invalidateCache()
		s.mu.Lock()
		fin := s.nowFn()
		s.runState.Running = false
		s.runState.FinishedAt = &fin
		completed := s.runState.Completed
		total := s.runState.Total
		if triggerSource == "scheduler" && ctx.Err() == nil {
			finCopy := fin
			s.lastSchedFinishedAt = &finCopy
			s.lastSchedError = ""
		}
		s.mu.Unlock()
		s.logger.Info("pengecekan massal selesai", "trigger", triggerSource, "completed", completed, "total", total)
	}()

	workers := s.workerCount
	if len(targets) < workers {
		workers = len(targets)
	}

	jobs := make(chan repository.ServiceRecord)
	var poolWG sync.WaitGroup

	for i := 0; i < workers; i++ {
		poolWG.Add(1)
		go func() {
			defer poolWG.Done()
			for svc := range jobs {
				if ctx.Err() != nil {
					return
				}

				rawURL := ""
				if svc.URL != nil {
					rawURL = *svc.URL
				}
				res := s.checker.Check(ctx, rawURL)

				// Simpan dengan timeout terpisah agar penutupan graceful tetap sempat menyimpan hasil cek terakhir.
				saveCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
				rec, err := s.checks.RecordCheck(saveCtx, toHealthCheckInput(svc.ID, res, triggerSource, triggeredBy))
				cancel()
				if err != nil {
					s.logger.Error("gagal menyimpan hasil health check", "service_id", svc.ID, "error", err)
				} else {
					s.invalidateCache()
					s.notifyCheckResult(svc, rec)
				}

				s.recordBatchProgress(res.Status)
			}
		}()
	}

enqueueLoop:
	for _, target := range targets {
		select {
		case <-ctx.Done():
			break enqueueLoop
		case jobs <- target:
		}
	}
	close(jobs)
	poolWG.Wait()
}

func (s *MonitoringService) recordBatchProgress(status string) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.runState.Completed++
	switch status {
	case monitor.StatusUp:
		s.runState.Counts.Up++
	case monitor.StatusDegraded:
		s.runState.Counts.Degraded++
	case monitor.StatusDown:
		s.runState.Counts.Down++
	case monitor.StatusAnomaly:
		s.runState.Counts.Anomaly++
	case monitor.StatusError:
		s.runState.Counts.Error++
	case monitor.StatusSkipped:
		s.runState.Counts.Skipped++
	}
}

func (s *MonitoringService) notifyCheckResult(svc repository.ServiceRecord, rec repository.HealthCheckRecord) {
	if s.notifier == nil {
		return
	}

	prevStatus := ""
	if svc.LastHealthStatus != nil {
		prevStatus = strings.TrimSpace(*svc.LastHealthStatus)
	}
	rawURL := ""
	if svc.URL != nil {
		rawURL = strings.TrimSpace(*svc.URL)
	}
	errMsg := ""
	if rec.ErrorMessage != nil {
		errMsg = strings.TrimSpace(*rec.ErrorMessage)
	}

	baseEvent := notifier.HealthAlertEvent{
		ServiceID:        svc.ID,
		ServiceName:      svc.Name,
		OPDName:          svc.OPDName,
		URL:              rawURL,
		PreviousStatus:   prevStatus,
		CurrentStatus:    rec.Status,
		HTTPStatusCode:   rec.HTTPStatusCode,
		LatencyMs:        rec.LatencyMs,
		ErrorMessage:     errMsg,
		AnomalyFlags:     rec.AnomalyFlags,
		SSLDaysRemaining: rec.SSLDaysRemaining,
		SSLExpiresAt:     rec.SSLExpiresAt,
		CheckedAt:        rec.CheckedAt,
		TriggerSource:    rec.TriggerSource,
	}

	switch rec.Status {
	case monitor.StatusDown:
		evt := baseEvent
		evt.Kind = notifier.HealthEventDown
		s.notifier.NotifyHealthEvent(evt)
	case monitor.StatusAnomaly:
		evt := baseEvent
		evt.Kind = notifier.HealthEventAnomaly
		s.notifier.NotifyHealthEvent(evt)
	case monitor.StatusUp:
		if prevStatus == monitor.StatusDown || prevStatus == monitor.StatusAnomaly {
			evt := baseEvent
			evt.Kind = notifier.HealthEventRecovery
			s.notifier.NotifyHealthEvent(evt)
		}
	}

	if rec.SSLDaysRemaining != nil && *rec.SSLDaysRemaining <= s.sslWarnDays {
		sslEvt := baseEvent
		sslEvt.Kind = notifier.HealthEventSSLWarning
		s.notifier.NotifyHealthEvent(sslEvt)
	}
}

func toHealthCheckInput(serviceID int64, res monitor.CheckResult, triggerSource string, triggeredBy *int64) repository.HealthCheckInput {
	flags := res.AnomalyFlags
	if flags == nil {
		flags = []string{}
	}
	return repository.HealthCheckInput{
		ServiceID:        serviceID,
		Status:           res.Status,
		HTTPStatusCode:   res.HTTPStatusCode,
		LatencyMs:        res.LatencyMs,
		FinalURL:         res.FinalURL,
		SSLIssuer:        res.SSLIssuer,
		SSLExpiresAt:     res.SSLExpiresAt,
		SSLDaysRemaining: res.SSLDaysRemaining,
		PageTitle:        res.PageTitle,
		AnomalyFlags:     flags,
		ErrorMessage:     res.ErrorMessage,
		TriggerSource:    triggerSource,
		TriggeredBy:      triggeredBy,
	}
}
