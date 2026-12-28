package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrServiceNotFound dikembalikan bila layanan dengan ID tertentu tidak ditemukan.
var ErrServiceNotFound = errors.New("layanan tidak ditemukan")

// ServiceRecord merepresentasikan satu baris tabel services.
type ServiceRecord struct {
	ID                int64      `json:"id"`
	Name              string     `json:"name"`
	Acronym           *string    `json:"acronym"`
	URL               *string    `json:"url"`
	Description       string     `json:"description"`
	OPDName           string     `json:"opd_name"`
	Category          string     `json:"category"`
	Ownership         string     `json:"ownership"`
	AccessScope       string     `json:"access_scope"`
	LifecycleStatus   string     `json:"lifecycle_status"`
	PICName           *string    `json:"pic_name"`
	PICContact        *string    `json:"pic_contact"`
	ReleaseYear       *int       `json:"release_year"`
	CatalogSource     string     `json:"catalog_source"`
	MonitoringEnabled    bool       `json:"monitoring_enabled"`
	LastHealthStatus     *string    `json:"last_health_status"`
	LastCheckedAt        *time.Time `json:"last_checked_at"`
	LastLatencyMs        *int       `json:"last_latency_ms"`
	LastHTTPStatus       *int       `json:"last_http_status"`
	LastSSLDaysRemaining *int       `json:"last_ssl_days_remaining"`
	LastAnomalyCount     int        `json:"last_anomaly_count"`
	CreatedBy            *int64     `json:"created_by"`
	CreatedAt            time.Time  `json:"created_at"`
	UpdatedAt            time.Time  `json:"updated_at"`
}

// ServiceFilter menyimpan parameter filter, pencarian, dan pagination untuk daftar layanan.
type ServiceFilter struct {
	Search          string
	Category        string
	OPDName         string
	LifecycleStatus string
	HealthStatus    string
	IncludeArchived bool
	Page            int
	PerPage         int
}

// ServiceInput menyimpan kolom yang dapat diisi saat create/update layanan.
type ServiceInput struct {
	Name              string
	Acronym           *string
	URL               *string
	Description       string
	OPDName           string
	Category          string
	Ownership         string
	AccessScope       string
	LifecycleStatus   string
	PICName           *string
	PICContact        *string
	ReleaseYear       *int
	CatalogSource     string
	MonitoringEnabled bool
	CreatedBy         *int64
}

// ServiceRepository menangani akses data untuk tabel services.
type ServiceRepository struct {
	pool *pgxpool.Pool
}

// NewServiceRepository membuat ServiceRepository.
func NewServiceRepository(pool *pgxpool.Pool) *ServiceRepository {
	return &ServiceRepository{pool: pool}
}

const serviceColumns = `
	id, name, acronym, url, description, opd_name, category, ownership,
	access_scope, lifecycle_status, pic_name, pic_contact, release_year,
	catalog_source, monitoring_enabled, last_health_status, last_checked_at,
	created_by, created_at, updated_at`

const serviceColumnsAliased = `
	s.id, s.name, s.acronym, s.url, s.description, s.opd_name, s.category, s.ownership,
	s.access_scope, s.lifecycle_status, s.pic_name, s.pic_contact, s.release_year,
	s.catalog_source, s.monitoring_enabled, s.last_health_status, s.last_checked_at,
	s.created_by, s.created_at, s.updated_at,
	lhc.latency_ms, lhc.http_status_code, lhc.ssl_days_remaining, COALESCE(lhc.anomaly_count, 0)`

const latestHealthJoin = `
	LEFT JOIN LATERAL (
		SELECT
			hc.latency_ms,
			hc.http_status_code,
			hc.ssl_days_remaining,
			COALESCE(cardinality(hc.anomaly_flags), 0)::INT AS anomaly_count
		FROM health_checks hc
		WHERE hc.service_id = s.id
		ORDER BY hc.checked_at DESC, hc.id DESC
		LIMIT 1
	) lhc ON TRUE`

func scanService(row pgx.Row) (ServiceRecord, error) {
	var s ServiceRecord
	err := row.Scan(
		&s.ID, &s.Name, &s.Acronym, &s.URL, &s.Description, &s.OPDName,
		&s.Category, &s.Ownership, &s.AccessScope, &s.LifecycleStatus,
		&s.PICName, &s.PICContact, &s.ReleaseYear, &s.CatalogSource,
		&s.MonitoringEnabled, &s.LastHealthStatus, &s.LastCheckedAt,
		&s.CreatedBy, &s.CreatedAt, &s.UpdatedAt,
	)
	return s, err
}

