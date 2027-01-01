package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/errgroup"
)

// HealthCheckRecord merepresentasikan satu baris riwayat pengecekan di tabel health_checks.
type HealthCheckRecord struct {
	ID               int64      `json:"id"`
	ServiceID        int64      `json:"service_id"`
	CheckedAt        time.Time  `json:"checked_at"`
	Status           string     `json:"status"`
	HTTPStatusCode   *int       `json:"http_status_code"`
	LatencyMs        *int       `json:"latency_ms"`
	FinalURL         *string    `json:"final_url"`
	SSLIssuer        *string    `json:"ssl_issuer"`
	SSLExpiresAt     *time.Time `json:"ssl_expires_at"`
	SSLDaysRemaining *int       `json:"ssl_days_remaining"`
	PageTitle        *string    `json:"page_title"`
	AnomalyFlags     []string   `json:"anomaly_flags"`
	ErrorMessage     *string    `json:"error_message"`
	TriggerSource    string     `json:"trigger_source"`
	TriggeredBy      *int64     `json:"triggered_by"`
}

// HealthCheckInput adalah payload penyimpanan hasil pengecekan satu layanan.
type HealthCheckInput struct {
	ServiceID        int64
	Status           string
	HTTPStatusCode   *int
	LatencyMs        *int
	FinalURL         *string
	SSLIssuer        *string
	SSLExpiresAt     *time.Time
	SSLDaysRemaining *int
	PageTitle        *string
	AnomalyFlags     []string
	ErrorMessage     *string
	TriggerSource    string
	TriggeredBy      *int64
}

// StatusCounts merangkum jumlah layanan aktif berdasarkan status kesehatan terakhir.
type StatusCounts struct {
	Up        int `json:"up"`
	Degraded  int `json:"degraded"`
	Down      int `json:"down"`
	Anomaly   int `json:"anomaly"`
	Error     int `json:"error"`
	Skipped   int `json:"skipped"`
	Unchecked int `json:"unchecked"`
}

// PriorityIssueItem merepresentasikan layanan aktif bermasalah untuk daftar prioritas dashboard.
type PriorityIssueItem struct {
	ServiceID        int64      `json:"service_id"`
	ServiceName      string     `json:"service_name"`
	Acronym          *string    `json:"acronym"`
	OPDName          string     `json:"opd_name"`
	URL              *string    `json:"url"`
	LastHealthStatus *string    `json:"last_health_status"`
	HTTPStatusCode   *int       `json:"http_status_code"`
	LatencyMs        *int       `json:"latency_ms"`
	SSLIssuer        *string    `json:"ssl_issuer"`
	SSLExpiresAt     *time.Time `json:"ssl_expires_at"`
	SSLDaysRemaining *int       `json:"ssl_days_remaining"`
	AnomalyFlags     []string   `json:"anomaly_flags"`
	ErrorMessage     *string    `json:"error_message"`
	CheckedAt        *time.Time `json:"checked_at"`
	IssueTypes       []string   `json:"issue_types"`
}

// DashboardTicketSummary merangkum jumlah tiket aktif & eskalasi CSIRT untuk dashboard.
type DashboardTicketSummary struct {
	Open           int `json:"open"`
	InProgress     int `json:"in_progress"`
	ActiveTotal    int `json:"active_total"`
	Resolved       int `json:"resolved"`
	Closed         int `json:"closed"`
	EscalatedCSIRT int `json:"escalated_csirt"`
}

// DashboardSummary menyimpan ringkasan KPI monitoring nyata dari PostgreSQL.
type DashboardSummary struct {
	TotalActiveServices int                    `json:"total_active_services"`
	MonitorableServices int                    `json:"monitorable_services"`
	StatusCounts        StatusCounts           `json:"status_counts"`
	SSLCriticalCount    int                    `json:"ssl_critical_count"`
	SSLExpiredCount     int                    `json:"ssl_expired_count"`
	AnomalyCount        int                    `json:"anomaly_count"`
	LastRunAt           *time.Time             `json:"last_run_at"`
	PriorityIssues      []PriorityIssueItem    `json:"priority_issues"`
	TicketSummary       DashboardTicketSummary `json:"ticket_summary"`
}

// HealthCheckRepository menangani akses data untuk tabel health_checks & ringkasan dashboard.
type HealthCheckRepository struct {
	pool *pgxpool.Pool
}

// NewHealthCheckRepository membuat HealthCheckRepository.
func NewHealthCheckRepository(pool *pgxpool.Pool) *HealthCheckRepository {
	return &HealthCheckRepository{pool: pool}
}

