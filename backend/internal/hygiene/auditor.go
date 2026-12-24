// Package hygiene mengimplementasikan engine audit deterministik Data Hygiene (Pilar 2)
// terhadap katalog layanan digital dan hasil pengecekan kesehatan terakhir.
package hygiene

import (
	"fmt"
	"math"
	"net/url"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Konstanta jenis isu Data Hygiene.
const (
	IssueMissingOrInvalidURL    = "missing_or_invalid_url"
	IssueDuplicateURL           = "duplicate_url"
	IssueDuplicateName          = "duplicate_name"
	IssueMissingPIC             = "missing_pic"
	IssueShortOrMissingDesc     = "short_or_missing_description"
	IssueDeadURL                = "dead_url"
	IssueMetadataMismatch       = "metadata_mismatch"
)

// Konstanta tingkat keparahan isu.
const (
	SeverityHigh   = "high"
	SeverityMedium = "medium"
	SeverityLow    = "low"
)

// MinDescriptionRunes adalah batas minimal panjang deskripsi katalog yang memadai.
const MinDescriptionRunes = 30

// ValidIssueTypes daftar seluruh jenis isu yang didukung untuk validasi filter API.
var ValidIssueTypes = map[string]bool{
	IssueMissingOrInvalidURL: true,
	IssueDuplicateURL:        true,
	IssueDuplicateName:       true,
	IssueMissingPIC:          true,
	IssueShortOrMissingDesc:  true,
	IssueDeadURL:             true,
	IssueMetadataMismatch:    true,
}

// ServiceInput adalah data layanan aktif beserta ringkasan health check terakhir untuk diaudit.
type ServiceInput struct {
	ID                int64
	Name              string
	Acronym           *string
	URL               *string
	Description       string
	OPDName           string
	Ownership         string
	LifecycleStatus   string
	PICName           *string
	PICContact        *string
	LastHealthStatus  *string
	LatestPageTitle   *string
	LatestHTTPStatus  *int
	LatestErrorMsg    *string
}

// Issue merepresentasikan satu temuan kebersihan data pada sebuah layanan.
type Issue struct {
	ID                string  `json:"id"`
	ServiceID         int64   `json:"service_id"`
	ServiceName       string  `json:"service_name"`
	Acronym           *string `json:"acronym"`
	OPDName           string  `json:"opd_name"`
	URL               *string `json:"url"`
	LifecycleStatus   string  `json:"lifecycle_status"`
	LastHealthStatus  *string `json:"last_health_status"`
	IssueType         string  `json:"issue_type"`
	Severity          string  `json:"severity"`
	Title             string  `json:"title"`
	Detail            string  `json:"detail"`
	RelatedServiceIDs []int64 `json:"related_service_ids"`
	ServiceScore      int     `json:"service_score"`
}

// IssueCounts menyimpan jumlah temuan untuk setiap jenis isu.
type IssueCounts struct {
	MissingOrInvalidURL       int `json:"missing_or_invalid_url"`
	DuplicateURL              int `json:"duplicate_url"`
	DuplicateName             int `json:"duplicate_name"`
	MissingPIC                int `json:"missing_pic"`
	ShortOrMissingDescription int `json:"short_or_missing_description"`
	DeadURL                   int `json:"dead_url"`
	MetadataMismatch          int `json:"metadata_mismatch"`
}

// OPDRanking menyimpan rekap skor kebersihan katalog per OPD.
type OPDRanking struct {
	Rank             int     `json:"rank"`
	OPDName          string  `json:"opd_name"`
	TotalServices    int     `json:"total_services"`
	CleanServices    int     `json:"clean_services"`
	AffectedServices int     `json:"affected_services"`
	IssueCount       int     `json:"issue_count"`
	HygieneScore     float64 `json:"hygiene_score"`
}

// Summary adalah ringkasan hasil audit Data Hygiene keseluruhan (atau terbatasi per OPD).
type Summary struct {
	HygieneScore     float64      `json:"hygiene_score"`
	TotalServices    int          `json:"total_services"`
	CleanServices    int          `json:"clean_services"`
	AffectedServices int          `json:"affected_services"`
	TotalIssues      int          `json:"total_issues"`
	IssueCounts      IssueCounts  `json:"issue_counts"`
	OPDRankings      []OPDRanking `json:"opd_rankings"`
	ScopedOPD        *string      `json:"scoped_opd"`
	AuditedAt        time.Time    `json:"audited_at"`
}

// AuditResult menyimpan keseluruhan hasil audit deterministik (ringkasan + daftar isu).
type AuditResult struct {
	Summary Summary
	Issues  []Issue
}

// NormalizeURL menormalisasi URL untuk deteksi duplikat:
// lowercase, hapus spasi, hapus skema http/https, hapus port default (:80/:443), dan trim trailing slash.
func NormalizeURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" {
		// Fallback normalisasi string sederhana bila URL tidak sepenuhnya valid.
		s := strings.ToLower(trimmed)
		s = strings.TrimPrefix(s, "https://")
		s = strings.TrimPrefix(s, "http://")
		s = strings.TrimRight(s, "/")
		return s
	}

	scheme := strings.ToLower(parsed.Scheme)
	host := strings.ToLower(parsed.Host)
	if scheme == "http" {
		host = strings.TrimSuffix(host, ":80")
	} else if scheme == "https" {
		host = strings.TrimSuffix(host, ":443")
	}

	path := strings.TrimRight(strings.ToLower(parsed.EscapedPath()), "/")
	query := strings.ToLower(parsed.RawQuery)

	var b strings.Builder
	b.WriteString(host)
	b.WriteString(path)
	if query != "" {
		b.WriteByte('?')
		b.WriteString(query)
	}
	return b.String()
}

