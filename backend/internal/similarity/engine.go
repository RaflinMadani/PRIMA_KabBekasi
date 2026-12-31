package similarity

import (
	"math"
	"runtime"
	"sort"
	"strings"
	"sync"
	"unicode"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
)

// Konstanta algoritma dan kategori temuan kemiripan fungsi.
const (
	AlgorithmVersion = "tfidf-cj-v1"
	DefaultThreshold = 0.45

	CategoryDuplikatEntri       = "duplikat_entri"
	CategoryIndikasiCopyPaste   = "indikasi_copy_paste"
	CategoryPotensiIrisanFungsi = "potensi_irisan_fungsi"

	ReviewPerluDitinjau              = "perlu_ditinjau"
	ReviewDuplikatDikonfirmasi       = "duplikat_dikonfirmasi"
	ReviewIrisanRekomendasiIntegrasi = "irisan_rekomendasi_integrasi"
	ReviewBedaFungsiAbaikan          = "beda_fungsi_abaikan"

	maxSharedKeywords = 15
)

// ValidCategories daftar kategori bisnis yang valid untuk filter API.
var ValidCategories = map[string]bool{
	CategoryDuplikatEntri:       true,
	CategoryIndikasiCopyPaste:   true,
	CategoryPotensiIrisanFungsi: true,
}

// ValidReviewStatuses daftar status review manusia yang valid.
var ValidReviewStatuses = map[string]bool{
	ReviewPerluDitinjau:              true,
	ReviewDuplikatDikonfirmasi:       true,
	ReviewIrisanRekomendasiIntegrasi: true,
	ReviewBedaFungsiAbaikan:          true,
}

// Document merepresentasikan satu layanan aktif yang akan dibandingkan.
type Document struct {
	ID          int64
	Name        string
	Acronym     string
	URL         string
	Description string
	OPDName     string
}

// PairResult merepresentasikan hasil analisis kemiripan satu pasangan layanan.
// Invariant: ServiceAID < ServiceBID.
type PairResult struct {
	ServiceAID        int64
	ServiceBID        int64
	CosineScore       float64
	JaccardScore      float64
	CombinedScore     float64
	DescriptionCosine float64
	Category          string
	SharedKeywords    []string
	SameURL           bool
	AlgorithmVersion  string
}

// Tokenize melakukan preprocessing teks murni Go:
// lowercase, hapus tanda baca/karakter non-alfanumerik, tokenisasi, dan saring stopword pemerintahan.
func Tokenize(text string) []string {
	cleaned := strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return ' '
	}, text)

	rawTokens := strings.Fields(cleaned)
	tokens := make([]string, 0, len(rawTokens))
	for _, tok := range rawTokens {
		if len(tok) < 2 {
			continue
		}
		if _, isStop := GovernmentStopwords[tok]; isStop {
			continue
		}
		tokens = append(tokens, tok)
	}
	return tokens
}

// tfidfVector menyimpan bobot TF-IDF per term beserta norma L2 vektor.
type tfidfVector struct {
	weights map[string]float64
	norm    float64
}

