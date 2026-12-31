// Command migrate menjalankan migrasi SQL PostgreSQL secara berurutan, transaksional, dan idempoten.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/database"
)

const migrationAdvisoryLockID int64 = 741852963

type migrationFile struct {
	Version string
	Path    string
	SQL     string
}

type migrationStore interface {
	EnsureTable(ctx context.Context) error
	ListApplied(ctx context.Context) (map[string]time.Time, error)
	HasLegacySchema(ctx context.Context) (bool, error)
	ApplyMigration(ctx context.Context, version, sqlBody string) error
	RecordBaseline(ctx context.Context, version string) error
}

type pgMigrationStore struct {
	pool *pgxpool.Pool
}

func (s *pgMigrationStore) EnsureTable(ctx context.Context) error {
	const q = `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version    VARCHAR(255) PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
		)
	`
	_, err := s.pool.Exec(ctx, q)
	return err
}

func (s *pgMigrationStore) ListApplied(ctx context.Context) (map[string]time.Time, error) {
	rows, err := s.pool.Query(ctx, `SELECT version, applied_at FROM schema_migrations ORDER BY version ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	applied := make(map[string]time.Time)
	for rows.Next() {
		var version string
		var appliedAt time.Time
		if err := rows.Scan(&version, &appliedAt); err != nil {
			return nil, err
		}
		applied[version] = appliedAt
	}
	return applied, rows.Err()
}

func (s *pgMigrationStore) HasLegacySchema(ctx context.Context) (bool, error) {
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT to_regclass('public.users') IS NOT NULL`).Scan(&exists); err != nil {
		return false, err
	}
	return exists, nil
}

