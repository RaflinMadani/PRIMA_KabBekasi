package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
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
		SET last_health_status = $1,
		    last_checked_at = $2
		WHERE id = $3`
	if _, err := tx.Exec(ctx, updateServiceQ, rec.Status, rec.CheckedAt, rec.ServiceID); err != nil {
		return HealthCheckRecord{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return HealthCheckRecord{}, err
	}
	return rec, nil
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
// serta ringkasan tiket aktif (dengan cakupan OPD opsional untuk operator_opd).
func (r *HealthCheckRepository) GetDashboardSummary(ctx context.Context, scopedOPD string) (DashboardSummary, error) {
	var summary DashboardSummary

	const kpiQ = `
		WITH latest AS (
			SELECT
				s.id,
				s.monitoring_enabled,
				s.url,
				s.last_health_status,
				lhc.ssl_days_remaining,
				lhc.anomaly_flags
			FROM services s
			LEFT JOIN LATERAL (
				SELECT hc.ssl_days_remaining, hc.anomaly_flags
				FROM health_checks hc
				WHERE hc.service_id = s.id
				ORDER BY hc.checked_at DESC, hc.id DESC
				LIMIT 1
			) lhc ON TRUE
			WHERE s.lifecycle_status <> 'diarsipkan'
		)
		SELECT
			COUNT(*)::INT AS total_active,
			COUNT(*) FILTER (WHERE monitoring_enabled AND url IS NOT NULL)::INT AS monitorable,
			COUNT(*) FILTER (WHERE last_health_status = 'up')::INT AS up_count,
			COUNT(*) FILTER (WHERE last_health_status = 'degraded')::INT AS degraded_count,
			COUNT(*) FILTER (WHERE last_health_status = 'down')::INT AS down_count,
			COUNT(*) FILTER (WHERE last_health_status = 'anomaly')::INT AS anomaly_status_count,
			COUNT(*) FILTER (WHERE last_health_status = 'error')::INT AS error_count,
			COUNT(*) FILTER (WHERE last_health_status = 'skipped')::INT AS skipped_count,
			COUNT(*) FILTER (WHERE last_health_status IS NULL)::INT AS unchecked_count,
			COUNT(*) FILTER (WHERE ssl_days_remaining IS NOT NULL AND ssl_days_remaining < 30)::INT AS ssl_critical_count,
			COUNT(*) FILTER (WHERE ssl_days_remaining IS NOT NULL AND ssl_days_remaining < 0)::INT AS ssl_expired_count,
			COUNT(*) FILTER (WHERE last_health_status = 'anomaly' OR COALESCE(cardinality(anomaly_flags), 0) > 0)::INT AS content_anomaly_count,
			(SELECT MAX(checked_at) FROM health_checks) AS last_run_at
		FROM latest`

	err := r.pool.QueryRow(ctx, kpiQ).Scan(
		&summary.TotalActiveServices,
		&summary.MonitorableServices,
		&summary.StatusCounts.Up,
		&summary.StatusCounts.Degraded,
		&summary.StatusCounts.Down,
		&summary.StatusCounts.Anomaly,
		&summary.StatusCounts.Error,
		&summary.StatusCounts.Skipped,
		&summary.StatusCounts.Unchecked,
		&summary.SSLCriticalCount,
		&summary.SSLExpiredCount,
		&summary.AnomalyCount,
		&summary.LastRunAt,
	)
	if err != nil {
		return DashboardSummary{}, err
	}

	const issuesQ = `
		SELECT
			s.id,
			s.name,
			s.acronym,
			s.opd_name,
			s.url,
			s.last_health_status,
			lhc.http_status_code,
			lhc.latency_ms,
			lhc.ssl_issuer,
			lhc.ssl_expires_at,
			lhc.ssl_days_remaining,
			COALESCE(lhc.anomaly_flags, '{}'),
			lhc.error_message,
			lhc.checked_at
		FROM services s
		LEFT JOIN LATERAL (
			SELECT
				hc.http_status_code, hc.latency_ms, hc.ssl_issuer, hc.ssl_expires_at,
				hc.ssl_days_remaining, hc.anomaly_flags, hc.error_message, hc.checked_at
			FROM health_checks hc
			WHERE hc.service_id = s.id
			ORDER BY hc.checked_at DESC, hc.id DESC
			LIMIT 1
		) lhc ON TRUE
		WHERE s.lifecycle_status <> 'diarsipkan'
		  AND (
			s.last_health_status IN ('anomaly', 'down', 'error', 'degraded')
			OR (lhc.ssl_days_remaining IS NOT NULL AND lhc.ssl_days_remaining < 30)
			OR COALESCE(cardinality(lhc.anomaly_flags), 0) > 0
		  )
		ORDER BY
			CASE
				WHEN s.last_health_status = 'anomaly' OR COALESCE(cardinality(lhc.anomaly_flags), 0) > 0 THEN 1
				WHEN s.last_health_status = 'down' THEN 2
				WHEN lhc.ssl_days_remaining IS NOT NULL AND lhc.ssl_days_remaining < 0 THEN 3
				WHEN s.last_health_status = 'error' THEN 4
				WHEN lhc.ssl_days_remaining IS NOT NULL AND lhc.ssl_days_remaining < 30 THEN 5
				WHEN s.last_health_status = 'degraded' THEN 6
				ELSE 7
			END ASC,
			lhc.checked_at DESC NULLS LAST,
			s.id ASC
		LIMIT 20`

	rows, err := r.pool.Query(ctx, issuesQ)
	if err != nil {
		return DashboardSummary{}, err
	}
	defer rows.Close()

	issues := make([]PriorityIssueItem, 0)
	for rows.Next() {
		var item PriorityIssueItem
		if err := rows.Scan(
			&item.ServiceID, &item.ServiceName, &item.Acronym, &item.OPDName, &item.URL,
			&item.LastHealthStatus, &item.HTTPStatusCode, &item.LatencyMs,
			&item.SSLIssuer, &item.SSLExpiresAt, &item.SSLDaysRemaining,
			&item.AnomalyFlags, &item.ErrorMessage, &item.CheckedAt,
		); err != nil {
			return DashboardSummary{}, err
		}
		if item.AnomalyFlags == nil {
			item.AnomalyFlags = []string{}
		}
		item.IssueTypes = deriveIssueTypes(item)
		issues = append(issues, item)
	}
	if err := rows.Err(); err != nil {
		return DashboardSummary{}, err
	}

	summary.PriorityIssues = issues

	const ticketSummaryQ = `
		SELECT
			COUNT(*) FILTER (WHERE t.status = 'open')::INT AS open_count,
			COUNT(*) FILTER (WHERE t.status = 'in_progress')::INT AS in_progress_count,
			COUNT(*) FILTER (WHERE t.status IN ('open', 'in_progress'))::INT AS active_total,
			COUNT(*) FILTER (WHERE t.status = 'resolved')::INT AS resolved_count,
			COUNT(*) FILTER (WHERE t.status = 'closed')::INT AS closed_count,
			COUNT(*) FILTER (WHERE t.status IN ('open', 'in_progress') AND t.escalation_target = 'bekasikab_csirt')::INT AS escalated_csirt_count
		FROM tickets t
		JOIN services s ON s.id = t.service_id
		WHERE ($1 = '' OR lower(btrim(s.opd_name)) = lower(btrim($1)))`

	if err := r.pool.QueryRow(ctx, ticketSummaryQ, scopedOPD).Scan(
		&summary.TicketSummary.Open,
		&summary.TicketSummary.InProgress,
		&summary.TicketSummary.ActiveTotal,
		&summary.TicketSummary.Resolved,
		&summary.TicketSummary.Closed,
		&summary.TicketSummary.EscalatedCSIRT,
	); err != nil {
		return DashboardSummary{}, err
	}

	return summary, nil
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
