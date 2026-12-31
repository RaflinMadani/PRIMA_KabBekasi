package service

import (
	"context"
	"errors"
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

func TestImportCSVEnforcesMaxRowsLimit(t *testing.T) {
	csvData := strings.Join([]string{
		"name,opd_name,url",
		"App 1,OPD A,https://app1.bekasikab.go.id",
		"App 2,OPD A,https://app2.bekasikab.go.id",
		"App 3,OPD A,https://app3.bekasikab.go.id",
	}, "\n")

	store := &fakeServiceStore{}
	svc := NewServiceCatalogService(store)
	svc.SetCSVImportMaxRows(2)
	actor := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	if _, err := svc.ImportCSV(context.Background(), actor, strings.NewReader(csvData)); !errors.Is(err, ErrCSVRowLimitExceeded) {
		t.Fatalf("expected ErrCSVRowLimitExceeded when rows > limit, got %v", err)
	}
	if len(store.created) != 0 {
		t.Fatalf("expected 0 rows inserted when CSV limit exceeded, got %d", len(store.created))
	}
}

func TestCreateServiceRejectsEmbeddedURLUserinfo(t *testing.T) {
	store := &fakeServiceStore{}
	svc := NewServiceCatalogService(store)
	actor := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	credURL := "https://admin:rahasia@portal.bekasikab.go.id"
	if _, err := svc.Create(context.Background(), actor, ServicePayload{
		Name:    "Portal Kredensial",
		OPDName: "Diskominfosantik",
		URL:     &credURL,
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for URL with embedded credentials, got %v", err)
	}
}

func TestSanitizeServiceForActor_MasksPICContactAcrossOPD(t *testing.T) {
	contactA := "0812-1111-2222"
	contactB := "0813-3333-4444"
	opdA := "Dinas Pendidikan"

	svcOwn := repository.ServiceRecord{ID: 1, Name: "PPDB", OPDName: "Dinas Pendidikan", PICContact: &contactA}
	svcOther := repository.ServiceRecord{ID: 2, Name: "SIMRS", OPDName: "Dinas Kesehatan", PICContact: &contactB}

	operator := auth.Identity{UserID: 3, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &opdA}
	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	csirt := auth.Identity{UserID: 2, Username: "csirt", Role: auth.RoleTimCSIRT}

	// Operator OPD: OPD sendiri tetap tampil, OPD lain di-masking (nil)
	if got := sanitizeServiceForActor(operator, svcOwn); got.PICContact == nil || *got.PICContact != contactA {
		t.Fatalf("expected operator_opd to see own OPD pic_contact, got %v", got.PICContact)
	}
	if got := sanitizeServiceForActor(operator, svcOther); got.PICContact != nil {
		t.Fatalf("expected operator_opd to have other OPD pic_contact masked (nil), got %q", *got.PICContact)
	}

	// Admin Kominfo & Tim CSIRT tetap melihat penuh lintas OPD
	if got := sanitizeServiceForActor(admin, svcOther); got.PICContact == nil || *got.PICContact != contactB {
		t.Fatalf("expected admin_kominfo to see pic_contact, got %v", got.PICContact)
	}
	if got := sanitizeServiceForActor(csirt, svcOther); got.PICContact == nil || *got.PICContact != contactB {
		t.Fatalf("expected tim_csirt to see pic_contact, got %v", got.PICContact)
	}
}

type fakeBatchServiceStore struct {
	fakeServiceStore
	batchErr    error
	batchCalled bool
	committed   []repository.ServiceInput
}

func (f *fakeBatchServiceStore) CreateBatch(ctx context.Context, inputs []repository.ServiceInput) (int, error) {
	f.batchCalled = true
	if err := ctx.Err(); err != nil {
		return 0, err
	}
	if f.batchErr != nil {
		return 0, f.batchErr
	}
	f.committed = append(f.committed, inputs...)
	return len(inputs), nil
}

func TestImportCSVDetectsSemicolonNormalizesSpacesAndParsesDateReleaseYear(t *testing.T) {
	csvData := "\ufeff" + strings.Join([]string{
		"name;opd_name;url;release_year",
		"Portal   Perizinan   Terpadu;Dinas   Penanaman   Modal;https://oss.bekasikab.go.id;2023-08-17",
		"SIPD  Daerah;Badan   Keuangan  Daerah;https://sipd.bekasikab.go.id;15/03/2024",
		"Layanan  Kependudukan;Dinas  Kependudukan;https://dukcapil.bekasikab.go.id;01-11-2022",
		"E-Office;Sekretariat  Daerah;https://eoffice.bekasikab.go.id;2025",
	}, "\n")

	store := &fakeBatchServiceStore{}
	svc := NewServiceCatalogService(store)
	actor := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	res, err := svc.ImportCSV(context.Background(), actor, strings.NewReader(csvData))
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if !store.batchCalled {
		t.Fatalf("expected CreateBatch to be called")
	}
	if res.TotalRows != 4 || res.ImportedCount != 4 || res.FailedCount != 0 {
		t.Fatalf("expected 4/4 imported, got total=%d imported=%d failed=%d errors=%v",
			res.TotalRows, res.ImportedCount, res.FailedCount, res.Errors)
	}
	if store.committed[0].Name != "Portal Perizinan Terpadu" {
		t.Errorf("expected normalized name, got %q", store.committed[0].Name)
	}
	if store.committed[0].OPDName != "Dinas Penanaman Modal" {
		t.Errorf("expected normalized opd_name, got %q", store.committed[0].OPDName)
	}
	wantYears := []int{2023, 2024, 2022, 2025}
	for i, want := range wantYears {
		if store.committed[i].ReleaseYear == nil || *store.committed[i].ReleaseYear != want {
			t.Errorf("row %d: expected release_year=%d, got %v", i+1, want, store.committed[i].ReleaseYear)
		}
	}
}

func TestImportCSVTransactionalBatchRollbackAndContextCancel(t *testing.T) {
	csvData := strings.Join([]string{
		"name,opd_name,url",
		"App 1,OPD A,https://app1.bekasikab.go.id",
		"App 2,OPD A,https://app2.bekasikab.go.id",
	}, "\n")

	actor := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	// 1. Rollback ketika CreateBatch gagal -> 0 baris tersimpan
	failStore := &fakeBatchServiceStore{batchErr: errors.New("simulated tx failure")}
	svcFail := NewServiceCatalogService(failStore)
	if _, err := svcFail.ImportCSV(context.Background(), actor, strings.NewReader(csvData)); err == nil {
		t.Fatalf("expected error when CreateBatch fails")
	}
	if len(failStore.committed) != 0 {
		t.Fatalf("expected 0 committed rows on rollback, got %d", len(failStore.committed))
	}

	// 2. Context dibatalkan sebelum impor -> langsung berhenti tanpa menyentuh DB
	cancelCtx, cancel := context.WithCancel(context.Background())
	cancel()
	cancelStore := &fakeBatchServiceStore{}
	svcCancel := NewServiceCatalogService(cancelStore)
	if _, err := svcCancel.ImportCSV(cancelCtx, actor, strings.NewReader(csvData)); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected context.Canceled, got %v", err)
	}
	if cancelStore.batchCalled {
		t.Fatalf("expected CreateBatch not to be called when ctx is already canceled")
	}
}