func (s *pgMigrationStore) ApplyMigration(ctx context.Context, version, sqlBody string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("memulai transaksi migrasi %s: %w", version, err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, sqlBody); err != nil {
		return fmt.Errorf("eksekusi migrasi %s gagal: %w", version, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, version); err != nil {
		return fmt.Errorf("mencatat versi migrasi %s gagal: %w", version, err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit migrasi %s gagal: %w", version, err)
	}
	return nil
}

func (s *pgMigrationStore) RecordBaseline(ctx context.Context, version string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`, version)
	return err
}

type migrateOptions struct {
	dir            string
	baseline       bool
	baselineUpTo   string
	statusOnly     bool
}

type migrateResult struct {
	Applied    []string
	Skipped    []string
	Baselined  []string
	TotalFiles int
}

func main() {
	dir := flag.String("dir", "../migrations", "Direktori berisi file migrasi *.sql")
	baseline := flag.Bool("baseline", false, "Catat migrasi yang sudah ada ke schema_migrations tanpa mengeksekusi SQL (untuk DB eksisting yang dimigrasi manual)")
	baselineUpTo := flag.String("baseline-up-to", "", "Batas nama file versi untuk -baseline (kosong = seluruh file di direktori)")
	statusOnly := flag.Bool("status", false, "Tampilkan status migrasi tanpa menerapkan perubahan")
	flag.Parse()

	opts := migrateOptions{
		dir:          *dir,
		baseline:     *baseline,
		baselineUpTo: strings.TrimSpace(*baselineUpTo),
		statusOnly:   *statusOnly,
	}
	if err := runCLI(opts); err != nil {
		log.Fatalf("migrasi gagal: %v", err)
	}
}

func runCLI(opts migrateOptions) error {
	_ = godotenv.Load()

	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		return fmt.Errorf("DATABASE_URL wajib diisi")
	}

	files, err := loadMigrations(opts.dir)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	pool, err := database.NewPool(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		return fmt.Errorf("gagal terhubung ke PostgreSQL: %w", err)
	}

	// Advisory lock agar beberapa instance container tidak menjalankan migrasi bersamaan.
	if _, err := pool.Exec(ctx, `SELECT pg_advisory_lock($1)`, migrationAdvisoryLockID); err != nil {
		return fmt.Errorf("gagal memperoleh advisory lock migrasi: %w", err)
	}
	defer func() {
		_, _ = pool.Exec(context.Background(), `SELECT pg_advisory_unlock($1)`, migrationAdvisoryLockID)
	}()

	store := &pgMigrationStore{pool: pool}
	res, err := executeMigrations(ctx, store, files, opts)
	if err != nil {
		return err
	}

	if opts.statusOnly {
		fmt.Printf("[STATUS] Total file=%d, sudah diterapkan=%d, tertunda=%d\n",
			res.TotalFiles, len(res.Skipped), len(res.Applied))
		for _, v := range res.Applied {
			fmt.Printf("  [PENDING] %s\n", v)
		}
		return nil
	}

	if len(res.Baselined) > 0 {
		fmt.Printf("[OK] Baseline selesai: %d migrasi dicatat ke schema_migrations.\n", len(res.Baselined))
	}
	if len(res.Applied) > 0 {
		fmt.Printf("[OK] Migrasi selesai: %d diterapkan, %d dilewati (total %d).\n",
			len(res.Applied), len(res.Skipped), res.TotalFiles)
	} else if len(res.Baselined) == 0 {
		fmt.Printf("[OK] Database sudah mutakhir (%d migrasi tercatat).\n", len(res.Skipped))
	}
	return nil
}

func loadMigrations(dir string) ([]migrationFile, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("gagal membaca direktori migrasi %q: %w", dir, err)
	}

	var files []migrationFile
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !strings.HasSuffix(strings.ToLower(name), ".sql") {
			continue
		}
		fullPath := filepath.Join(dir, name)
		raw, err := os.ReadFile(fullPath)
		if err != nil {
			return nil, fmt.Errorf("gagal membaca file migrasi %q: %w", fullPath, err)
		}
		files = append(files, migrationFile{
			Version: name,
			Path:    fullPath,
			SQL:     stripOuterTx(string(raw)),
		})
	}

	sort.Slice(files, func(i, j int) bool {
		return files[i].Version < files[j].Version
	})

	if len(files) == 0 {
		return nil, fmt.Errorf("tidak ada file *.sql ditemukan di %q", dir)
	}
	return files, nil
}

// stripOuterTx menghapus baris BEGIN; paling awal dan COMMIT; paling akhir pada file SQL
// agar runner dapat membungkus eksekusi migrasi + pencatatan schema_migrations dalam satu transaksi atomik.
// Baris BEGIN di dalam blok fungsi PL/pgSQL ($$ ... BEGIN ... END; $$) tidak tersentuh.
func stripOuterTx(sqlText string) string {
	cleaned := strings.TrimPrefix(sqlText, "\ufeff")
	lines := strings.Split(strings.ReplaceAll(cleaned, "\r\n", "\n"), "\n")

	// Hapus BEGIN; pertama di luar blok komentar/fungsi
	for i, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "--") {
			continue
		}
		if strings.EqualFold(trimmed, "BEGIN;") {
			lines[i] = ""
		}
		break
	}

	// Hapus COMMIT; terakhir di luar blok komentar
	for i := len(lines) - 1; i >= 0; i-- {
		trimmed := strings.TrimSpace(lines[i])
		if trimmed == "" || strings.HasPrefix(trimmed, "--") {
			continue
		}
		if strings.EqualFold(trimmed, "COMMIT;") {
			lines[i] = ""
		}
		break
	}

	return strings.TrimSpace(strings.Join(lines, "\n"))
}

func executeMigrations(ctx context.Context, store migrationStore, files []migrationFile, opts migrateOptions) (migrateResult, error) {
	if err := store.EnsureTable(ctx); err != nil {
		return migrateResult{}, fmt.Errorf("gagal menyiapkan tabel schema_migrations: %w", err)
	}

	applied, err := store.ListApplied(ctx)
	if err != nil {
		return migrateResult{}, fmt.Errorf("gagal membaca tabel schema_migrations: %w", err)
	}

	res := migrateResult{TotalFiles: len(files)}

	if opts.baseline {
		for _, f := range files {
			if opts.baselineUpTo != "" && f.Version > opts.baselineUpTo {
				continue
			}
			if _, ok := applied[f.Version]; ok {
				res.Skipped = append(res.Skipped, f.Version)
				continue
			}
			if err := store.RecordBaseline(ctx, f.Version); err != nil {
				return res, fmt.Errorf("gagal baseline %s: %w", f.Version, err)
			}
			res.Baselined = append(res.Baselined, f.Version)
		}
		return res, nil
	}

	// Pengaman DB legacy yang sebelumnya dimigrasi manual via psql tanpa tabel schema_migrations.
	if len(applied) == 0 && !opts.statusOnly {
		hasLegacy, err := store.HasLegacySchema(ctx)
		if err != nil {
			return res, fmt.Errorf("gagal memeriksa skema eksisting: %w", err)
		}
		if hasLegacy {
			return res, fmt.Errorf("tabel inti sudah ada namun schema_migrations masih kosong; jalankan terlebih dahulu dengan flag -baseline (atau -baseline-up-to <nama_file.sql>) untuk menyinkronkan versi migrasi")
		}
	}

	for _, f := range files {
		if _, ok := applied[f.Version]; ok {
			res.Skipped = append(res.Skipped, f.Version)
			continue
		}
		if opts.statusOnly {
			res.Applied = append(res.Applied, f.Version)
			continue
		}
		fmt.Printf("[MIGRATE] Menerapkan %s...\n", f.Version)
		if err := store.ApplyMigration(ctx, f.Version, f.SQL); err != nil {
			return res, err
		}
		res.Applied = append(res.Applied, f.Version)
	}
	return res, nil
}
