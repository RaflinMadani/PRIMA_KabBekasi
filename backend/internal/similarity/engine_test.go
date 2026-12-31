package similarity

import (
	"encoding/csv"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTokenize_RemovesPunctuationAndGovernmentStopwords(t *testing.T) {
	input := "Sistem Informasi Aplikasi Layanan Digital Online Pemerintah Kabupaten Bekasi: Pengelolaan Perpustakaan & Koleksi Buku (Web-Based)!"
	got := Tokenize(input)

	// Kata generik pemerintahan & Bahasa Indonesia harus tersaring.
	forbidden := []string{"sistem", "informasi", "aplikasi", "layanan", "digital", "online", "pemerintah", "kabupaten", "bekasi", "pengelolaan", "web"}
	gotSet := make(map[string]bool, len(got))
	for _, tok := range got {
		gotSet[tok] = true
	}
	for _, f := range forbidden {
		if gotSet[f] {
			t.Errorf("stopword %q seharusnya disaring, hasil token: %v", f, got)
		}
	}

	// Kata substansi fungsi harus dipertahankan.
	expected := []string{"perpustakaan", "koleksi", "buku", "based"}
	for _, want := range expected {
		if !gotSet[want] {
			t.Errorf("token substansial %q hilang, hasil token: %v", want, got)
		}
	}
}

func TestComputePairs_TFIDFCosineAndJaccardScores(t *testing.T) {
	docs := []Document{
		{
			ID:          10,
			Name:        "Banpin",
			URL:         "https://banpin.bekasikab.go.id",
			Description: "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
			OPDName:     "Dinas Pendidikan",
		},
		{
			ID:          2,
			Name:        "Banpin",
			URL:         "http://banpin.bekasikab.go.id/",
			Description: "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
			OPDName:     "Dinas Kebudayaan, Pemuda dan Olahraga",
		},
		{
			ID:          5,
			Name:        "Aplikasi Elegan (Elektronik Logistik dan Peralatan)",
			URL:         "https://elegan.bpbd.bekasikab.go.id",
			Description: "Berfungsi sebagai sistem otomatisasi perpustakaan berbasis web untuk membantu mengelola koleksi bahan perpustakaan, layanan, dan administrasi secara efisien.",
			OPDName:     "BPBD",
		},
		{
			ID:          8,
			Name:        "SLiMS",
			URL:         "https://slims.bekasikab.go.id",
			Description: "Sistem otomatisasi perpustakaan berbasis web untuk membantu mengelola koleksi bahan perpustakaan, layanan, dan administrasi secara efisien.",
			OPDName:     "Dinas Arsip dan Perpustakaan",
		},
		{
			ID:          15,
			Name:        "SIMPAD",
			URL:         "https://simpad.bekasikab.go.id",
			Description: "Sarana Wajib Pajak mendaftarkan, membayar, dan melaporkan kewajiban pajak daerah secara online.",
			OPDName:     "Bapenda",
		},
	}

	pairs := ComputePairs(docs, DefaultThreshold)
	if len(pairs) < 2 {
		t.Fatalf("diharapkan minimal 2 pasangan mirip, dapat %d", len(pairs))
	}

	// Pastikan invariant service_a_id < service_b_id untuk semua pasangan.
	for _, p := range pairs {
		if p.ServiceAID >= p.ServiceBID {
			t.Fatalf("pelanggaran invariant service_a_id < service_b_id: %d >= %d", p.ServiceAID, p.ServiceBID)
		}
		if p.CosineScore < 0 || p.CosineScore > 1 || p.JaccardScore < 0 || p.JaccardScore > 1 || p.CombinedScore < 0 || p.CombinedScore > 1 {
			t.Fatalf("skor di luar rentang [0,1]: %+v", p)
		}
	}

	// Pasangan Banpin (ID 2 & 10): identik -> cosine=1, jaccard=1, combined=1, duplikat_entri.
	var banpinPair, copyPastePair *PairResult
	for i := range pairs {
		p := &pairs[i]
		if p.ServiceAID == 2 && p.ServiceBID == 10 {
			banpinPair = p
		}
		if p.ServiceAID == 5 && p.ServiceBID == 8 {
			copyPastePair = p
		}
		if p.ServiceAID == 15 || p.ServiceBID == 15 {
			t.Errorf("SIMPAD tidak seharusnya dipasangkan dengan layanan lain: %+v", p)
		}
	}

	if banpinPair == nil {
		t.Fatalf("pasangan Banpin (2, 10) tidak ditemukan")
	}
	if math.Abs(banpinPair.CosineScore-1.0) > 0.001 || math.Abs(banpinPair.JaccardScore-1.0) > 0.001 {
		t.Errorf("skor Banpin tidak 1.0: cosine=%.4f jaccard=%.4f", banpinPair.CosineScore, banpinPair.JaccardScore)
	}
	if !banpinPair.SameURL || banpinPair.Category != CategoryDuplikatEntri {
		t.Errorf("kategori Banpin = %q (sameURL=%v), want %q", banpinPair.Category, banpinPair.SameURL, CategoryDuplikatEntri)
	}

	if copyPastePair == nil {
		t.Fatalf("pasangan copy-paste Elegan (5) & SLiMS (8) tidak ditemukan")
	}
	if copyPastePair.DescriptionCosine < 0.95 {
		t.Errorf("DescriptionCosine Elegan vs SLiMS = %.4f, want >= 0.95", copyPastePair.DescriptionCosine)
	}
	if copyPastePair.Category != CategoryIndikasiCopyPaste {
		t.Errorf("kategori Elegan vs SLiMS = %q, want %q", copyPastePair.Category, CategoryIndikasiCopyPaste)
	}
	if len(copyPastePair.SharedKeywords) == 0 {
		t.Errorf("SharedKeywords seharusnya terisi sebagai bukti transparansi")
	}
}

func TestComputePairs_RealPemdigiCSVDataset(t *testing.T) {
	csvPath := filepath.Join("..", "..", "seed", "pemdigi_katalog.csv")
	f, err := os.Open(csvPath)
	if err != nil {
		t.Fatalf("gagal membuka dataset nyata %s: %v", csvPath, err)
	}
	defer f.Close()

	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		t.Fatalf("gagal membaca CSV: %v", err)
	}
	if len(rows) < 2 {
		t.Fatalf("CSV kosong")
	}

	docs := make([]Document, 0, len(rows)-1)
	byID := make(map[int64]Document, len(rows)-1)
	for i, row := range rows[1:] {
		if len(row) < 5 {
			continue
		}
		id := int64(i + 1)
		doc := Document{
			ID:          id,
			Name:        strings.TrimSpace(row[0]),
			Acronym:     strings.TrimSpace(row[1]),
			URL:         strings.TrimSpace(row[2]),
			Description: strings.TrimSpace(row[3]),
			OPDName:     strings.TrimSpace(row[4]),
		}
		docs = append(docs, doc)
		byID[id] = doc
	}

	pairs := ComputePairs(docs, DefaultThreshold)
	if len(pairs) == 0 {
		t.Fatalf("tidak ada pasangan mirip terdeteksi pada 101 layanan Pemdigi")
	}

	findPairByNames := func(substrA, substrB string) *PairResult {
		la, lb := strings.ToLower(substrA), strings.ToLower(substrB)
		for i := range pairs {
			na := strings.ToLower(byID[pairs[i].ServiceAID].Name)
			nb := strings.ToLower(byID[pairs[i].ServiceBID].Name)
			if (strings.Contains(na, la) && strings.Contains(nb, lb)) ||
				(strings.Contains(na, lb) && strings.Contains(nb, la)) {
				return &pairs[i]
			}
		}
		return nil
	}

	// 1. Banpin duplikat (Dinas Pendidikan) telah dihapus; hanya tersisa 1 entri Banpin (Disbudpora).
	banpin := findPairByNames("banpin", "banpin")
	if banpin != nil {
		t.Errorf("Banpin seharusnya tidak lagi terdeteksi duplikat, ditemukan pasangan: %+v", banpin)
	}

	// 2. Duplikat URL nyata: SIASN vs Sistem Informasi Aparatur Sipil Negara (SIASN)
	siasn := findPairByNames("aparatur sipil negara", "siasn")
	if siasn == nil || siasn.Category != CategoryDuplikatEntri || !siasn.SameURL {
		t.Errorf("SIASN duplikat URL tidak terdeteksi sebagai duplikat_entri: %+v", siasn)
	}

	// 3. Indikasi copy-paste deskripsi nyata: Dapobud / Elegan vs SLiMS / Inlislite
	eleganSlims := findPairByNames("elegan", "slims")
	if eleganSlims == nil || eleganSlims.Category != CategoryIndikasiCopyPaste {
		t.Errorf("Elegan vs SLiMS (copy-paste deskripsi perpustakaan) tidak terdeteksi: %+v", eleganSlims)
	}
	dapobudInlislite := findPairByNames("dapobud", "inlislite")
	if dapobudInlislite == nil || dapobudInlislite.Category != CategoryIndikasiCopyPaste {
		t.Errorf("Dapobud vs Inlislite (copy-paste deskripsi) tidak terdeteksi: %+v", dapobudInlislite)
	}

	// 4. Indikasi copy-paste / irisan tinggi: Sitangguh vs iBekasiKab
	sitangguh := findPairByNames("sitangguh", "ibekasikab")
	if sitangguh == nil {
		t.Errorf("Sitangguh vs iBekasiKab tidak terdeteksi")
	}

	// 5. Potensi irisan fungsi nyata: KIOSK GPP vs GPP, ATISISBADA vs SIMBAPE, SIM ANTUN vs SIMTUN GTK
	expectedOverlaps := [][2]string{
		{"kiosk gpp", "gpp"},
		{"atisisbada", "simbape"},
		{"sim antun", "simtun gtk"},
		{"geoportal", "satu peta"},
	}
	for _, ov := range expectedOverlaps {
		p := findPairByNames(ov[0], ov[1])
		if p == nil {
			t.Errorf("pasangan irisan fungsi nyata (%s vs %s) tidak terdeteksi", ov[0], ov[1])
		}
	}

	t.Logf("Total pasangan terdeteksi pada %d layanan Pemdigi: %d pasangan", len(docs), len(pairs))
	for i, p := range pairs {
		if i < 15 {
			t.Logf("  #%02d [%s] %s <-> %s | combined=%.4f cos=%.4f jac=%.4f descCos=%.4f sameURL=%v keywords=%v",
				i+1, p.Category, byID[p.ServiceAID].Name, byID[p.ServiceBID].Name,
				p.CombinedScore, p.CosineScore, p.JaccardScore, p.DescriptionCosine, p.SameURL, p.SharedKeywords)
		}
	}
}

