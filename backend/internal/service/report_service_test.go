package service

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

type fakeServiceExportStore struct {
	records    []repository.ServiceRecord
	lastFilter repository.ServiceFilter
}

func (f *fakeServiceExportStore) ListAllForExport(_ context.Context, filter repository.ServiceFilter) ([]repository.ServiceRecord, error) {
	f.lastFilter = filter
	return f.records, nil
}

type fakeSimilarityExportStore struct {
	records    []repository.SimilarityPairRecord
	lastFilter repository.SimilarityPairFilter
}

func (f *fakeSimilarityExportStore) ListAllPairsForExport(_ context.Context, filter repository.SimilarityPairFilter) ([]repository.SimilarityPairRecord, error) {
	f.lastFilter = filter
	return f.records, nil
}

type fakeTicketExportStore struct {
	records        []repository.TicketRecord
	summary        repository.TicketSummary
	lastFilter     repository.TicketFilter
	lastSummaryOPD string
}

func (f *fakeTicketExportStore) ListAllForExport(_ context.Context, filter repository.TicketFilter) ([]repository.TicketRecord, error) {
	f.lastFilter = filter
	return f.records, nil
}

func (f *fakeTicketExportStore) GetSummary(_ context.Context, scopedOPD string) (repository.TicketSummary, error) {
	f.lastSummaryOPD = scopedOPD
	return f.summary, nil
}

