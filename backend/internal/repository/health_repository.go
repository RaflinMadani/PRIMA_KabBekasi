// Package repository berisi akses data ke PostgreSQL. Tidak ada logika HTTP di sini.
package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// HealthRepository menyediakan pengecekan konektivitas & kesiapan skema database.
type HealthRepository struct {
	pool *pgxpool.Pool
}

// NewHealthRepository membuat HealthRepository.
func NewHealthRepository(pool *pgxpool.Pool) *HealthRepository {
	return &HealthRepository{pool: pool}
}

// Ping memastikan database dapat dihubungi (membuka/menguji koneksi dari pool).
func (r *HealthRepository) Ping(ctx context.Context) error {
	return r.pool.Ping(ctx)
}

// ServerVersion mengembalikan versi server PostgreSQL, membuktikan query nyata berhasil dieksekusi.
func (r *HealthRepository) ServerVersion(ctx context.Context) (string, error) {
	var version string
	err := r.pool.QueryRow(ctx, "SELECT current_setting('server_version')").Scan(&version)
	return version, err
}

// MissingTables mengembalikan nama tabel dari daftar yang belum ada di schema public.
// Dipakai untuk mendeteksi apakah migrasi sudah dijalankan.
func (r *HealthRepository) MissingTables(ctx context.Context, tables []string) ([]string, error) {
	const q = `
		SELECT t.name
		FROM unnest($1::text[]) AS t(name)
		WHERE to_regclass('public.' || quote_ident(t.name)) IS NULL
		ORDER BY t.name`

	rows, err := r.pool.Query(ctx, q, tables)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	missing := make([]string, 0)
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		missing = append(missing, name)
	}
	return missing, rows.Err()
}