// RecordCheck menyimpan hasil pengecekan ke health_checks sekaligus memperbarui status terakhir di services secara atomik.
func (r *HealthCheckRepository) RecordCheck(ctx context.Context, in HealthCheckInput) (HealthCheckRecord, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return HealthCheckRecord{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	flags := in.AnomalyFlags
	if flags == nil {
		flags = []string{}
	}

	const insertQ = `
		INSERT INTO health_checks (
			service_id, status, http_status_code, latency_ms, final_url,
			ssl_issuer, ssl_expires_at, ssl_days_remaining,
			page_title, anomaly_flags, error_message, trigger_source, triggered_by
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8,
			$9, $10, $11, $12, $13
		)
		RETURNING
			id, service_id, checked_at, status, http_status_code, latency_ms, final_url,
			ssl_issuer, ssl_expires_at, ssl_days_remaining,
			page_title, anomaly_flags, error_message, trigger_source, triggered_by`

	var rec HealthCheckRecord
	err = tx.QueryRow(ctx, insertQ,
		in.ServiceID, in.Status, in.HTTPStatusCode, in.LatencyMs, in.FinalURL,
		in.SSLIssuer, in.SSLExpiresAt, in.SSLDaysRemaining,
		in.PageTitle, flags, in.ErrorMessage, in.TriggerSource, in.TriggeredBy,
	).Scan(
		&rec.ID, &rec.ServiceID, &rec.CheckedAt, &rec.Status, &rec.HTTPStatusCode,
		&rec.LatencyMs, &rec.FinalURL, &rec.SSLIssuer, &rec.SSLExpiresAt,
		&rec.SSLDaysRemaining, &rec.PageTitle, &rec.AnomalyFlags, &rec.ErrorMessage,
		&rec.TriggerSource, &rec.TriggeredBy,
	)
	if err != nil {
		return HealthCheckRecord{}, err
	}
	if rec.AnomalyFlags == nil {
		rec.AnomalyFlags = []string{}
	}

	const updateServiceQ = `
		UPDATE services
		SET last_health_status      = $1,
		    last_checked_at         = $2,
		    last_http_status_code   = $3,
		    last_latency_ms         = $4,
		    last_ssl_issuer         = $5,
		    last_ssl_expires_at     = $6,
		    last_ssl_days_remaining = $7,
		    last_anomaly_flags      = $8,
		    last_anomaly_count      = $9,
		    last_page_title         = $10,
		    last_error_message      = $11
		WHERE id = $12`
	if _, err := tx.Exec(ctx, updateServiceQ, buildServiceDenormUpdateParams(rec)...); err != nil {
		return HealthCheckRecord{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return HealthCheckRecord{}, err
	}
	return rec, nil
}

func buildServiceDenormUpdateParams(rec HealthCheckRecord) []any {
	flags := rec.AnomalyFlags
	if flags == nil {
		flags = []string{}
	}
	return []any{
		rec.Status,
		rec.CheckedAt,
		rec.HTTPStatusCode,
		rec.LatencyMs,
		rec.SSLIssuer,
		rec.SSLExpiresAt,
		rec.SSLDaysRemaining,
		flags,
		len(flags),
		rec.PageTitle,
		rec.ErrorMessage,
		rec.ServiceID,
	}
}

// DeleteOlderThanBatch menghapus riwayat health_checks yang lebih lama dari cutoff secara bertahap per batch
// agar tidak mengunci tabel dalam waktu lama.
func (r *HealthCheckRepository) DeleteOlderThanBatch(ctx context.Context, cutoff time.Time, batchSize int) (int64, error) {
	if batchSize <= 0 {
		batchSize = 5000
	}
	const q = `
		DELETE FROM health_checks
		WHERE id IN (
			SELECT id
			FROM health_checks
			WHERE checked_at < $1
			ORDER BY checked_at ASC, id ASC
			LIMIT $2
		)`
	tag, err := r.pool.Exec(ctx, q, cutoff, batchSize)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

// ListByService mengembalikan riwayat hasil pengecekan terbaru untuk satu layanan dengan pagination.
func (r *HealthCheckRepository) ListByService(ctx context.Context, serviceID int64, page, perPage int) ([]HealthCheckRecord, int, error) {
	var total int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM health_checks WHERE service_id = $1`, serviceID).Scan(&total); err != nil {
		return nil, 0, err
	}

	offset := (page - 1) * perPage
	const q = `
		SELECT
			id, service_id, checked_at, status, http_status_code, latency_ms, final_url,
			ssl_issuer, ssl_expires_at, ssl_days_remaining,
			page_title, anomaly_flags, error_message, trigger_source, triggered_by
		FROM health_checks
		WHERE service_id = $1
		ORDER BY checked_at DESC, id DESC
		LIMIT $2 OFFSET $3`

	rows, err := r.pool.Query(ctx, q, serviceID, perPage, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := make([]HealthCheckRecord, 0)
	for rows.Next() {
		var rec HealthCheckRecord
		if err := rows.Scan(
			&rec.ID, &rec.ServiceID, &rec.CheckedAt, &rec.Status, &rec.HTTPStatusCode,
			&rec.LatencyMs, &rec.FinalURL, &rec.SSLIssuer, &rec.SSLExpiresAt,
			&rec.SSLDaysRemaining, &rec.PageTitle, &rec.AnomalyFlags, &rec.ErrorMessage,
			&rec.TriggerSource, &rec.TriggeredBy,
		); err != nil {
			return nil, 0, err
		}
		if rec.AnomalyFlags == nil {
			rec.AnomalyFlags = []string{}
		}
		items = append(items, rec)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// ListMonitorableServices mengambil seluruh layanan aktif yang monitoring_enabled = TRUE dan memiliki URL.
func (r *HealthCheckRepository) ListMonitorableServices(ctx context.Context) ([]ServiceRecord, error) {
	q := `SELECT ` + serviceColumns + `
		FROM services
		WHERE monitoring_enabled = TRUE
		  AND url IS NOT NULL
		  AND lifecycle_status <> 'diarsipkan'
		ORDER BY id ASC`

	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]ServiceRecord, 0)
	for rows.Next() {
		item, err := scanService(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// GetDashboardSummary menghitung KPI monitoring nyata, daftar layanan prioritas bermasalah,
// serta ringkasan tiket aktif secara paralel langsung dari kolom denormalisasi tabel services.
func (r *HealthCheckRepository) GetDashboardSummary(ctx context.Context, scopedOPD string) (DashboardSummary, error) {
	const kpiQ = `
		SELECT
			COUNT(*)::INT AS total_active,
			COUNT(*) FILTER (WHERE s.monitoring_enabled AND s.url IS NOT NULL)::INT AS monitorable,
			COUNT(*) FILTER (WHERE s.last_health_status = 'up')::INT AS up_count,
			COUNT(*) FILTER (WHERE s.last_health_status = 'degraded')::INT AS degraded_count,
			COUNT(*) FILTER (WHERE s.last_health_status = 'down')::INT AS down_count,
			COUNT(*) FILTER (WHERE s.last_health_status = 'anomaly')::INT AS anomaly_status_count,
			COUNT(*) FILTER (WHERE s.last_health_status = 'error')::INT AS error_count,
			COUNT(*) FILTER (WHERE s.last_health_status = 'skipped')::INT AS skipped_count,
			COUNT(*) FILTER (WHERE s.last_health_status IS NULL)::INT AS unchecked_count,
			COUNT(*) FILTER (WHERE s.last_ssl_days_remaining IS NOT NULL AND s.last_ssl_days_remaining < 30)::INT AS ssl_critical_count,
			COUNT(*) FILTER (WHERE s.last_ssl_days_remaining IS NOT NULL AND s.last_ssl_days_remaining < 0)::INT AS ssl_expired_count,
			COUNT(*) FILTER (WHERE s.last_health_status = 'anomaly' OR COALESCE(s.last_anomaly_count, 0) > 0)::INT AS content_anomaly_count,
			MAX(s.last_checked_at) AS last_run_at
		FROM services s
		WHERE s.lifecycle_status <> 'diarsipkan'`

	const issuesQ = `
		SELECT
			s.id,
			s.name,
			s.acronym,
			s.opd_name,
			s.url,
			s.last_health_status,
			s.last_http_status_code,
			s.last_latency_ms,
			s.last_ssl_issuer,
			s.last_ssl_expires_at,
			s.last_ssl_days_remaining,
			COALESCE(s.last_anomaly_flags, '{}'),
			s.last_error_message,
			s.last_checked_at
		FROM services s
		WHERE s.lifecycle_status <> 'diarsipkan'
		  AND (
			s.last_health_status IN ('anomaly', 'down', 'error', 'degraded')
			OR (s.last_ssl_days_remaining IS NOT NULL AND s.last_ssl_days_remaining < 30)
			OR COALESCE(s.last_anomaly_count, 0) > 0
		  )
		ORDER BY
			CASE
				WHEN s.last_health_status = 'anomaly' OR COALESCE(s.last_anomaly_count, 0) > 0 THEN 1
				WHEN s.last_health_status = 'down' THEN 2
				WHEN s.last_ssl_days_remaining IS NOT NULL AND s.last_ssl_days_remaining < 0 THEN 3
				WHEN s.last_health_status = 'error' THEN 4
				WHEN s.last_ssl_days_remaining IS NOT NULL AND s.last_ssl_days_remaining < 30 THEN 5
				WHEN s.last_health_status = 'degraded' THEN 6
				ELSE 7
			END ASC,
			s.last_checked_at DESC NULLS LAST,
			s.id ASC
		LIMIT 20`

	const ticketSummaryGlobalQ = `
		SELECT
			COUNT(*) FILTER (WHERE t.status = 'open')::INT AS open_count,
			COUNT(*) FILTER (WHERE t.status = 'in_progress')::INT AS in_progress_count,
			COUNT(*) FILTER (WHERE t.status IN ('open', 'in_progress'))::INT AS active_total,
			COUNT(*) FILTER (WHERE t.status = 'resolved')::INT AS resolved_count,
			COUNT(*) FILTER (WHERE t.status = 'closed')::INT AS closed_count,
			COUNT(*) FILTER (WHERE t.status IN ('open', 'in_progress') AND t.escalation_target = 'bekasikab_csirt')::INT AS escalated_csirt_count
		FROM tickets t`

	const ticketSummaryScopedQ = ticketSummaryGlobalQ + `
		JOIN services s ON s.id = t.service_id
		WHERE lower(btrim(s.opd_name)) = lower(btrim($1))`

	var (
		kpiSummary    DashboardSummary
		issues        []PriorityIssueItem
		ticketSummary DashboardTicketSummary
	)

	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		return r.pool.QueryRow(gctx, kpiQ).Scan(
			&kpiSummary.TotalActiveServices,
			&kpiSummary.MonitorableServices,
			&kpiSummary.StatusCounts.Up,
			&kpiSummary.StatusCounts.Degraded,
			&kpiSummary.StatusCounts.Down,
			&kpiSummary.StatusCounts.Anomaly,
			&kpiSummary.StatusCounts.Error,
			&kpiSummary.StatusCounts.Skipped,
			&kpiSummary.StatusCounts.Unchecked,
			&kpiSummary.SSLCriticalCount,
			&kpiSummary.SSLExpiredCount,
			&kpiSummary.AnomalyCount,
			&kpiSummary.LastRunAt,
		)
	})
	g.Go(func() error {
		rows, err := r.pool.Query(gctx, issuesQ)
		if err != nil {
			return err
		}
		defer rows.Close()

		scanned := make([]PriorityIssueItem, 0)
		for rows.Next() {
			var item PriorityIssueItem
			if err := rows.Scan(
				&item.ServiceID, &item.ServiceName, &item.Acronym, &item.OPDName, &item.URL,
				&item.LastHealthStatus, &item.HTTPStatusCode, &item.LatencyMs,
				&item.SSLIssuer, &item.SSLExpiresAt, &item.SSLDaysRemaining,
				&item.AnomalyFlags, &item.ErrorMessage, &item.CheckedAt,
			); err != nil {
				return err
			}
			if item.AnomalyFlags == nil {
				item.AnomalyFlags = []string{}
			}
			item.IssueTypes = deriveIssueTypes(item)
			scanned = append(scanned, item)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		issues = scanned
		return nil
	})
	g.Go(func() error {
		ticketQ := ticketSummaryGlobalQ
		var ticketArgs []any
		if scopedOPD != "" {
			ticketQ = ticketSummaryScopedQ
			ticketArgs = []any{scopedOPD}
		}
		return r.pool.QueryRow(gctx, ticketQ, ticketArgs...).Scan(
			&ticketSummary.Open,
			&ticketSummary.InProgress,
			&ticketSummary.ActiveTotal,
			&ticketSummary.Resolved,
			&ticketSummary.Closed,
			&ticketSummary.EscalatedCSIRT,
		)
	})

	if err := g.Wait(); err != nil {
		return DashboardSummary{}, err
	}

	kpiSummary.PriorityIssues = issues
	kpiSummary.TicketSummary = ticketSummary
	return kpiSummary, nil
}

func deriveIssueTypes(item PriorityIssueItem) []string {
	types := make([]string, 0, 3)
	status := ""
	if item.LastHealthStatus != nil {
		status = *item.LastHealthStatus
	}
	if status == "anomaly" || len(item.AnomalyFlags) > 0 {
		types = append(types, "anomaly")
	}
	if status == "down" {
		types = append(types, "down")
	}
	if status == "error" {
		types = append(types, "error")
	}
	if status == "degraded" {
		types = append(types, "degraded")
	}
	if item.SSLDaysRemaining != nil {
		if *item.SSLDaysRemaining < 0 {
			types = append(types, "ssl_expired")
		} else if *item.SSLDaysRemaining < 30 {
			types = append(types, "ssl_critical")
		}
	}
	return types
}