// IsValidWebURL memeriksa apakah URL layanan valid untuk web (skema http/https, host valid).
func IsValidWebURL(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return false
	}
	if strings.ContainsAny(trimmed, " \t\r\n") {
		return false
	}
	parsed, err := url.ParseRequestURI(trimmed)
	if err != nil {
		return false
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return false
	}
	host := parsed.Hostname()
	if host == "" {
		return false
	}
	// Host domain publik minimal memiliki satu titik dan tidak diawali/diakhiri titik.
	if !strings.Contains(host, ".") || strings.HasPrefix(host, ".") || strings.HasSuffix(host, ".") {
		return false
	}
	return true
}

// NormalizeName menormalisasi nama layanan (lowercase + trim + satukan spasi ganda).
func NormalizeName(name string) string {
	fields := strings.Fields(strings.ToLower(strings.TrimSpace(name)))
	return strings.Join(fields, " ")
}

// Audit menjalankan seluruh aturan Data Hygiene secara deterministik pada daftar layanan aktif.
// Bila scopedOPD tidak kosong (mis. untuk operator_opd), deteksi duplikat tetap melihat
// keseluruhan katalog agar tabrakan lintas-OPD terdeteksi, lalu output disaring ke OPD tersebut.
func Audit(services []ServiceInput, scopedOPD string) AuditResult {
	scopedTrimmed := strings.TrimSpace(scopedOPD)

	// Indeks global untuk deteksi duplikat URL & duplikat nama lintas seluruh katalog aktif.
	urlGroups := make(map[string][]ServiceInput)
	nameGroups := make(map[string][]ServiceInput)

	for _, svc := range services {
		if svc.URL != nil && IsValidWebURL(*svc.URL) {
			normURL := NormalizeURL(*svc.URL)
			if normURL != "" {
				urlGroups[normURL] = append(urlGroups[normURL], svc)
			}
		}
		normName := NormalizeName(svc.Name)
		if normName != "" {
			nameGroups[normName] = append(nameGroups[normName], svc)
		}
	}

	type opdAcc struct {
		opdName          string
		totalServices    int
		cleanServices    int
		affectedServices int
		issueCount       int
		scoreSum         int
	}

	opdMap := make(map[string]*opdAcc)
	allIssues := make([]Issue, 0)
	var counts IssueCounts

	scopedServices := 0
	cleanServices := 0
	affectedServices := 0
	totalScoreSum := 0

	for _, svc := range services {
		if scopedTrimmed != "" && !strings.EqualFold(strings.TrimSpace(svc.OPDName), scopedTrimmed) {
			continue
		}
		scopedServices++

		svcIssues, penalty := evaluateService(svc, urlGroups, nameGroups)
		score := 100 - penalty
		if score < 0 {
			score = 0
		}
		totalScoreSum += score

		for i := range svcIssues {
			svcIssues[i].ServiceScore = score
			incrementIssueCount(&counts, svcIssues[i].IssueType)
		}
		allIssues = append(allIssues, svcIssues...)

		opdKey := strings.TrimSpace(svc.OPDName)
		if opdKey == "" {
			opdKey = "OPD Tidak Tercatat"
		}
		acc, exists := opdMap[opdKey]
		if !exists {
			acc = &opdAcc{opdName: opdKey}
			opdMap[opdKey] = acc
		}
		acc.totalServices++
		acc.scoreSum += score
		acc.issueCount += len(svcIssues)

		if len(svcIssues) == 0 {
			cleanServices++
			acc.cleanServices++
		} else {
			affectedServices++
			acc.affectedServices++
		}
	}

	// Urutkan isu: severity high → medium → low, lalu jenis isu, lalu service_id.
	sort.Slice(allIssues, func(i, j int) bool {
		si := severityWeight(allIssues[i].Severity)
		sj := severityWeight(allIssues[j].Severity)
		if si != sj {
			return si > sj
		}
		if allIssues[i].IssueType != allIssues[j].IssueType {
			return allIssues[i].IssueType < allIssues[j].IssueType
		}
		return allIssues[i].ServiceID < allIssues[j].ServiceID
	})

	rankings := make([]OPDRanking, 0, len(opdMap))
	for _, acc := range opdMap {
		avg := 100.0
		if acc.totalServices > 0 {
			avg = round1(float64(acc.scoreSum) / float64(acc.totalServices))
		}
		rankings = append(rankings, OPDRanking{
			OPDName:          acc.opdName,
			TotalServices:    acc.totalServices,
			CleanServices:    acc.cleanServices,
			AffectedServices: acc.affectedServices,
			IssueCount:       acc.issueCount,
			HygieneScore:     avg,
		})
	}
	sort.Slice(rankings, func(i, j int) bool {
		if rankings[i].HygieneScore != rankings[j].HygieneScore {
			return rankings[i].HygieneScore > rankings[j].HygieneScore
		}
		if rankings[i].IssueCount != rankings[j].IssueCount {
			return rankings[i].IssueCount < rankings[j].IssueCount
		}
		if rankings[i].TotalServices != rankings[j].TotalServices {
			return rankings[i].TotalServices > rankings[j].TotalServices
		}
		return rankings[i].OPDName < rankings[j].OPDName
	})
	for i := range rankings {
		rankings[i].Rank = i + 1
	}

	overallScore := 100.0
	if scopedServices > 0 {
		overallScore = round1(float64(totalScoreSum) / float64(scopedServices))
	}

	var scopedPtr *string
	if scopedTrimmed != "" {
		s := scopedTrimmed
		scopedPtr = &s
	}

	return AuditResult{
		Summary: Summary{
			HygieneScore:     overallScore,
			TotalServices:    scopedServices,
			CleanServices:    cleanServices,
			AffectedServices: affectedServices,
			TotalIssues:      len(allIssues),
			IssueCounts:      counts,
			OPDRankings:      rankings,
			ScopedOPD:        scopedPtr,
			AuditedAt:        time.Now().UTC(),
		},
		Issues: allIssues,
	}
}

