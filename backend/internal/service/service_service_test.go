package service

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/similarity"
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
	if res.TotalRows != 101 || res.ImportedCount != 101 || res.FailedCount != 0 {
		t.Fatalf("expected 101/101 imported, got total=%d imported=%d failed=%d errors=%v",
			res.TotalRows, res.ImportedCount, res.FailedCount, res.Errors)
	}
}

func TestIsValidHealthStatusFilter(t *testing.T) {
	valid := []string{"up", "degraded", "down", "down_or_error", "anomaly", "error", "skipped", "unchecked", "ssl_critical"}
	for _, v := range valid {
		if !isValidHealthStatusFilter(v) {
			t.Errorf("expected health_status %q to be valid", v)
		}
	}
	invalid := []string{"", "unknown", "UP", "ssl_expired"}
	for _, v := range invalid {
		if isValidHealthStatusFilter(v) {
			t.Errorf("expected health_status %q to be invalid", v)
		}
	}
}

func TestImportSandboxMockServicesCSVAndPillarDetection(t *testing.T) {
	csvPath := filepath.Join("..", "..", "seed", "sandbox_mock_services.csv")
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
		t.Fatalf("expected no error importing sandbox_mock_services.csv, got %v", err)
	}
	if res.TotalRows != 12 || res.ImportedCount != 12 || res.FailedCount != 0 {
		t.Fatalf("expected 12/12 imported, got total=%d imported=%d failed=%d errors=%v",
			res.TotalRows, res.ImportedCount, res.FailedCount, res.Errors)
	}

	hygieneInputs := make([]hygiene.ServiceInput, 0, len(store.created))
	simDocs := make([]similarity.Document, 0, len(store.created))
	for i, item := range store.created {
		if item.CatalogSource != "inventaris_internal" {
			t.Errorf("row %d (%s): expected catalog_source inventaris_internal, got %q", i+1, item.Name, item.CatalogSource)
		}
		if item.URL == nil || !strings.HasPrefix(*item.URL, "http://127.0.0.1:9090/sites/") {
			t.Errorf("row %d (%s): expected 127.0.0.1:9090/sites/ URL, got %v", i+1, item.Name, item.URL)
		}
		if item.URL != nil && !hygiene.IsValidWebURL(*item.URL) {
			t.Errorf("row %d (%s): URL %q failed hygiene.IsValidWebURL", i+1, item.Name, *item.URL)
		}

		// Simulasikan status & page_title hasil pengecekan mocksite untuk uji Pilar 2.
		status := "up"
		title := item.Name + " - Pemkab Bekasi"
		if item.URL != nil {
			switch *item.URL {
			case "http://127.0.0.1:9090/sites/down-500", "http://127.0.0.1:9090/sites/redirect-loop":
				status = "down"
				title = ""
			case "http://127.0.0.1:9090/sites/salah-judul":
				title = "Welcome to nginx!"
			}
		}

		statusCopy := status
		var titlePtr *string
		if title != "" {
			titleCopy := title
			titlePtr = &titleCopy
		}

		hygieneInputs = append(hygieneInputs, hygiene.ServiceInput{
			ID:               int64(i + 1),
			Name:             item.Name,
			Acronym:          item.Acronym,
			URL:              item.URL,
			Description:      item.Description,
			OPDName:          item.OPDName,
			Ownership:        item.Ownership,
			LifecycleStatus:  item.LifecycleStatus,
			PICName:          item.PICName,
			PICContact:       item.PICContact,
			LastHealthStatus: &statusCopy,
			LatestPageTitle:  titlePtr,
		})
		acronymVal := ""
		if item.Acronym != nil {
			acronymVal = *item.Acronym
		}
		urlVal := ""
		if item.URL != nil {
			urlVal = *item.URL
		}
		simDocs = append(simDocs, similarity.Document{
			ID:          int64(i + 1),
			Name:        item.Name,
			Acronym:     acronymVal,
			URL:         urlVal,
			Description: item.Description,
			OPDName:     item.OPDName,
		})
	}

	audit := hygiene.Audit(hygieneInputs, "")
	if audit.Summary.IssueCounts.MissingOrInvalidURL != 0 {
		t.Errorf("expected 0 missing_or_invalid_url on sandbox CSV, got %d", audit.Summary.IssueCounts.MissingOrInvalidURL)
	}
	if audit.Summary.IssueCounts.MissingPIC != 0 {
		t.Errorf("expected 0 missing_pic on sandbox CSV, got %d", audit.Summary.IssueCounts.MissingPIC)
	}
	if audit.Summary.IssueCounts.ShortOrMissingDescription != 0 {
		t.Errorf("expected 0 short_or_missing_description on sandbox CSV, got %d", audit.Summary.IssueCounts.ShortOrMissingDescription)
	}
	if audit.Summary.IssueCounts.DuplicateURL < 2 {
		t.Errorf("expected duplicate_url >= 2, got %d", audit.Summary.IssueCounts.DuplicateURL)
	}
	if audit.Summary.IssueCounts.DeadURL < 2 {
		t.Errorf("expected dead_url >= 2 (down-500 & redirect-loop), got %d", audit.Summary.IssueCounts.DeadURL)
	}
	if audit.Summary.IssueCounts.MetadataMismatch != 1 {
		t.Errorf("expected metadata_mismatch == 1 (salah-judul), got %d", audit.Summary.IssueCounts.MetadataMismatch)
	}

	pairs := similarity.ComputePairs(simDocs, similarity.DefaultThreshold)
	var hasDuplicateEntry, hasCopyPaste bool
	for _, p := range pairs {
		switch p.Category {
		case similarity.CategoryDuplikatEntri:
			hasDuplicateEntry = true
		case similarity.CategoryIndikasiCopyPaste:
			hasCopyPaste = true
		}
	}
	if !hasDuplicateEntry {
		t.Errorf("expected similarity.ComputePairs to detect duplikat_entri, got pairs=%+v", pairs)
	}
	if !hasCopyPaste {
		t.Errorf("expected similarity.ComputePairs to detect indikasi_copy_paste, got pairs=%+v", pairs)
	}
}
