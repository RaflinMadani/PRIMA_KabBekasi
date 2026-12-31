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

// ListActiveForAudit mengambil seluruh layanan aktif (non-arsip) beserta ringkasan health check terakhir
// langsung dari kolom denormalisasi tabel services tanpa LEFT JOIN LATERAL ke health_checks.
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
			s.last_health_status,
			s.last_page_title,
			s.last_http_status_code,
			s.last_error_message
		FROM services s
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