func evaluateService(
	svc ServiceInput,
	urlGroups map[string][]ServiceInput,
	nameGroups map[string][]ServiceInput,
) ([]Issue, int) {
	issues := make([]Issue, 0, 4)
	penalty := 0

	add := func(issueType, severity, title, detail string, relatedIDs []int64, deduction int) {
		if relatedIDs == nil {
			relatedIDs = []int64{}
		}
		issues = append(issues, Issue{
			ID:                fmt.Sprintf("%d:%s", svc.ID, issueType),
			ServiceID:         svc.ID,
			ServiceName:       svc.Name,
			Acronym:           svc.Acronym,
			OPDName:           svc.OPDName,
			URL:               svc.URL,
			LifecycleStatus:   svc.LifecycleStatus,
			LastHealthStatus:  svc.LastHealthStatus,
			IssueType:         issueType,
			Severity:          severity,
			Title:             title,
			Detail:            detail,
			RelatedServiceIDs: relatedIDs,
		})
		penalty += deduction
	}

	// 1. missing_or_invalid_url
	rawURL := ""
	if svc.URL != nil {
		rawURL = strings.TrimSpace(*svc.URL)
	}
	if rawURL == "" {
		if svc.Ownership == "non_web" {
			add(
				IssueMissingOrInvalidURL,
				SeverityMedium,
				"URL Layanan Kosong (Non-Web)",
				"Layanan bertipe non-web belum memiliki tautan informasi/unduhan resmi.",
				nil,
				15,
			)
		} else {
			add(
				IssueMissingOrInvalidURL,
				SeverityHigh,
				"URL Layanan Kosong",
				"Layanan tidak memiliki alamat URL sehingga tidak dapat diakses atau dipantau.",
				nil,
				25,
			)
		}
	} else if !IsValidWebURL(rawURL) {
		add(
			IssueMissingOrInvalidURL,
			SeverityHigh,
			"Format URL Tidak Valid",
			fmt.Sprintf("URL %q tidak memenuhi format alamat web http/https yang valid.", rawURL),
			nil,
			25,
		)
	}

	// 2. duplicate_url
	if rawURL != "" && IsValidWebURL(rawURL) {
		normURL := NormalizeURL(rawURL)
		if peers := urlGroups[normURL]; len(peers) > 1 {
			relatedIDs, peerDesc := formatPeers(svc.ID, peers)
			add(
				IssueDuplicateURL,
				SeverityHigh,
				"URL Duplikat",
				fmt.Sprintf("URL ternormalisasi (%s) juga tercatat pada: %s.", normURL, peerDesc),
				relatedIDs,
				20,
			)
		}
	}

	// 3. duplicate_name
	normName := NormalizeName(svc.Name)
	if normName != "" {
		if peers := nameGroups[normName]; len(peers) > 1 {
			relatedIDs, peerDesc := formatPeers(svc.ID, peers)
			add(
				IssueDuplicateName,
				SeverityMedium,
				"Nama Layanan Duplikat",
				fmt.Sprintf("Nama layanan yang sama juga tercatat pada: %s.", peerDesc),
				relatedIDs,
				15,
			)
		}
	}

	// 4. missing_pic
	picNameEmpty := svc.PICName == nil || strings.TrimSpace(*svc.PICName) == ""
	picContactEmpty := svc.PICContact == nil || strings.TrimSpace(*svc.PICContact) == ""
	if picNameEmpty && picContactEmpty {
		add(
			IssueMissingPIC,
			SeverityHigh,
			"PIC OPD Kosong",
			"Nama dan kontak PIC OPD belum diisi sehingga eskalasi gangguan akan terhambat.",
			nil,
			15,
		)
	} else if picNameEmpty {
		add(
			IssueMissingPIC,
			SeverityMedium,
			"Nama PIC OPD Kosong",
			"Kontak PIC tercatat namun nama penanggung jawab (PIC) OPD belum diisi.",
			nil,
			10,
		)
	} else if picContactEmpty {
		add(
			IssueMissingPIC,
			SeverityMedium,
			"Kontak PIC OPD Kosong",
			"Nama PIC OPD tercatat namun nomor/kontak yang dapat dihubungi masih kosong.",
			nil,
			10,
		)
	}

	// 5. short_or_missing_description
	descLen := utf8.RuneCountInString(strings.TrimSpace(svc.Description))
	if descLen == 0 {
		add(
			IssueShortOrMissingDesc,
			SeverityHigh,
			"Deskripsi Layanan Kosong",
			"Deskripsi fungsi layanan belum diisi pada katalog.",
			nil,
			15,
		)
	} else if descLen < MinDescriptionRunes {
		add(
			IssueShortOrMissingDesc,
			SeverityMedium,
			"Deskripsi Terlalu Pendek",
			fmt.Sprintf("Deskripsi hanya %d karakter (minimal %d karakter agar fungsi layanan jelas).", descLen, MinDescriptionRunes),
			nil,
			10,
		)
	}

	// 6. dead_url
	healthStatus := ""
	if svc.LastHealthStatus != nil {
		healthStatus = strings.ToLower(strings.TrimSpace(*svc.LastHealthStatus))
	}
	if healthStatus == "down" || healthStatus == "error" {
		detail := fmt.Sprintf("Status health check terakhir adalah %q.", strings.ToUpper(healthStatus))
		if svc.LatestHTTPStatus != nil {
			detail += fmt.Sprintf(" HTTP %d.", *svc.LatestHTTPStatus)
		}
		if svc.LatestErrorMsg != nil && strings.TrimSpace(*svc.LatestErrorMsg) != "" {
			detail += " " + strings.TrimSpace(*svc.LatestErrorMsg)
		}
		add(
			IssueDeadURL,
			SeverityHigh,
			"URL Tidak Aktif / Gagal Diakses",
			detail,
			nil,
			25,
		)
	}

	// 7. metadata_mismatch (bila hasil health check terakhir memiliki page_title)
	if svc.LatestPageTitle != nil && healthStatus != "down" && healthStatus != "error" && healthStatus != "skipped" {
		if mismatchReason, mismatched := detectMetadataMismatch(svc, *svc.LatestPageTitle); mismatched {
			add(
				IssueMetadataMismatch,
				SeverityMedium,
				"Indikasi Ketidaksesuaian Metadata",
				mismatchReason,
				nil,
				15,
			)
		}
	}

	return issues, penalty
}