// ComputePairs menghitung kemiripan TF-IDF Cosine + Jaccard untuk seluruh pasangan layanan aktif
// dan mengembalikan pasangan yang melewati threshold (default 0.45), memiliki URL sama,
// atau terindikasi copy-paste deskripsi (>= 0.85).
func ComputePairs(docs []Document, threshold float64) []PairResult {
	if len(docs) < 2 {
		return []PairResult{}
	}
	if threshold <= 0 || threshold > 1 {
		threshold = DefaultThreshold
	}

	// Salin dan urutkan berdasarkan ID agar service_a_id < service_b_id selalu deterministik.
	sortedDocs := make([]Document, len(docs))
	copy(sortedDocs, docs)
	sort.Slice(sortedDocs, func(i, j int) bool { return sortedDocs[i].ID < sortedDocs[j].ID })

	n := len(sortedDocs)
	fullTokens := make([][]string, n)
	fullSets := make([]map[string]struct{}, n)
	descTokens := make([][]string, n)
	normURLs := make([]string, n)
	normNames := make([]string, n)

	for i, d := range sortedDocs {
		var combinedText strings.Builder
		combinedText.WriteString(d.Name)
		if strings.TrimSpace(d.Acronym) != "" {
			combinedText.WriteByte(' ')
			combinedText.WriteString(d.Acronym)
		}
		combinedText.WriteByte(' ')
		combinedText.WriteString(d.Description)

		ft := Tokenize(combinedText.String())
		fullTokens[i] = ft
		fullSets[i] = toTokenSet(ft)
		descTokens[i] = Tokenize(d.Description)

		if hygiene.IsValidWebURL(d.URL) {
			normURLs[i] = hygiene.NormalizeURL(d.URL)
		}
		normNames[i] = hygiene.NormalizeName(d.Name)
	}

	fullVectors := buildTFIDFVectors(fullTokens)
	descVectors := buildTFIDFVectors(descTokens)

	// Inverted-index pruning: hanya bandingkan pasangan (i, j) dengan j > i yang berbagi minimal
	// 1 token substansial atau memiliki URL ternormalisasi yang sama (pasangan lain pasti skor 0).
	termPostings := make(map[string][]int)
	urlPostings := make(map[string][]int)
	for i := 0; i < n; i++ {
		for term := range fullVectors[i].weights {
			termPostings[term] = append(termPostings[term], i)
		}
		if normURLs[i] != "" {
			urlPostings[normURLs[i]] = append(urlPostings[normURLs[i]], i)
		}
	}

	evalDoc := func(i int) []PairResult {
		a := sortedDocs[i]
		seen := make(map[int]struct{})
		candidates := make([]int, 0)

		for term := range fullVectors[i].weights {
			for _, j := range termPostings[term] {
				if j <= i {
					continue
				}
				if _, ok := seen[j]; !ok {
					seen[j] = struct{}{}
					candidates = append(candidates, j)
				}
			}
		}
		if normURLs[i] != "" {
			for _, j := range urlPostings[normURLs[i]] {
				if j <= i {
					continue
				}
				if _, ok := seen[j]; !ok {
					seen[j] = struct{}{}
					candidates = append(candidates, j)
				}
			}
		}

		var local []PairResult
		for _, j := range candidates {
			b := sortedDocs[j]
			if a.ID >= b.ID {
				continue
			}

			sameURL := normURLs[i] != "" && normURLs[i] == normURLs[j]
			sameName := normNames[i] != "" && normNames[i] == normNames[j]

			cosine := cosineSimilarity(fullVectors[i], fullVectors[j])
			jaccard := jaccardSimilarity(fullSets[i], fullSets[j])
			descCosine := cosineSimilarity(descVectors[i], descVectors[j])
			combined := clamp01(0.7*cosine + 0.3*jaccard)

			// Sertakan bila memenuhi ambang batas skor gabungan, URL sama persis, atau indikasi copy-paste deskripsi.
			isCopyPasteCandidate := descCosine >= 0.85 && !sameURL && !sameName
			if !sameURL && combined < threshold && !isCopyPasteCandidate {
				continue
			}

			category := classifyPair(sameURL, sameName, combined, descCosine)
			shared := extractSharedKeywords(fullVectors[i], fullVectors[j], maxSharedKeywords)

			local = append(local, PairResult{
				ServiceAID:        a.ID,
				ServiceBID:        b.ID,
				CosineScore:       round4(cosine),
				JaccardScore:      round4(jaccard),
				CombinedScore:     round4(combined),
				DescriptionCosine: round4(descCosine),
				Category:          category,
				SharedKeywords:    shared,
				SameURL:           sameURL,
				AlgorithmVersion:  AlgorithmVersion,
			})
		}
		return local
	}

	workers := runtime.GOMAXPROCS(0)
	if workers < 1 {
		workers = 1
	}
	if workers > 8 {
		workers = 8
	}
	if n < 32 {
		workers = 1
	}

	results := make([]PairResult, 0)
	if workers == 1 {
		for i := 0; i < n; i++ {
			results = append(results, evalDoc(i)...)
		}
	} else {
		jobs := make(chan int, n)
		for i := 0; i < n; i++ {
			jobs <- i
		}
		close(jobs)

		perWorker := make([][]PairResult, workers)
		var wg sync.WaitGroup
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func(workerIdx int) {
				defer wg.Done()
				var bucket []PairResult
				for i := range jobs {
					bucket = append(bucket, evalDoc(i)...)
				}
				perWorker[workerIdx] = bucket
			}(w)
		}
		wg.Wait()
		for _, bucket := range perWorker {
			results = append(results, bucket...)
		}
	}

	// Urutkan dari skor gabungan tertinggi, lalu cosine tertinggi, lalu ID.
	sort.Slice(results, func(i, j int) bool {
		if results[i].CombinedScore != results[j].CombinedScore {
			return results[i].CombinedScore > results[j].CombinedScore
		}
		if results[i].CosineScore != results[j].CosineScore {
			return results[i].CosineScore > results[j].CosineScore
		}
		if results[i].ServiceAID != results[j].ServiceAID {
			return results[i].ServiceAID < results[j].ServiceAID
		}
		return results[i].ServiceBID < results[j].ServiceBID
	})

	return results
}

