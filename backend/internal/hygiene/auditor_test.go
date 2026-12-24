package hygiene

import (
	"testing"
)

func strPtr(s string) *string { return &s }
func intPtr(i int) *int       { return &i }

func TestNormalizeURL(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want string
	}{
		{
			name: "strip https and trailing slash",
			in:   "https://Banpin.BekasiKab.go.id/",
			want: "banpin.bekasikab.go.id",
		},
		{
			name: "http and https normalize identically",
			in:   "http://banpin.bekasikab.go.id///",
			want: "banpin.bekasikab.go.id",
		},
		{
			name: "strip default ports",
			in:   "https://simpad.bekasikab.go.id:443/portal/",
			want: "simpad.bekasikab.go.id/portal",
		},
		{
			name: "preserve non-default port and query",
			in:   "HTTP://Example.go.id:8080/App/?Tab=1",
			want: "example.go.id:8080/app?tab=1",
		},
		{
			name: "empty string",
			in:   "   ",
			want: "",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := NormalizeURL(tc.in); got != tc.want {
				t.Fatalf("NormalizeURL(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func TestIsValidWebURL(t *testing.T) {
	valid := []string{
		"https://banpin.bekasikab.go.id",
		"http://simpad.bekasikab.go.id/login",
		"https://ppid.bekasikab.go.id/ppidmenyala?page=1",
	}
	for _, u := range valid {
		if !IsValidWebURL(u) {
			t.Errorf("IsValidWebURL(%q) = false, want true", u)
		}
	}

	invalid := []string{
		"",
		"   ",
		"banpin.bekasikab.go.id",
		"ftp://files.bekasikab.go.id",
		"https://localhost/test",
		"https://invalid domain.go.id",
		"https://",
	}
	for _, u := range invalid {
		if IsValidWebURL(u) {
			t.Errorf("IsValidWebURL(%q) = true, want false", u)
		}
	}
}

func TestAudit_AllDetectionRules(t *testing.T) {
	services := []ServiceInput{
		{
			// 1: layanan bersih sempurna -> skor 100
			ID:               1,
			Name:             "SIPKALI",
			URL:              strPtr("https://sipkali.bekasikab.go.id"),
			Description:      "Penyedia informasi produksi perikanan Kabupaten Bekasi, data UKM perikanan, dan uji kualitas air.",
			OPDName:          "Dinas Perikanan",
			Ownership:        "lokal_pemkab",
			LifecycleStatus:  "aktif",
			PICName:          strPtr("Yusuf Maulana"),
			PICContact:       strPtr("0812-8900-0038"),
			LastHealthStatus: strPtr("up"),
			LatestPageTitle:  strPtr("SIPKALI - Informasi Produksi Perikanan Kabupaten Bekasi"),
		},
		{
			// 2: duplicate URL (beda skema & trailing slash) + duplicate name + missing PIC
			ID:               2,
			Name:             "Banpin",
			URL:              strPtr("https://banpin.bekasikab.go.id/"),
			Description:      "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
			OPDName:          "Dinas Pendidikan",
			Ownership:        "lokal_pemkab",
			LifecycleStatus:  "perlu_evaluasi",
			PICName:          nil,
			PICContact:       nil,
			LastHealthStatus: strPtr("up"),
		},
		{
			// 3: duplicate URL (http tanpa trailing slash) + duplicate name (spasi & kapital berbeda)
			ID:               3,
			Name:             "  BANPIN  ",
			URL:              strPtr("http://BANPIN.bekasikab.go.id"),
			Description:      "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
			OPDName:          "Dinas Kebudayaan, Pemuda dan Olahraga",
			Ownership:        "lokal_pemkab",
			LifecycleStatus:  "perlu_evaluasi",
			PICName:          strPtr("M. Iqbal"),
			PICContact:       strPtr("0812-8900-0020"),
			LastHealthStatus: strPtr("up"),
		},
		{
			// 4: missing URL (non_web) + short description + missing pic_contact
			ID:               4,
			Name:             "Ekir",
			URL:              nil,
			Description:      "Uji berkala kendaraan.", // 22 karakter < 30
			OPDName:          "Dinas Perhubungan",
			Ownership:        "non_web",
			LifecycleStatus:  "aktif",
			PICName:          strPtr("Bambang Sutrisno"),
			PICContact:       nil,
			LastHealthStatus: nil,
		},
		{
			// 5: dead_url (down) + empty description
			ID:               5,
			Name:             "Portal Lama",
			URL:              strPtr("https://lama.bekasikab.go.id"),
			Description:      "   ",
			OPDName:          "Dinas Perhubungan",
			Ownership:        "lokal_pemkab",
			LifecycleStatus:  "perlu_evaluasi",
			PICName:          strPtr("Bambang Sutrisno"),
			PICContact:       strPtr("0812-8900-0033"),
			LastHealthStatus: strPtr("down"),
			LatestHTTPStatus: intPtr(503),
			LatestErrorMsg:   strPtr("service unavailable"),
		},
		{
			// 6: metadata_mismatch (page title default server / konten tak relevan)
			ID:               6,
			Name:             "Simpum",
			URL:              strPtr("https://simpum.bekasikab.go.id"),
			Description:      "Platform digital layanan terintegrasi bagi pelaku usaha mikro Kabupaten Bekasi.",
			OPDName:          "Dinas Koperasi dan UKM",
			Ownership:        "lokal_pemkab",
			LifecycleStatus:  "aktif",
			PICName:          strPtr("Siti Nurhaliza"),
			PICContact:       strPtr("0812-8900-0015"),
			LastHealthStatus: strPtr("up"),
			LatestPageTitle:  strPtr("Welcome to nginx!"),
		},
		{
			// 7: metadata_mismatch karena judul halaman sama sekali tak cocok dengan katalog
			ID:               7,
			Name:             "Sitangguh",
			URL:              strPtr("https://sitangguh.bekasikab.go.id"),
			Description:      "Sistem informasi kebencanaan dan logistik darurat BPBD Kabupaten Bekasi.",
			OPDName:          "BPBD",
			Ownership:        "lokal_pemkab",
			LifecycleStatus:  "aktif",
			PICName:          strPtr("Dodi"),
			PICContact:       strPtr("0812-0000-0007"),
			LastHealthStatus: strPtr("up"),
			LatestPageTitle:  strPtr("Toko Sepatu Olahraga Murah Jakarta"),
		},
		{
			// 8: invalid URL format + dead_url (error)
			ID:               8,
			Name:             "App Rusak",
			URL:              strPtr("not-a-valid-url"),
			Description:      "Aplikasi internal untuk keperluan uji validasi format alamat URL katalog.",
			OPDName:          "BPBD",
			Ownership:        "lokal_pemkab",
			LifecycleStatus:  "aktif",
			PICName:          strPtr("Dodi"),
			PICContact:       strPtr("0812-0000-0007"),
			LastHealthStatus: strPtr("error"),
		},
	}

	res := Audit(services, "")

	if res.Summary.TotalServices != 8 {
		t.Fatalf("TotalServices = %d, want 8", res.Summary.TotalServices)
	}
	if res.Summary.CleanServices != 1 {
		t.Fatalf("CleanServices = %d, want 1", res.Summary.CleanServices)
	}
	if res.Summary.AffectedServices != 7 {
		t.Fatalf("AffectedServices = %d, want 7", res.Summary.AffectedServices)
	}

	c := res.Summary.IssueCounts
	if c.MissingOrInvalidURL != 2 {
		t.Errorf("MissingOrInvalidURL = %d, want 2", c.MissingOrInvalidURL)
	}
	if c.DuplicateURL != 2 {
		t.Errorf("DuplicateURL = %d, want 2", c.DuplicateURL)
	}
	if c.DuplicateName != 2 {
		t.Errorf("DuplicateName = %d, want 2", c.DuplicateName)
	}
	if c.MissingPIC != 2 {
		t.Errorf("MissingPIC = %d, want 2", c.MissingPIC)
	}
	if c.ShortOrMissingDescription != 2 {
		t.Errorf("ShortOrMissingDescription = %d, want 2", c.ShortOrMissingDescription)
	}
	if c.DeadURL != 2 {
		t.Errorf("DeadURL = %d, want 2", c.DeadURL)
	}
	if c.MetadataMismatch != 2 {
		t.Errorf("MetadataMismatch = %d, want 2", c.MetadataMismatch)
	}

	// Skor harus berada pada rentang [0, 100] dan peringkat #1 adalah Dinas Perikanan (skor 100).
	if res.Summary.HygieneScore <= 0 || res.Summary.HygieneScore >= 100 {
		t.Errorf("HygieneScore = %.1f, diharapkan antara 0 dan 100", res.Summary.HygieneScore)
	}
	if len(res.Summary.OPDRankings) == 0 || res.Summary.OPDRankings[0].OPDName != "Dinas Perikanan" || res.Summary.OPDRankings[0].HygieneScore != 100 {
		t.Errorf("Peringkat #1 OPD = %+v, diharapkan Dinas Perikanan skor 100", res.Summary.OPDRankings[0])
	}
}

func TestAudit_OperatorOPDScopePreservesCrossOPDDuplicates(t *testing.T) {
	services := []ServiceInput{
		{
			ID:              1,
			Name:            "Banpin",
			URL:             strPtr("https://banpin.bekasikab.go.id"),
			Description:     "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
			OPDName:         "Dinas Pendidikan",
			Ownership:       "lokal_pemkab",
			LifecycleStatus: "aktif",
			PICName:         strPtr("Rahmat"),
			PICContact:      strPtr("0812-1111"),
		},
		{
			ID:              2,
			Name:            "Banpin",
			URL:             strPtr("http://banpin.bekasikab.go.id/"),
			Description:     "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
			OPDName:         "Dinas Kebudayaan, Pemuda dan Olahraga",
			Ownership:       "lokal_pemkab",
			LifecycleStatus: "aktif",
			PICName:         strPtr("Iqbal"),
			PICContact:      strPtr("0812-2222"),
		},
	}

	res := Audit(services, "Dinas Pendidikan")
	if res.Summary.TotalServices != 1 {
		t.Fatalf("TotalServices = %d, want 1", res.Summary.TotalServices)
	}
	if res.Summary.IssueCounts.DuplicateURL != 1 || res.Summary.IssueCounts.DuplicateName != 1 {
		t.Fatalf("Duplikat lintas OPD harus tetap terdeteksi: %+v", res.Summary.IssueCounts)
	}
	if len(res.Summary.OPDRankings) != 1 || res.Summary.OPDRankings[0].OPDName != "Dinas Pendidikan" {
		t.Fatalf("OPDRankings harus dibatasi ke Dinas Pendidikan: %+v", res.Summary.OPDRankings)
	}
	if res.Summary.ScopedOPD == nil || *res.Summary.ScopedOPD != "Dinas Pendidikan" {
		t.Fatalf("ScopedOPD tidak sesuai: %v", res.Summary.ScopedOPD)
	}
}