func TestReportService_ExportCSVFormatAndBOM(t *testing.T) {
	checkedAt := time.Date(2026, 4, 15, 3, 30, 0, 0, time.UTC) // 10:30:00 WIB
	urlStr := "https://ppdb.bekasikab.go.id"
	statusUp := "up"
	httpCode := 200
	latency := 145
	sslExpired := -3
	pic := "=HYPERLINK(\"http://evil\")"

	svcStore := &fakeServiceExportStore{
		records: []repository.ServiceRecord{
			{
				ID:                   1,
				Name:                 "PPDB Online",
				URL:                  &urlStr,
				OPDName:              "Dinas Pendidikan",
				Category:             "layanan_publik",
				Ownership:            "lokal_pemkab",
				AccessScope:          "publik",
				LifecycleStatus:      "aktif",
				PICName:              &pic,
				MonitoringEnabled:    true,
				LastHealthStatus:     &statusUp,
				LastHTTPStatus:       &httpCode,
				LastLatencyMs:        &latency,
				LastSSLDaysRemaining: &sslExpired,
				LastAnomalyCount:     0,
				LastCheckedAt:        &checkedAt,
			},
		},
	}

	simNote := "Konfirmasi duplikat"
	reviewer := "Admin Kominfo"
	simStore := &fakeSimilarityExportStore{
		records: []repository.SimilarityPairRecord{
			{
				ID:                7,
				ServiceA:          repository.SimilarityServiceSnapshot{ID: 1, Name: "Banpin", OPDName: "Dinas Pendidikan", URL: &urlStr},
				ServiceB:          repository.SimilarityServiceSnapshot{ID: 2, Name: "Banpin v2", OPDName: "Disbudpora", URL: &urlStr},
				CombinedScore:     0.9525,
				CosineScore:       0.94,
				JaccardScore:      0.88,
				DescriptionCosine: 0.96,
				SameURL:           true,
				Category:          "duplikat_entri",
				SharedKeywords:    []string{"bantuan", "pendidikan"},
				ReviewStatus:      "duplikat_dikonfirmasi",
				ReviewNote:        &simNote,
				ReviewedByName:    &reviewer,
				ReviewedAt:        &checkedAt,
				ComputedAt:        checkedAt,
			},
		},
	}

	resNote := "Sudah diperbaiki"
	tktStore := &fakeTicketExportStore{
		records: []repository.TicketRecord{
			{
				ID:               5,
				TicketCode:       "INC-2026-0005",
				Title:            "Indikasi Defacement",
				ServiceName:      "PPDB Online",
				OPDName:          "Dinas Pendidikan",
				Category:         TicketCategoryContentAnomaly,
				Source:           TicketSourceHealthCheck,
				Priority:         TicketPriorityCritical,
				Status:           TicketStatusResolved,
				EscalationTarget: EscalationBekasikabCSIRT,
				EscalatedCSIRT:   true,
				ReporterName:     "Admin Kominfo",
				ResolutionNote:   &resNote,
				CreatedAt:        checkedAt,
				EscalatedAt:      &checkedAt,
				ResolvedAt:       &checkedAt,
			},
		},
	}

	reportSvc := NewReportService(svcStore, simStore, tktStore)
	reportSvc.nowFn = func() time.Time { return checkedAt }

	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	csirt := auth.Identity{UserID: 2, Username: "csirt", Role: auth.RoleTimCSIRT}
	disdik := "Dinas Pendidikan"
	opDisdik := auth.Identity{UserID: 3, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &disdik}

	// 1. Uji services.csv: UTF-8 BOM, header, angka SSL negatif tidak rusak, & formula injection dinetralkan.
	svcCSV, err := reportSvc.ExportServicesCSV(context.Background(), opDisdik, repository.ServiceFilter{OPDName: "Dinas Kesehatan"})
	if err != nil {
		t.Fatalf("ExportServicesCSV gagal: %v", err)
	}
	if svcStore.lastFilter.OPDName != disdik {
		t.Fatalf("operator_opd seharusnya dipaksa ke OPD %q, dapat %q", disdik, svcStore.lastFilter.OPDName)
	}
	if svcCSV.Filename != "prima-services-20260415.csv" {
		t.Fatalf("nama file services.csv tidak sesuai: %q", svcCSV.Filename)
	}
	if !bytes.HasPrefix(svcCSV.Data, utf8BOM) {
		t.Fatalf("keluaran services.csv wajib diawali UTF-8 BOM (EF BB BF)")
	}
	records, err := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(svcCSV.Data, utf8BOM))).ReadAll()
	if err != nil {
		t.Fatalf("gagal parse services.csv: %v", err)
	}
	if len(records) != 2 || len(records[0]) != 18 {
		t.Fatalf("jumlah baris/kolom services.csv tidak sesuai: rows=%d cols=%d", len(records), len(records[0]))
	}
	// Kolom PIC (index 9) wajib diawali apostrof untuk mencegah formula Excel.
	if records[1][9] != "'"+pic {
		t.Fatalf("formula injection pada PIC tidak dinetralkan: %q", records[1][9])
	}
	// Kolom Sisa SSL (index 15) harus tetap '-3' (angka negatif valid).
	if records[1][15] != "-3" {
		t.Fatalf("sisa SSL negatif seharusnya '-3', dapat %q", records[1][15])
	}
	// Kolom Waktu Cek Terakhir (index 17) harus berformat WIB.
	if records[1][17] != "2026-04-15 10:30:00 WIB" {
		t.Fatalf("waktu WIB tidak sesuai: %q", records[1][17])
	}

	// 2. Uji similarity.csv: ditolak untuk operator_opd, diizinkan untuk tim_csirt & admin_kominfo.
	if _, err := reportSvc.ExportSimilarityCSV(context.Background(), opDisdik, repository.SimilarityPairFilter{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("operator_opd seharusnya ErrForbidden pada similarity.csv, dapat %v", err)
	}
	simCSV, err := reportSvc.ExportSimilarityCSV(context.Background(), csirt, repository.SimilarityPairFilter{})
	if err != nil {
		t.Fatalf("ExportSimilarityCSV oleh tim_csirt gagal: %v", err)
	}
	if !bytes.HasPrefix(simCSV.Data, utf8BOM) {
		t.Fatalf("keluaran similarity.csv wajib diawali UTF-8 BOM")
	}
	simRows, err := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(simCSV.Data, utf8BOM))).ReadAll()
	if err != nil {
		t.Fatalf("gagal parse similarity.csv: %v", err)
	}
	if len(simRows) != 2 || simRows[1][7] != "95.25" || simRows[1][13] != "bantuan; pendidikan" {
		t.Fatalf("isi baris similarity.csv tidak sesuai: %+v", simRows)
	}

	// 3. Uji tickets.csv: UTF-8 BOM, kolom eskalasi CSIRT, & cakupan OPD untuk operator_opd.
	tktCSV, err := reportSvc.ExportTicketsCSV(context.Background(), opDisdik, repository.TicketFilter{OPDName: "Dinas Kesehatan"})
	if err != nil {
		t.Fatalf("ExportTicketsCSV gagal: %v", err)
	}
	if tktStore.lastFilter.ScopedOPD != disdik {
		t.Fatalf("ScopedOPD tickets.csv seharusnya %q, dapat %q", disdik, tktStore.lastFilter.ScopedOPD)
	}
	if !bytes.HasPrefix(tktCSV.Data, utf8BOM) {
		t.Fatalf("keluaran tickets.csv wajib diawali UTF-8 BOM")
	}
	tktRows, err := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(tktCSV.Data, utf8BOM))).ReadAll()
	if err != nil {
		t.Fatalf("gagal parse tickets.csv: %v", err)
	}
	if len(tktRows) != 2 || tktRows[1][0] != "INC-2026-0005" || tktRows[1][9] != "Ya" {
		t.Fatalf("isi baris tickets.csv tidak sesuai: %+v", tktRows)
	}

	// Pastikan admin tidak dibatasi ScopedOPD.
	if _, err := reportSvc.ExportTicketsCSV(context.Background(), admin, repository.TicketFilter{}); err != nil {
		t.Fatalf("ExportTicketsCSV oleh admin gagal: %v", err)
	}
	if tktStore.lastFilter.ScopedOPD != "" {
		t.Fatalf("admin seharusnya memiliki ScopedOPD kosong, dapat %q", tktStore.lastFilter.ScopedOPD)
	}
}

