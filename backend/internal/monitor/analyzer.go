package monitor

import (
	"html"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"
)

const (
	// MaxBodyBytes membatasi jumlah byte body HTML yang dibaca (256 KB) agar aman dari respons besar.
	MaxBodyBytes = 256 * 1024

	// MaxTitleRunes membatasi panjang page_title agar sesuai kolom VARCHAR(500).
	MaxTitleRunes = 500
)

var (
	reTitleTag  = regexp.MustCompile(`(?is)<title(?:\s[^>]*)?>(.*?)</title>`)
	reScriptTag = regexp.MustCompile(`(?is)<(script|style|noscript)(?:\s[^>]*)?>.*?</(script|style|noscript)>`)
	reHTMLTags  = regexp.MustCompile(`(?s)<[^>]+>`)
	reSpaces    = regexp.MustCompile(`\s+`)
)

type anomalyRule struct {
	category string
	keyword  string
}

// Daftar frasa indikasi judi online (judol) dan defacement yang spesifik
// untuk meminimalkan false positive pada situs layanan pemerintahan.
var anomalyRules = []anomalyRule{
	// Indikasi sisipan konten judi online (judol)
	{category: "judol", keyword: "slot gacor"},
	{category: "judol", keyword: "judi online"},
	{category: "judol", keyword: "situs judi"},
	{category: "judol", keyword: "situs slot"},
	{category: "judol", keyword: "daftar slot"},
	{category: "judol", keyword: "rtp slot"},
	{category: "judol", keyword: "rtp live slot"},
	{category: "judol", keyword: "bandar togel"},
	{category: "judol", keyword: "togel online"},
	{category: "judol", keyword: "toto togel"},
	{category: "judol", keyword: "sbobet"},
	{category: "judol", keyword: "maxwin"},
	{category: "judol", keyword: "scatter hitam"},
	{category: "judol", keyword: "zeus slot"},
	{category: "judol", keyword: "slot88"},
	{category: "judol", keyword: "gacor hari ini"},
	{category: "judol", keyword: "casino online"},
	{category: "judol", keyword: "poker online"},
	{category: "judol", keyword: "deposit pulsa tanpa potongan"},
	{category: "judol", keyword: "pragmatic play"},

	// Indikasi defacement
	{category: "defacement", keyword: "hacked by"},
	{category: "defacement", keyword: "defaced by"},
	{category: "defacement", keyword: "owned by"},
	{category: "defacement", keyword: "pwned by"},
	{category: "defacement", keyword: "touched by"},
	{category: "defacement", keyword: "you have been hacked"},
	{category: "defacement", keyword: "system hacked"},
	{category: "defacement", keyword: "greetz to"},
}

// ExtractTitle mengekstrak isi tag <title> dari potongan body HTML secara aman.
func ExtractTitle(body []byte) string {
	if len(body) == 0 {
		return ""
	}
	if len(body) > MaxBodyBytes {
		body = body[:MaxBodyBytes]
	}

	matches := reTitleTag.FindSubmatch(body)
	if len(matches) < 2 {
		return ""
	}

	raw := html.UnescapeString(string(matches[1]))
	raw = reHTMLTags.ReplaceAllString(raw, " ")
	clean := strings.TrimSpace(reSpaces.ReplaceAllString(raw, " "))
	return truncateRunes(clean, MaxTitleRunes)
}

// DetectAnomalies memindai judul dan konten HTML (maksimal MaxBodyBytes)
// terhadap kata kunci indikasi defacement dan judi online.
func DetectAnomalies(title string, body []byte) []string {
	if len(body) > MaxBodyBytes {
		body = body[:MaxBodyBytes]
	}

	// Gabungkan title dan teks HTML yang sudah dibersihkan dari blok script/style
	// sekaligus pertahankan isi atribut meta description/title melalui teks mentah terbatas.
	cleanedBody := reScriptTag.ReplaceAllString(string(body), " ")
	cleanedBody = reHTMLTags.ReplaceAllString(cleanedBody, " ")
	cleanedBody = html.UnescapeString(cleanedBody)

	haystack := strings.ToLower(reSpaces.ReplaceAllString(title+" "+cleanedBody, " "))
	if strings.TrimSpace(haystack) == "" {
		return nil
	}

	seen := make(map[string]struct{})
	flags := make([]string, 0)
	for _, rule := range anomalyRules {
		if strings.Contains(haystack, rule.keyword) {
			flag := rule.category + ":" + rule.keyword
			if _, ok := seen[flag]; !ok {
				seen[flag] = struct{}{}
				flags = append(flags, flag)
			}
		}
	}

	sort.Strings(flags)
	return flags
}

func truncateRunes(s string, maxRunes int) string {
	if maxRunes <= 0 || utf8.RuneCountInString(s) <= maxRunes {
		return s
	}
	var b strings.Builder
	b.Grow(maxRunes)
	count := 0
	for _, r := range s {
		if count >= maxRunes {
			break
		}
		b.WriteRune(r)
		count++
	}
	return b.String()
}
