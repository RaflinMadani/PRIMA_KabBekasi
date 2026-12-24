package service

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

type fakeServiceStore struct {
	created []repository.ServiceInput
}

func (f *fakeServiceStore) List(_ context.Context, _ repository.ServiceFilter) ([]repository.ServiceRecord, int, error) {
	return nil, 0, nil
}
func (f *fakeServiceStore) ListOPDs(_ context.Context) ([]string, error) { return nil, nil }
func (f *fakeServiceStore) GetByID(_ context.Context, _ int64) (repository.ServiceRecord, error) {
	return repository.ServiceRecord{}, repository.ErrServiceNotFound
}
func (f *fakeServiceStore) Create(_ context.Context, in repository.ServiceInput) (repository.ServiceRecord, error) {
	f.created = append(f.created, in)
	return repository.ServiceRecord{ID: int64(len(f.created)), Name: in.Name, URL: in.URL, OPDName: in.OPDName}, nil
}
func (f *fakeServiceStore) Update(_ context.Context, _ int64, in repository.ServiceInput) (repository.ServiceRecord, error) {
	return repository.ServiceRecord{Name: in.Name}, nil
}
func (f *fakeServiceStore) Archive(_ context.Context, id int64) (repository.ServiceRecord, error) {
	return repository.ServiceRecord{ID: id, LifecycleStatus: "diarsipkan"}, nil
}

func TestImportCSVAllowsDuplicatesAndReportsInvalidRows(t *testing.T) {
	csvData := strings.Join([]string{
		"name,opd_name,url,category,ownership,release_year",
		"SIMPAD,Bapenda,https://simpad.bekasikab.go.id,layanan_publik,lokal_pemkab,2020",
		"SIMPAD,Bapenda,https://simpad.bekasikab.go.id,layanan_publik,lokal_pemkab,2020",
		"Layanan Rusak,Diskominfosantik,ftp://invalid-url.go.id,layanan_publik,lokal_pemkab,2021",
		",Diskominfosantik,https://kosong.bekasikab.go.id,layanan_publik,lokal_pemkab,2022",
	}, "\n")

	store := &fakeServiceStore{}
	svc := NewServiceCatalogService(store)
	actor := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	res, err := svc.ImportCSV(context.Background(), actor, strings.NewReader(csvData))
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if res.TotalRows != 4 {
		t.Fatalf("expected total 4, got %d", res.TotalRows)
	}
	if res.ImportedCount != 2 {
		t.Fatalf("expected imported 2 (duplicates allowed), got %d", res.ImportedCount)
	}
	if res.FailedCount != 2 {
		t.Fatalf("expected failed 2, got %d", res.FailedCount)
	}
	if len(res.Errors) != 2 {
		t.Fatalf("expected 2 row errors, got %d", len(res.Errors))
	}
}

func TestImportRealPemdigiCatalogCSV(t *testing.T) {
	csvPath := filepath.Join("..", "..", "seed", "pemdigi_katalog.csv")
	f, err := os.Open(csvPath)
	if err != nil {
		t.Fatalf("failed opening %s: %v", csvPath, err)
	}
	defer f.Close()

	store := &fakeServiceStore{}
	svc := NewServiceCatalogService(store)
	actor := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	res, err := svc.ImportCSV(context.Background(), actor, f)
	if err != nil {
		t.Fatalf("expected no error importing pemdigi_katalog.csv, got %v", err)
	}
	if res.TotalRows != 102 || res.ImportedCount != 102 || res.FailedCount != 0 {
		t.Fatalf("expected 102/102 imported, got total=%d imported=%d failed=%d errors=%v",
			res.TotalRows, res.ImportedCount, res.FailedCount, res.Errors)
	}
}
