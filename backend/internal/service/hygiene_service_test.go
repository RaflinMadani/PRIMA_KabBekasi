package service

import (
	"context"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/monitor"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

type fakeHygieneStore struct {
	mu      sync.Mutex
	items   []hygiene.ServiceInput
	calls   atomic.Int32
	onFetch func()
}

func (f *fakeHygieneStore) ListActiveForAudit(_ context.Context) ([]hygiene.ServiceInput, error) {
	f.calls.Add(1)
	if f.onFetch != nil {
		f.onFetch()
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]hygiene.ServiceInput, len(f.items))
	copy(out, f.items)
	return out, nil
}

func TestHygieneService_OperatorOPDScoped(t *testing.T) {
	urlBanpin := "https://banpin.bekasikab.go.id"
	opdDisdik := "Dinas Pendidikan"
	pic := "Rahmat"
	contact := "0812-0001"

	store := &fakeHygieneStore{
		items: []hygiene.ServiceInput{
			{
				ID:              1,
				Name:            "Banpin",
				URL:             &urlBanpin,
				Description:     "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
				OPDName:         "Dinas Pendidikan",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
				PICName:         nil, // missing_pic
			},
			{
				ID:              2,
				Name:            "Banpin",
				URL:             &urlBanpin,
				Description:     "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
				OPDName:         "Dinas Kebudayaan, Pemuda dan Olahraga",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
				PICName:         &pic,
				PICContact:      &contact,
			},
		},
	}

	svc := NewHygieneService(store)
	operator := auth.Identity{UserID: 2, Role: auth.RoleOperatorOPD, OPDName: &opdDisdik}

	summary, err := svc.GetSummary(context.Background(), operator)
	if err != nil {
		t.Fatalf("GetSummary error: %v", err)
	}
	if summary.TotalServices != 1 || len(summary.OPDRankings) != 1 || summary.OPDRankings[0].OPDName != opdDisdik {
		t.Fatalf("ringkasan operator_opd tidak terbatasi dengan benar: %+v", summary)
	}
	if summary.IssueCounts.DuplicateURL != 1 || summary.IssueCounts.MissingPIC != 1 {
		t.Fatalf("temuan operator_opd tidak lengkap: %+v", summary.IssueCounts)
	}

	// Operator mencoba memfilter OPD lain harus tetap terkunci ke OPD miliknya sendiri.
	list, err := svc.ListIssues(context.Background(), operator, HygieneIssueFilter{
		OPDName: "Dinas Kebudayaan, Pemuda dan Olahraga",
		Page:    1,
		PerPage: 10,
	})
	if err != nil {
		t.Fatalf("ListIssues error: %v", err)
	}
	if len(list.Items) == 0 {
		t.Fatalf("diharapkan tetap mengembalikan isu milik OPD operator")
	}
	for _, it := range list.Items {
		if it.OPDName != opdDisdik {
			t.Fatalf("kebocoran data OPD lain pada operator_opd: %+v", it)
		}
	}
}

func TestHygieneService_InvalidIssueTypeFilter(t *testing.T) {
	svc := NewHygieneService(&fakeHygieneStore{})
	admin := auth.Identity{UserID: 1, Role: auth.RoleAdminKominfo}

	_, err := svc.ListIssues(context.Background(), admin, HygieneIssueFilter{IssueType: "tidak_valid"})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("diharapkan ErrValidation, dapat: %v", err)
	}
}