func TestComputePairs_InvertedIndexPruningParallelAndSameURL(t *testing.T) {
	// Bangun >= 40 dokumen agar worker pool paralel (>32 docs) aktif, dengan pasangan URL identik
	// meski teks sama sekali berbeda (harus tetap tertangkap lewat urlPostings) dan dokumen disjoint (di-prune).
	docs := make([]Document, 0, 42)
	docs = append(docs,
		Document{
			ID:          1,
			Name:        "Alpha Portal",
			URL:         "https://same-endpoint.bekasikab.go.id/app",
			Description: "Pencatatan kearsipan dokumen pertanahan kecamatan.",
			OPDName:     "OPD A",
		},
		Document{
			ID:          2,
			Name:        "Beta Console",
			URL:         "http://same-endpoint.bekasikab.go.id/app/",
			Description: "Pemantauan cuaca meteorologi dan peringatan banjir.",
			OPDName:     "OPD B",
		},
	)
	for i := 3; i <= 42; i++ {
		docs = append(docs, Document{
			ID:          int64(i),
			Name:        "UnikNama" + string(rune('A'+(i%26))) + strings.Repeat("x", i%5+1),
			URL:         "https://unik-" + strings.Repeat("z", i%4+1) + ".bekasikab.go.id/" + string(rune('a'+(i%26))),
			Description: "KataKhusus" + strings.Repeat("q", i) + " tersendiri.",
			OPDName:     "OPD Unik",
		})
	}

	pairs := ComputePairs(docs, DefaultThreshold)
	foundSameURL := false
	for _, p := range pairs {
		if p.ServiceAID == 1 && p.ServiceBID == 2 {
			foundSameURL = true
			if !p.SameURL || p.Category != CategoryDuplikatEntri {
				t.Fatalf("pasangan URL sama seharusnya duplikat_entri: %+v", p)
			}
		}
	}
	if !foundSameURL {
		t.Fatalf("pasangan same-URL dengan token disjoint tidak tertangkap oleh urlPostings")
	}
}