func TestSanitizeCSVText(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want string
	}{
		{name: "empty", in: "", want: ""},
		{name: "normal text", in: "Dinas Pendidikan", want: "Dinas Pendidikan"},
		{name: "newlines replaced", in: "baris1\r\nbaris2\nbaris3\rbaris4", want: "baris1 baris2 baris3 baris4"},
		{name: "leading equals", in: "=SUM(A1:A2)", want: "'=SUM(A1:A2)"},
		{name: "leading plus", in: "+cmd|' /C calc'!A0", want: "'+cmd|' /C calc'!A0"},
		{name: "leading at", in: "@foo", want: "'@foo"},
		{name: "leading tab", in: "\tfoo", want: "'\tfoo"},
		{name: "leading minus non-numeric", in: "-cmd", want: "'-cmd"},
		{name: "negative integer preserved", in: "-3", want: "-3"},
		{name: "negative multi-digit preserved", in: "-120", want: "-120"},
		{name: "space then equals", in: " =SUM(A1:A2)", want: "' =SUM(A1:A2)"},
		{name: "multiple spaces then plus", in: "  +cmd", want: "'  +cmd"},
		{name: "space then at", in: " @foo", want: "' @foo"},
		{name: "space then tab", in: " \t=1+1", want: "' \t=1+1"},
		{name: "space then minus non-numeric", in: " -cmd", want: "' -cmd"},
		{name: "space then negative integer preserved", in: " -3", want: " -3"},
		{name: "single minus preserved", in: "-", want: "-"},
		{name: "whitespace only preserved", in: "   ", want: "   "},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := sanitizeCSVText(tc.in); got != tc.want {
				t.Errorf("sanitizeCSVText(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func TestReportService_ExportTicketsJSON(t *testing.T) {
	now := time.Date(2026, 5, 1, 8, 0, 0, 0, time.UTC)
	// Simulasikan 125 tiket lintas semua status (> batas paginasi 100 baris).
	records := make([]repository.TicketRecord, 0, 125)
	statuses := []string{TicketStatusOpen, TicketStatusInProgress, TicketStatusResolved, TicketStatusClosed}
	for i := 0; i < 125; i++ {
		records = append(records, repository.TicketRecord{
			ID:               int64(i + 1),
			TicketCode:       "INC-2026-0001",
			Title:            "Insiden Uji",
			ServiceName:      "PPDB Online",
			OPDName:          "Dinas Pendidikan",
			Category:         TicketCategoryDowntime,
			Source:           TicketSourceManual,
			Priority:         TicketPriorityMedium,
			Status:           statuses[i%len(statuses)],
			EscalationTarget: EscalationPICOPD,
			CreatedAt:        now,
		})
	}

	tktStore := &fakeTicketExportStore{
		records: records,
		summary: repository.TicketSummary{
			Total:                125,
			Open:                 32,
			InProgress:           31,
			Active:               63,
			Resolved:             31,
			Closed:               31,
			EscalatedCSIRTActive: 2,
			EscalatedCSIRTTotal:  5,
		},
	}
	reportSvc := NewReportService(&fakeServiceExportStore{}, &fakeSimilarityExportStore{}, tktStore)

	disdik := "Dinas Pendidikan"
	opDisdik := auth.Identity{UserID: 3, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &disdik}

	res, err := reportSvc.ExportTicketsJSON(context.Background(), opDisdik, repository.TicketFilter{OPDName: "Dinas Kesehatan"})
	if err != nil {
		t.Fatalf("ExportTicketsJSON gagal: %v", err)
	}
	if len(res.Items) != 125 || res.Meta.Total != 125 {
		t.Fatalf("harus mengembalikan seluruh 125 tiket tanpa batas 100 baris, dapat len=%d total=%d", len(res.Items), res.Meta.Total)
	}
	if tktStore.lastFilter.ScopedOPD != disdik || tktStore.lastSummaryOPD != disdik {
		t.Fatalf("ScopedOPD tidak konsisten: filter=%q summary=%q", tktStore.lastFilter.ScopedOPD, tktStore.lastSummaryOPD)
	}
	if res.Meta.ScopedOPD == nil || *res.Meta.ScopedOPD != disdik {
		t.Fatalf("meta.scoped_opd seharusnya %q, dapat %v", disdik, res.Meta.ScopedOPD)
	}
	if res.Meta.Summary.Resolved != 31 || res.Meta.Summary.Closed != 31 || res.Meta.Summary.EscalatedCSIRTTotal != 5 {
		t.Fatalf("meta.summary tidak lengkap: %+v", res.Meta.Summary)
	}
}

func TestReportService_StreamCSVBeforeWriteAndErrorSafety(t *testing.T) {
	now := time.Date(2026, 4, 15, 3, 30, 0, 0, time.UTC)
	pic := "+cmd|' /C calc'!A0"
	svcStore := &fakeServiceExportStore{
		records: []repository.ServiceRecord{
			{
				ID:              1,
				Name:            "Layanan Uji",
				OPDName:         "Diskominfosantik",
				Category:        "layanan_publik",
				Ownership:       "lokal_pemkab",
				AccessScope:     "publik",
				LifecycleStatus: "aktif",
				PICName:         &pic,
			},
		},
	}
	reportSvc := NewReportService(svcStore, &fakeSimilarityExportStore{}, &fakeTicketExportStore{})
	reportSvc.nowFn = func() time.Time { return now }

	admin := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}
	disdik := "Dinas Pendidikan"
	opDisdik := auth.Identity{UserID: 3, Username: "op_disdik", Role: auth.RoleOperatorOPD, OPDName: &disdik}

	// 1. Streaming sukses memanggil beforeWrite sebelum menulis UTF-8 BOM & baris tersanitasi.
	var out bytes.Buffer
	var gotFilename string
	beforeCalled := false
	err := reportSvc.StreamServicesCSV(context.Background(), admin, repository.ServiceFilter{}, &out, func(fn string) {
		if out.Len() != 0 {
			t.Fatal("beforeWrite harus dipanggil sebelum byte apa pun ditulis ke io.Writer")
		}
		beforeCalled = true
		gotFilename = fn
	})
	if err != nil {
		t.Fatalf("StreamServicesCSV gagal: %v", err)
	}
	if !beforeCalled || gotFilename != "prima-services-20260415.csv" {
		t.Fatalf("beforeWrite/filename tidak sesuai: called=%v fn=%q", beforeCalled, gotFilename)
	}
	if !bytes.HasPrefix(out.Bytes(), utf8BOM) {
		t.Fatal("stream CSV wajib diawali UTF-8 BOM")
	}
	rows, err := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(out.Bytes(), utf8BOM))).ReadAll()
	if err != nil || len(rows) != 2 || rows[1][9] != "'"+pic {
		t.Fatalf("isi stream CSV tidak sesuai atau sanitasi gagal: err=%v rows=%+v", err, rows)
	}

	// 2. Error RBAC pada StreamSimilarityCSV tidak boleh memanggil beforeWrite atau menulis byte apa pun.
	out.Reset()
	beforeCalled = false
	err = reportSvc.StreamSimilarityCSV(context.Background(), opDisdik, repository.SimilarityPairFilter{}, &out, func(string) {
		beforeCalled = true
	})
	if !errors.Is(err, ErrForbidden) || beforeCalled || out.Len() != 0 {
		t.Fatalf("error RBAC harus berhenti sebelum beforeWrite: err=%v beforeCalled=%v bytes=%d", err, beforeCalled, out.Len())
	}
}