func classifyPair(sameURL, sameName bool, combinedScore, descCosine float64) string {
	// URL identik atau skor gabungan sangat tinggi (>= 0.90) menandakan duplikat entri.
	if sameURL || combinedScore >= 0.90 {
		return CategoryDuplikatEntri
	}
	// Deskripsi sangat mirip (>= 0.85) namun nama & URL berbeda -> indikasi copy-paste metadata.
	if descCosine >= 0.85 && !sameName && !sameURL {
		return CategoryIndikasiCopyPaste
	}
	return CategoryPotensiIrisanFungsi
}

func buildTFIDFVectors(corpus [][]string) []tfidfVector {
	n := len(corpus)
	df := make(map[string]int)
	for _, tokens := range corpus {
		seen := make(map[string]struct{}, len(tokens))
		for _, tok := range tokens {
			if _, ok := seen[tok]; ok {
				continue
			}
			seen[tok] = struct{}{}
			df[tok]++
		}
	}

	idf := make(map[string]float64, len(df))
	for term, freq := range df {
		// Smooth IDF: ln((N + 1) / (df + 1)) + 1 (selalu positif, stabil pada korpus kecil).
		idf[term] = math.Log(float64(n+1)/float64(freq+1)) + 1.0
	}

	vectors := make([]tfidfVector, n)
	for i, tokens := range corpus {
		if len(tokens) == 0 {
			vectors[i] = tfidfVector{weights: map[string]float64{}}
			continue
		}
		counts := make(map[string]int, len(tokens))
		for _, tok := range tokens {
			counts[tok]++
		}

		total := float64(len(tokens))
		weights := make(map[string]float64, len(counts))
		var sumSq float64
		for term, cnt := range counts {
			tf := float64(cnt) / total
			w := tf * idf[term]
			weights[term] = w
			sumSq += w * w
		}
		vectors[i] = tfidfVector{
			weights: weights,
			norm:    math.Sqrt(sumSq),
		}
	}
	return vectors
}

func cosineSimilarity(a, b tfidfVector) float64 {
	if a.norm == 0 || b.norm == 0 {
		return 0
	}
	// Iterasi pada map yang lebih kecil untuk efisiensi.
	smaller, larger := a.weights, b.weights
	if len(b.weights) < len(a.weights) {
		smaller, larger = b.weights, a.weights
	}

	var dot float64
	for term, wa := range smaller {
		if wb, ok := larger[term]; ok {
			dot += wa * wb
		}
	}
	return clamp01(dot / (a.norm * b.norm))
}

func jaccardSimilarity(a, b map[string]struct{}) float64 {
	if len(a) == 0 && len(b) == 0 {
		return 0
	}
	smaller, larger := a, b
	if len(b) < len(a) {
		smaller, larger = b, a
	}

	intersection := 0
	for term := range smaller {
		if _, ok := larger[term]; ok {
			intersection++
		}
	}
	union := len(a) + len(b) - intersection
	if union == 0 {
		return 0
	}
	return clamp01(float64(intersection) / float64(union))
}

func extractSharedKeywords(a, b tfidfVector, limit int) []string {
	type weightedTerm struct {
		term  string
		score float64
	}
	shared := make([]weightedTerm, 0)
	for term, wa := range a.weights {
		if wb, ok := b.weights[term]; ok {
			shared = append(shared, weightedTerm{term: term, score: wa * wb})
		}
	}
	sort.Slice(shared, func(i, j int) bool {
		if shared[i].score != shared[j].score {
			return shared[i].score > shared[j].score
		}
		return shared[i].term < shared[j].term
	})
	if limit > 0 && len(shared) > limit {
		shared = shared[:limit]
	}
	out := make([]string, len(shared))
	for i, wt := range shared {
		out[i] = wt.term
	}
	return out
}

func toTokenSet(tokens []string) map[string]struct{} {
	set := make(map[string]struct{}, len(tokens))
	for _, tok := range tokens {
		set[tok] = struct{}{}
	}
	return set
}

func clamp01(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 1 {
		return 1
	}
	return v
}

func round4(v float64) float64 {
	return math.Round(clamp01(v)*10000) / 10000
}