// genericErrorPageTitles daftar potongan judul halaman default server/error/parkir
// yang menandakan halaman asli tidak sesuai dengan metadata layanan katalog.
var genericErrorPageTitles = []string{
	"welcome to nginx",
	"apache2 ubuntu default page",
	"apache2 debian default page",
	"iis windows server",
	"index of /",
	"default web site page",
	"account suspended",
	"domain expired",
	"coming soon",
	"under construction",
	"404 not found",
	"page not found",
	"403 forbidden",
	"502 bad gateway",
	"503 service unavailable",
	"500 internal server error",
}

// metadataStopwords kata umum yang diabaikan saat membandingkan judul halaman asli dengan katalog.
var metadataStopwords = map[string]bool{
	"sistem": true, "informasi": true, "aplikasi": true, "layanan": true,
	"kabupaten": true, "bekasi": true, "pemerintah": true, "daerah": true,
	"digital": true, "online": true, "portal": true, "masyarakat": true,
	"berbasis": true, "web": true, "dinas": true, "badan": true,
	"home": true, "beranda": true, "login": true, "masuk": true,
	"welcome": true, "selamat": true, "datang": true, "dashboard": true,
	"page": true, "halaman": true, "utama": true, "resmi": true,
	"pemkab": true, "bekasikab": true, "indonesia": true, "publik": true,
	"yang": true, "dan": true, "untuk": true, "dari": true, "pada": true,
	"dengan": true, "dalam": true, "secara": true, "the": true, "and": true,
	"for": true, "of": true, "to": true, "in": true,
}