func TestHygieneService_CacheHitTTLAndSnapshotIsolation(t *testing.T) {
	urlA := "https://simpeg.bekasikab.go.id"
	store := &fakeHygieneStore{
		items: []hygiene.ServiceInput{
			{
				ID:              1,
				Name:            "SIMPEG",
				URL:             &urlA,
				Description:     "Sistem Informasi Manajemen Kepegawaian Daerah Kabupaten Bekasi.",
				OPDName:         "BKPSDM",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
			},
			{
				ID:              2,
				Name:            "SIMPEG",
				URL:             &urlA,
				Description:     "Duplikat Sistem Informasi Manajemen Kepegawaian Daerah Kabupaten Bekasi.",
				OPDName:         "Diskominfosantik",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
			},
		},
	}

	svc := NewHygieneService(store)
	now := time.Date(2026, 12, 31, 13, 0, 0, 0, time.UTC)
	var clockMu sync.Mutex
	svc.nowFn = func() time.Time {
		clockMu.Lock()
		defer clockMu.Unlock()
		return now
	}
	svc.SetCacheTTL(45 * time.Second)

	admin := auth.Identity{UserID: 1, Role: auth.RoleAdminKominfo}

	sum1, err := svc.GetSummary(context.Background(), admin)
	if err != nil {
		t.Fatalf("GetSummary pertama gagal: %v", err)
	}
	list1, err := svc.ListIssues(context.Background(), admin, HygieneIssueFilter{Page: 1, PerPage: 20})
	if err != nil {
		t.Fatalf("ListIssues pertama gagal: %v", err)
	}
	if got := store.calls.Load(); got != 1 {
		t.Fatalf("diharapkan hanya 1x query ke store selama cache aktif, dapat %d", got)
	}

	// Mutasi hasil slice di sisi pemanggil tidak boleh merusak snapshot cache internal.
	if len(sum1.OPDRankings) > 0 {
		sum1.OPDRankings[0].OPDName = "DIRUSAK"
	}
	if len(list1.Items) > 0 && len(list1.Items[0].RelatedServiceIDs) > 0 {
		list1.Items[0].RelatedServiceIDs[0] = 999999
	}

	sum2, err := svc.GetSummary(context.Background(), admin)
	if err != nil {
		t.Fatalf("GetSummary kedua gagal: %v", err)
	}
	for _, r := range sum2.OPDRankings {
		if r.OPDName == "DIRUSAK" {
			t.Fatal("mutasi slice OPDRankings bocor ke snapshot cache internal")
		}
	}
	list2, err := svc.ListIssues(context.Background(), admin, HygieneIssueFilter{Page: 1, PerPage: 20})
	if err != nil {
		t.Fatalf("ListIssues kedua gagal: %v", err)
	}
	for _, it := range list2.Items {
		for _, relID := range it.RelatedServiceIDs {
			if relID == 999999 {
				t.Fatal("mutasi slice RelatedServiceIDs bocor ke snapshot cache internal")
			}
		}
	}

	// Majukan waktu melewati TTL 45 detik -> harus menghitung ulang dari store.
	clockMu.Lock()
	now = now.Add(46 * time.Second)
	clockMu.Unlock()

	if _, err := svc.GetSummary(context.Background(), admin); err != nil {
		t.Fatalf("GetSummary pasca TTL gagal: %v", err)
	}
	if got := store.calls.Load(); got != 2 {
		t.Fatalf("diharapkan query ke-2 setelah TTL habis, dapat %d", got)
	}
}

func TestHygieneService_SingleflightAntiStampede(t *testing.T) {
	urlA := "https://portal.bekasikab.go.id"
	started := make(chan struct{})
	release := make(chan struct{})
	var once sync.Once

	store := &fakeHygieneStore{
		items: []hygiene.ServiceInput{
			{
				ID:              10,
				Name:            "Portal Resmi",
				URL:             &urlA,
				Description:     "Portal informasi publik resmi Pemerintah Kabupaten Bekasi.",
				OPDName:         "Diskominfosantik",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
			},
		},
		onFetch: func() {
			once.Do(func() { close(started) })
			<-release
		},
	}

	svc := NewHygieneService(store)
	admin := auth.Identity{UserID: 1, Role: auth.RoleAdminKominfo}

	const workers = 12
	var wg sync.WaitGroup
	errs := make(chan error, workers)

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			if idx%2 == 0 {
				_, err := svc.GetSummary(context.Background(), admin)
				errs <- err
			} else {
				_, err := svc.ListIssues(context.Background(), admin, HygieneIssueFilter{Page: 1, PerPage: 10})
				errs <- err
			}
		}(i)
	}

	<-started
	time.Sleep(15 * time.Millisecond)
	close(release)
	wg.Wait()
	close(errs)

	for err := range errs {
		if err != nil {
			t.Fatalf("panggilan paralel gagal: %v", err)
		}
	}
	if got := store.calls.Load(); got != 1 {
		t.Fatalf("anti-stampede singleflight gagal: diharapkan tepat 1 panggilan store, dapat %d", got)
	}
}