func scanServiceWithHealth(row pgx.Row) (ServiceRecord, error) {
	var s ServiceRecord
	err := row.Scan(
		&s.ID, &s.Name, &s.Acronym, &s.URL, &s.Description, &s.OPDName,
		&s.Category, &s.Ownership, &s.AccessScope, &s.LifecycleStatus,
		&s.PICName, &s.PICContact, &s.ReleaseYear, &s.CatalogSource,
		&s.MonitoringEnabled, &s.LastHealthStatus, &s.LastCheckedAt,
		&s.CreatedBy, &s.CreatedAt, &s.UpdatedAt,
		&s.LastLatencyMs, &s.LastHTTPStatus, &s.LastSSLDaysRemaining, &s.LastAnomalyCount,
	)
	return s, err
}

func appendHealthStatusFilter(where []string, args []any, healthStatus string) ([]string, []any) {
	switch healthStatus {
	case "":
		return where, args
	case "unchecked":
		return append(where, "s.last_health_status IS NULL"), args
	case "down_or_error":
		return append(where, "s.last_health_status IN ('down', 'error')"), args
	case "ssl_critical":
		return append(where, "(lhc.ssl_days_remaining IS NOT NULL AND lhc.ssl_days_remaining < 30)"), args
	case "anomaly":
		return append(where, "(s.last_health_status = 'anomaly' OR COALESCE(lhc.anomaly_count, 0) > 0)"), args
	default:
		args = append(args, healthStatus)
		return append(where, fmt.Sprintf("s.last_health_status = $%d", len(args))), args
	}
}