func detectMetadataMismatch(svc ServiceInput, rawTitle string) (string, bool) {
	title := strings.TrimSpace(rawTitle)
	if title == "" {
		return "", false
	}
	lowerTitle := strings.ToLower(title)

	for _, marker := range genericErrorPageTitles {
		if strings.Contains(lowerTitle, marker) {
			return fmt.Sprintf("Judul halaman asli %q mengindikasikan halaman default/error/parkir, bukan layanan %q.", title, svc.Name), true
		}
	}

	titleTokens := extractMeaningfulTokens(lowerTitle)
	if len(titleTokens) < 2 {
		// Judul sangat singkat (mis. "Login", "Beranda", atau 1 kata) tidak cukup kuat untuk menuduh mismatch.
		return "", false
	}

	var catalogText strings.Builder
	catalogText.WriteString(svc.Name)
	catalogText.WriteByte(' ')
	if svc.Acronym != nil {
		catalogText.WriteString(*svc.Acronym)
		catalogText.WriteByte(' ')
	}
	catalogText.WriteString(svc.Description)
	catalogText.WriteByte(' ')
	catalogText.WriteString(svc.OPDName)
	if svc.URL != nil {
		if parsed, err := url.Parse(*svc.URL); err == nil {
			catalogText.WriteByte(' ')
			catalogText.WriteString(parsed.Hostname())
			catalogText.WriteByte(' ')
			catalogText.WriteString(parsed.Path)
		}
	}

	catalogLower := strings.ToLower(catalogText.String())
	catalogTokens := extractMeaningfulTokens(catalogLower)
	if len(catalogTokens) < 2 {
		return "", false
	}

	catalogSet := make(map[string]bool, len(catalogTokens))
	for _, tok := range catalogTokens {
		catalogSet[tok] = true
	}

	for _, tTok := range titleTokens {
		if catalogSet[tTok] {
			return "", false
		}
		// Toleransi substring (mis. "sipenak" vs "sip" / "disdik" vs subdomain).
		if len(tTok) >= 4 && strings.Contains(catalogLower, tTok) {
			return "", false
		}
	}

	return fmt.Sprintf("Judul halaman asli %q tidak memiliki kemiripan kata kunci dengan nama/deskripsi layanan %q.", title, svc.Name), true
}

