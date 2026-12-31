package main

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type fakeMigrationStore struct {
	tableEnsured bool
	legacySchema bool
	applied      map[string]time.Time
	executedSQL  map[string]string
}

func newFakeMigrationStore(legacy bool) *fakeMigrationStore {
	return &fakeMigrationStore{
		legacySchema: legacy,
		applied:      make(map[string]time.Time),
		executedSQL:  make(map[string]string),
	}
}

func (f *fakeMigrationStore) EnsureTable(_ context.Context) error {
	f.tableEnsured = true
	return nil
}

func (f *fakeMigrationStore) ListApplied(_ context.Context) (map[string]time.Time, error) {
	cp := make(map[string]time.Time, len(f.applied))
	for k, v := range f.applied {
		cp[k] = v
	}
	return cp, nil
}

func (f *fakeMigrationStore) HasLegacySchema(_ context.Context) (bool, error) {
	return f.legacySchema, nil
}

func (f *fakeMigrationStore) ApplyMigration(_ context.Context, version, sqlBody string) error {
	f.applied[version] = time.Now().UTC()
	f.executedSQL[version] = sqlBody
	return nil
}

func (f *fakeMigrationStore) RecordBaseline(_ context.Context, version string) error {
	f.applied[version] = time.Now().UTC()
	return nil
}

func TestLoadRealMigrationsAndStripOuterTx(t *testing.T) {
	dir := filepath.Join("..", "..", "..", "migrations")
	files, err := loadMigrations(dir)
	if err != nil {
		t.Fatalf("gagal memuat migrations: %v", err)
	}
	if len(files) < 10 {
		t.Fatalf("diharapkan minimal 10 file migrasi (001-010), didapat %d", len(files))
	}
	if files[0].Version != "001_init_schema.sql" {
		t.Fatalf("migrasi pertama diharapkan 001_init_schema.sql, didapat %q", files[0].Version)
	}

	// Pastikan outer BEGIN; dan COMMIT; sudah dibersihkan sementara BEGIN di dalam fungsi PL/pgSQL tetap utuh.
	for _, f := range files {
		lines := strings.Split(f.SQL, "\n")
		firstNonComment := ""
		for _, l := range lines {
			tr := strings.TrimSpace(l)
			if tr != "" && !strings.HasPrefix(tr, "--") {
				firstNonComment = tr
				break
			}
		}
		if strings.EqualFold(firstNonComment, "BEGIN;") {
			t.Errorf("%s masih memiliki outer BEGIN;", f.Version)
		}
	}
	if !strings.Contains(files[0].SQL, "BEGIN\n    NEW.updated_at") && !strings.Contains(files[0].SQL, "BEGIN") {
		t.Errorf("blok PL/pgSQL BEGIN di 001_init_schema.sql tidak boleh ikut terhapus")
	}
}

func TestExecuteMigrations_IdempotentAndBaseline(t *testing.T) {
	files := []migrationFile{
		{Version: "001_init.sql", SQL: "CREATE TABLE t1 (id INT);"},
		{Version: "002_idx.sql", SQL: "CREATE INDEX idx_t1 ON t1(id);"},
	}

	// 1. Fresh DB: run pertama menerapkan semua, run kedua idempoten (0 diterapkan, 2 dilewati)
	freshStore := newFakeMigrationStore(false)
	res1, err := executeMigrations(context.Background(), freshStore, files, migrateOptions{})
	if err != nil {
		t.Fatalf("run pertama gagal: %v", err)
	}
	if len(res1.Applied) != 2 || len(res1.Skipped) != 0 {
		t.Fatalf("run pertama tidak sesuai: %+v", res1)
	}

	res2, err := executeMigrations(context.Background(), freshStore, files, migrateOptions{})
	if err != nil {
		t.Fatalf("run kedua gagal: %v", err)
	}
	if len(res2.Applied) != 0 || len(res2.Skipped) != 2 {
		t.Fatalf("run kedua harus idempoten (0 applied, 2 skipped), dapat: %+v", res2)
	}

	// 2. Legacy DB (tabel sudah ada, schema_migrations kosong): menolak tanpa -baseline
	legacyStore := newFakeMigrationStore(true)
	if _, err := executeMigrations(context.Background(), legacyStore, files, migrateOptions{}); err == nil {
		t.Fatalf("diharapkan menolak eksekusi otomatis pada DB legacy tanpa -baseline")
	}

	// 3. Baseline up-to 001 lalu jalankan normal -> hanya 002 yang dieksekusi
	baseRes, err := executeMigrations(context.Background(), legacyStore, files, migrateOptions{
		baseline:     true,
		baselineUpTo: "001_init.sql",
	})
	if err != nil {
		t.Fatalf("baseline gagal: %v", err)
	}
	if len(baseRes.Baselined) != 1 || baseRes.Baselined[0] != "001_init.sql" {
		t.Fatalf("hasil baseline tidak sesuai: %+v", baseRes)
	}
	if _, executed := legacyStore.executedSQL["001_init.sql"]; executed {
		t.Fatalf("baseline tidak boleh mengeksekusi SQL 001_init.sql")
	}

	nextRes, err := executeMigrations(context.Background(), legacyStore, files, migrateOptions{})
	if err != nil {
		t.Fatalf("migrasi lanjutan pasca-baseline gagal: %v", err)
	}
	if len(nextRes.Applied) != 1 || nextRes.Applied[0] != "002_idx.sql" {
		t.Fatalf("diharapkan hanya 002_idx.sql yang diterapkan, dapat: %+v", nextRes)
	}
}