// List mengembalikan daftar layanan berpaginasi beserta total baris yang cocok filter.
func (r *ServiceRepository) List(ctx context.Context, filter ServiceFilter) ([]ServiceRecord, int, error) {
	where := make([]string, 0, 6)
	args := make([]any, 0, 8)

	if q := strings.TrimSpace(filter.Search); q != "" {
		args = append(args, "%"+q+"%")
		idx := len(args)
		where = append(where, fmt.Sprintf(
			"(s.name ILIKE $%d OR COALESCE(s.acronym, '') ILIKE $%d OR COALESCE(s.url, '') ILIKE $%d OR s.opd_name ILIKE $%d)",
			idx, idx, idx, idx,
		))
	}
	if filter.Category != "" {
		args = append(args, filter.Category)
		where = append(where, fmt.Sprintf("s.category = $%d", len(args)))
	}
	if filter.OPDName != "" {
		args = append(args, filter.OPDName)
		where = append(where, fmt.Sprintf("s.opd_name = $%d", len(args)))
	}
	if filter.LifecycleStatus != "" {
		args = append(args, filter.LifecycleStatus)
		where = append(where, fmt.Sprintf("s.lifecycle_status = $%d", len(args)))
	} else if !filter.IncludeArchived {
		where = append(where, "s.lifecycle_status <> 'diarsipkan'")
	}
	where, args = appendHealthStatusFilter(where, args, filter.HealthStatus)

	clause := ""
	if len(where) > 0 {
		clause = "WHERE " + strings.Join(where, " AND ")
	}

	countQuery := "SELECT COUNT(*) FROM services s " + latestHealthJoin + " " + clause
	var total int
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	offset := (filter.Page - 1) * filter.PerPage
	args = append(args, filter.PerPage, offset)
	listQuery := fmt.Sprintf(
		"SELECT %s FROM services s %s %s ORDER BY s.id DESC LIMIT $%d OFFSET $%d",
		serviceColumnsAliased, latestHealthJoin, clause, len(args)-1, len(args),
	)

	rows, err := r.pool.Query(ctx, listQuery, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := make([]ServiceRecord, 0)
	for rows.Next() {
		item, err := scanServiceWithHealth(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// ListAllForExport mengembalikan seluruh layanan yang cocok filter beserta ringkasan health check terakhir untuk ekspor CSV.
func (r *ServiceRepository) ListAllForExport(ctx context.Context, filter ServiceFilter) ([]ServiceRecord, error) {
	where := make([]string, 0, 6)
	args := make([]any, 0, 6)

	if q := strings.TrimSpace(filter.Search); q != "" {
		args = append(args, "%"+q+"%")
		idx := len(args)
		where = append(where, fmt.Sprintf(
			"(s.name ILIKE $%d OR COALESCE(s.acronym, '') ILIKE $%d OR COALESCE(s.url, '') ILIKE $%d OR s.opd_name ILIKE $%d)",
			idx, idx, idx, idx,
		))
	}
	if filter.Category != "" {
		args = append(args, filter.Category)
		where = append(where, fmt.Sprintf("s.category = $%d", len(args)))
	}
	if filter.OPDName != "" {
		args = append(args, filter.OPDName)
		where = append(where, fmt.Sprintf("lower(btrim(s.opd_name)) = lower(btrim($%d))", len(args)))
	}
	if filter.LifecycleStatus != "" {
		args = append(args, filter.LifecycleStatus)
		where = append(where, fmt.Sprintf("s.lifecycle_status = $%d", len(args)))
	} else if !filter.IncludeArchived {
		where = append(where, "s.lifecycle_status <> 'diarsipkan'")
	}
	where, args = appendHealthStatusFilter(where, args, filter.HealthStatus)

	clause := ""
	if len(where) > 0 {
		clause = "WHERE " + strings.Join(where, " AND ")
	}

	q := fmt.Sprintf(
		"SELECT %s FROM services s %s %s ORDER BY s.opd_name ASC, s.name ASC, s.id ASC",
		serviceColumnsAliased, latestHealthJoin, clause,
	)

	rows, err := r.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]ServiceRecord, 0)
	for rows.Next() {
		item, err := scanServiceWithHealth(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// ListOPDs mengembalikan daftar unik nama OPD yang ada di katalog layanan.
func (r *ServiceRepository) ListOPDs(ctx context.Context) ([]string, error) {
	const q = `SELECT DISTINCT opd_name FROM services ORDER BY opd_name ASC`
	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	opds := make([]string, 0)
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		opds = append(opds, name)
	}
	return opds, rows.Err()
}

// GetByID mengambil satu layanan berdasarkan id beserta ringkasan hasil health check terakhir.
func (r *ServiceRepository) GetByID(ctx context.Context, id int64) (ServiceRecord, error) {
	q := "SELECT " + serviceColumnsAliased + " FROM services s " + latestHealthJoin + " WHERE s.id = $1"
	item, err := scanServiceWithHealth(r.pool.QueryRow(ctx, q, id))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ServiceRecord{}, ErrServiceNotFound
		}
		return ServiceRecord{}, err
	}
	return item, nil
}

// Create menyimpan layanan baru ke katalog (nama & URL sengaja tidak dicek unik untuk audit Pilar 2).
func (r *ServiceRepository) Create(ctx context.Context, in ServiceInput) (ServiceRecord, error) {
	q := `
		INSERT INTO services (
			name, acronym, url, description, opd_name, category, ownership,
			access_scope, lifecycle_status, pic_name, pic_contact, release_year,
			catalog_source, monitoring_enabled, created_by
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7,
			$8, $9, $10, $11, $12,
			$13, $14, $15
		)
		RETURNING ` + serviceColumns

	return scanService(r.pool.QueryRow(ctx, q,
		in.Name, in.Acronym, in.URL, in.Description, in.OPDName, in.Category, in.Ownership,
		in.AccessScope, in.LifecycleStatus, in.PICName, in.PICContact, in.ReleaseYear,
		in.CatalogSource, in.MonitoringEnabled, in.CreatedBy,
	))
}

// Update memperbarui data layanan berdasarkan id.
func (r *ServiceRepository) Update(ctx context.Context, id int64, in ServiceInput) (ServiceRecord, error) {
	q := `
		UPDATE services
		SET name = $1,
		    acronym = $2,
		    url = $3,
		    description = $4,
		    opd_name = $5,
		    category = $6,
		    ownership = $7,
		    access_scope = $8,
		    lifecycle_status = $9,
		    pic_name = $10,
		    pic_contact = $11,
		    release_year = $12,
		    catalog_source = $13,
		    monitoring_enabled = $14
		WHERE id = $15
		RETURNING ` + serviceColumns

	item, err := scanService(r.pool.QueryRow(ctx, q,
		in.Name, in.Acronym, in.URL, in.Description, in.OPDName, in.Category, in.Ownership,
		in.AccessScope, in.LifecycleStatus, in.PICName, in.PICContact, in.ReleaseYear,
		in.CatalogSource, in.MonitoringEnabled, id,
	))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ServiceRecord{}, ErrServiceNotFound
		}
		return ServiceRecord{}, err
	}
	return item, nil
}

// Archive melakukan soft delete dengan mengubah lifecycle_status menjadi 'diarsipkan'.
func (r *ServiceRepository) Archive(ctx context.Context, id int64) (ServiceRecord, error) {
	q := `
		UPDATE services
		SET lifecycle_status = 'diarsipkan',
		    monitoring_enabled = FALSE
		WHERE id = $1
		RETURNING ` + serviceColumns

	item, err := scanService(r.pool.QueryRow(ctx, q, id))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ServiceRecord{}, ErrServiceNotFound
		}
		return ServiceRecord{}, err
	}
	return item, nil
}
