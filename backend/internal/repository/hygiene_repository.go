package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
)

// HygieneRepository menyediakan data layanan aktif beserta hasil health check terakhir untuk audit Pilar 2.
type HygieneRepository struct {
	pool *pgxpool.Pool
}

// NewHygieneRepository membuat HygieneRepository.
func NewHygieneRepository(pool *pgxpool.Pool) *HygieneRepository {
	return &HygieneRepository{pool: pool}
}

// ListActiveForAudit mengambil seluruh layanan aktif (non-arsip) digabung dengan hasil health_checks terakhir.
func (r *HygieneRepository) ListActiveForAudit(ctx context.Context) ([]hygiene.ServiceInput, error) {
	const q = `
		SELECT
			s.id,
			s.name,
			s.acronym,
			s.url,
			s.description,
			s.opd_name,
			s.ownership,
			s.lifecycle_status,
			s.pic_name,
			s.pic_contact,
			COALESCE(s.last_health_status, lhc.status) AS effective_health_status,
			lhc.page_title,
			lhc.http_status_code,
			lhc.error_message
		FROM services s
		LEFT JOIN LATERAL (
			SELECT
				hc.status,
				hc.page_title,
				hc.http_status_code,
				hc.error_message
			FROM health_checks hc
			WHERE hc.service_id = s.id
			ORDER BY hc.checked_at DESC, hc.id DESC
			LIMIT 1
		) lhc ON TRUE
		WHERE s.lifecycle_status <> 'diarsipkan'
		ORDER BY s.id ASC`

	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]hygiene.ServiceInput, 0)
	for rows.Next() {
		var item hygiene.ServiceInput
		if err := rows.Scan(
			&item.ID,
			&item.Name,
			&item.Acronym,
			&item.URL,
			&item.Description,
			&item.OPDName,
			&item.Ownership,
			&item.LifecycleStatus,
			&item.PICName,
			&item.PICContact,
			&item.LastHealthStatus,
			&item.LatestPageTitle,
			&item.LatestHTTPStatus,
			&item.LatestErrorMsg,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