func extractMeaningfulTokens(text string) []string {
	cleaned := strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return ' '
	}, text)

	fields := strings.Fields(cleaned)
	seen := make(map[string]bool, len(fields))
	out := make([]string, 0, len(fields))
	for _, f := range fields {
		if len(f) < 3 || metadataStopwords[f] || seen[f] {
			continue
		}
		seen[f] = true
		out = append(out, f)
	}
	return out
}

func formatPeers(selfID int64, peers []ServiceInput) ([]int64, string) {
	ids := make([]int64, 0, len(peers)-1)
	labels := make([]string, 0, len(peers)-1)
	for _, p := range peers {
		if p.ID == selfID {
			continue
		}
		ids = append(ids, p.ID)
		labels = append(labels, fmt.Sprintf("%s (%s)", p.Name, p.OPDName))
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	return ids, strings.Join(labels, ", ")
}

func incrementIssueCount(c *IssueCounts, issueType string) {
	switch issueType {
	case IssueMissingOrInvalidURL:
		c.MissingOrInvalidURL++
	case IssueDuplicateURL:
		c.DuplicateURL++
	case IssueDuplicateName:
		c.DuplicateName++
	case IssueMissingPIC:
		c.MissingPIC++
	case IssueShortOrMissingDesc:
		c.ShortOrMissingDescription++
	case IssueDeadURL:
		c.DeadURL++
	case IssueMetadataMismatch:
		c.MetadataMismatch++
	}
}

func severityWeight(sev string) int {
	switch sev {
	case SeverityHigh:
		return 3
	case SeverityMedium:
		return 2
	default:
		return 1
	}
}

func round1(v float64) float64 {
	return math.Round(v*10) / 10
}