func TestHygieneService_InvalidationOnServiceAndMonitoringMutations(t *testing.T) {
	urlA := "https://layanan-a.bekasikab.go.id"
	hygieneStore := &fakeHygieneStore{
		items: []hygiene.ServiceInput{
			{
				ID:              1,
				Name:            "Layanan A",
				URL:             &urlA,
				Description:     "Deskripsi lengkap layanan digital Pemerintah Kabupaten Bekasi.",
				OPDName:         "Diskominfosantik",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
			},
		},
	}

	hygieneSvc := NewHygieneService(hygieneStore)
	admin := auth.Identity{UserID: 1, Role: auth.RoleAdminKominfo}

	// Hangatkan cache
	if _, err := hygieneSvc.GetSummary(context.Background(), admin); err != nil {
		t.Fatalf("GetSummary awal gagal: %v", err)
	}
	if got := hygieneStore.calls.Load(); got != 1 {
		t.Fatalf("diharapkan calls=1, dapat %d", got)
	}

	// 1. Mutasi lewat ServiceCatalogService (Create & ImportCSV) harus menginvalidasi cache Hygiene.
	svcCatalog := NewServiceCatalogService(&fakeServiceStore{})
	svcCatalog.SetCacheInvalidator(hygieneSvc)

	_, err := svcCatalog.Create(context.Background(), admin, ServicePayload{
		Name:        "Layanan Baru",
		OPDName:     "Diskominfosantik",
		Description: "Layanan baru untuk menguji invalidasi cache hygiene.",
	})
	if err != nil {
		t.Fatalf("Create service gagal: %v", err)
	}
	if _, err := hygieneSvc.GetSummary(context.Background(), admin); err != nil {
		t.Fatalf("GetSummary pasca Create gagal: %v", err)
	}
	if got := hygieneStore.calls.Load(); got != 2 {
		t.Fatalf("cache tidak ter-invalidasi pasca Create: calls=%d, ingin 2", got)
	}

	csvData := "name,opd_name,url\nLayanan CSV,Diskominfosantik,https://csv.bekasikab.go.id\n"
	if _, err := svcCatalog.ImportCSV(context.Background(), admin, strings.NewReader(csvData)); err != nil {
		t.Fatalf("ImportCSV gagal: %v", err)
	}
	if _, err := hygieneSvc.GetSummary(context.Background(), admin); err != nil {
		t.Fatalf("GetSummary pasca ImportCSV gagal: %v", err)
	}
	if got := hygieneStore.calls.Load(); got != 3 {
		t.Fatalf("cache tidak ter-invalidasi pasca ImportCSV: calls=%d, ingin 3", got)
	}

	// 2. Mutasi lewat MonitoringService (CheckOne) harus menginvalidasi cache Hygiene.
	hcStore := &fakeHealthCheckStore{}
	lookup := &fakeServiceLookup{
		items: map[int64]repository.ServiceRecord{
			1: {ID: 1, Name: "Layanan A", OPDName: "Diskominfosantik", URL: &urlA},
		},
	}
	checker := &mapStubChecker{
		results: map[string]monitor.CheckResult{
			urlA: {Status: monitor.StatusUp},
		},
	}
	monSvc := NewMonitoringService(hcStore, lookup, checker, 2, nil)
	monSvc.SetCacheInvalidator(hygieneSvc)

	if _, err := monSvc.CheckOne(context.Background(), admin, 1); err != nil {
		t.Fatalf("CheckOne gagal: %v", err)
	}
	if _, err := hygieneSvc.GetSummary(context.Background(), admin); err != nil {
		t.Fatalf("GetSummary pasca CheckOne gagal: %v", err)
	}
	if got := hygieneStore.calls.Load(); got != 4 {
		t.Fatalf("cache tidak ter-invalidasi pasca CheckOne: calls=%d, ingin 4", got)
	}
}
