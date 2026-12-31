package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/similarity"
)

// ErrSimilarityAlreadyRunning dikembalikan bila analisis kemiripan dipicu sementara proses sebelumnya masih berjalan.
var ErrSimilarityAlreadyRunning = errors.New("analisis kemiripan layanan sedang berjalan, tunggu hingga selesai")

// SimilarityStore adalah kontrak repository yang dibutuhkan SimilarityService.
type SimilarityStore interface {
	ListActiveForSimilarity(ctx context.Context) ([]similarity.Document, error)
	SyncPairs(ctx context.Context, pairs []similarity.PairResult, computedAt time.Time) (upserted int, staleRemoved int, err error)
	ListPairs(ctx context.Context, filter repository.SimilarityPairFilter) ([]repository.SimilarityPairRecord, int, repository.SimilaritySummary, error)
	UpdateReview(ctx context.Context, id int64, status string, note *string, reviewerID int64) (repository.SimilarityPairRecord, error)
}

// SimilarityRunResult adalah ringkasan hasil eksekusi POST /api/v1/similarity/run.
type SimilarityRunResult struct {
	ServicesAnalyzed int                                 `json:"services_analyzed"`
	PairsDetected    int                                 `json:"pairs_detected"`
	PairsUpserted    int                                 `json:"pairs_upserted"`
	StaleRemoved     int                                 `json:"stale_removed"`
	Threshold        float64                             `json:"threshold"`
	AlgorithmVersion string                              `json:"algorithm_version"`
	CategoryCounts   repository.SimilarityCategoryCounts `json:"category_counts"`
	ComputedAt       time.Time                           `json:"computed_at"`
}

// SimilarityListMeta menggabungkan metadata pagination standar dengan ringkasan agregasi pasangan.
type SimilarityListMeta struct {
	PaginationMeta
	Summary repository.SimilaritySummary `json:"summary"`
}

// SimilarityListResult menyimpan hasil daftar pasangan mirip beserta metadata pagination & ringkasan.
type SimilarityListResult struct {
	Items []repository.SimilarityPairRecord
	Meta  SimilarityListMeta
}

// SimilarityReviewPayload adalah payload PATCH /api/v1/similarity/pairs/{id}/review.
type SimilarityReviewPayload struct {
	ReviewStatus string  `json:"review_status"`
	ReviewNote   *string `json:"review_note"`
}

// SimilarityRunStatus merepresentasikan status proses analisis kemiripan asinkron (POST /similarity/run & GET /similarity/status).
type SimilarityRunStatus struct {
	Running    bool                 `json:"running"`
	StartedAt  *time.Time           `json:"started_at"`
	FinishedAt *time.Time           `json:"finished_at"`
	LastError  *string              `json:"last_error,omitempty"`
	LastResult *SimilarityRunResult `json:"last_result,omitempty"`
}

// SimilarityService mengoordinasikan analisis kemiripan TF-IDF + Cosine/Jaccard dan alur review manusia.
type SimilarityService struct {
	store     SimilarityStore
	threshold float64

	mu       sync.Mutex
	runState SimilarityRunStatus
	wg       sync.WaitGroup
}

// NewSimilarityService membuat SimilarityService.
func NewSimilarityService(store SimilarityStore) *SimilarityService {
	return &SimilarityService{
		store:     store,
		threshold: similarity.DefaultThreshold,
	}
}

// StartRun memicu analisis kemiripan secara asinkron di background agar tidak terbentur WriteTimeout HTTP.
// Menolak secara atomik dengan ErrSimilarityAlreadyRunning bila proses sebelumnya masih berjalan.
func (s *SimilarityService) StartRun(appCtx context.Context) (SimilarityRunStatus, error) {
	if appCtx == nil {
		appCtx = context.Background()
	}

	s.mu.Lock()
	if s.runState.Running {
		s.mu.Unlock()
		return SimilarityRunStatus{}, ErrSimilarityAlreadyRunning
	}
	now := time.Now().UTC()
	s.runState = SimilarityRunStatus{
		Running:   true,
		StartedAt: &now,
	}
	snapshot := cloneSimilarityRunStatus(s.runState)
	s.mu.Unlock()

	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		runCtx, cancel := context.WithTimeout(appCtx, 5*time.Minute)
		defer cancel()

		result, err := s.RunAnalysis(runCtx)
		fin := time.Now().UTC()

		s.mu.Lock()
		s.runState.Running = false
		s.runState.FinishedAt = &fin
		if err != nil {
			errMsg := err.Error()
			s.runState.LastError = &errMsg
			s.runState.LastResult = nil
		} else {
			resCopy := result
			s.runState.LastResult = &resCopy
			s.runState.LastError = nil
		}
		s.mu.Unlock()
	}()

	return snapshot, nil
}

// GetRunStatus mengembalikan snapshot status proses analisis kemiripan terkini secara thread-safe.
func (s *SimilarityService) GetRunStatus() SimilarityRunStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	return cloneSimilarityRunStatus(s.runState)
}

// WaitActiveRun menunggu proses analisis kemiripan background yang sedang berjalan (untuk graceful shutdown & unit test).
func (s *SimilarityService) WaitActiveRun() {
	s.wg.Wait()
}

func cloneSimilarityRunStatus(st SimilarityRunStatus) SimilarityRunStatus {
	out := st
	if st.StartedAt != nil {
		t := *st.StartedAt
		out.StartedAt = &t
	}
	if st.FinishedAt != nil {
		t := *st.FinishedAt
		out.FinishedAt = &t
	}
	if st.LastError != nil {
		e := *st.LastError
		out.LastError = &e
	}
	if st.LastResult != nil {
		r := *st.LastResult
		out.LastResult = &r
	}
	return out
}

// RunAnalysis menghitung ulang kemiripan seluruh pasangan layanan aktif dan menyimpannya ke database
// tanpa menghapus status review manusia yang sudah ada.
func (s *SimilarityService) RunAnalysis(ctx context.Context) (SimilarityRunResult, error) {
	docs, err := s.store.ListActiveForSimilarity(ctx)
	if err != nil {
		return SimilarityRunResult{}, err
	}

	pairs := similarity.ComputePairs(docs, s.threshold)
	computedAt := time.Now().UTC()

	upserted, staleRemoved, err := s.store.SyncPairs(ctx, pairs, computedAt)
	if err != nil {
		return SimilarityRunResult{}, err
	}

	var counts repository.SimilarityCategoryCounts
	for _, p := range pairs {
		switch p.Category {
		case similarity.CategoryDuplikatEntri:
			counts.DuplikatEntri++
		case similarity.CategoryIndikasiCopyPaste:
			counts.IndikasiCopyPaste++
		case similarity.CategoryPotensiIrisanFungsi:
			counts.PotensiIrisanFungsi++
		}
	}

	return SimilarityRunResult{
		ServicesAnalyzed: len(docs),
		PairsDetected:    len(pairs),
		PairsUpserted:    upserted,
		StaleRemoved:     staleRemoved,
		Threshold:        s.threshold,
		AlgorithmVersion: similarity.AlgorithmVersion,
		CategoryCounts:   counts,
		ComputedAt:       computedAt,
	}, nil
}

// ListPairs mengembalikan daftar pasangan mirip terpaginasi dengan filter kategori, review_status, dan search.
func (s *SimilarityService) ListPairs(ctx context.Context, filter repository.SimilarityPairFilter) (SimilarityListResult, error) {
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.PerPage < 1 {
		filter.PerPage = 15
	}
	if filter.PerPage > 100 {
		filter.PerPage = 100
	}

	filter.Category = strings.TrimSpace(filter.Category)
	if filter.Category != "" && !similarity.ValidCategories[filter.Category] {
		return SimilarityListResult{}, fmt.Errorf("%w: kategori kemiripan tidak valid", ErrValidation)
	}

	filter.ReviewStatus = strings.TrimSpace(filter.ReviewStatus)
	if filter.ReviewStatus != "" && !similarity.ValidReviewStatuses[filter.ReviewStatus] {
		return SimilarityListResult{}, fmt.Errorf("%w: status tinjauan tidak valid", ErrValidation)
	}

	items, total, summary, err := s.store.ListPairs(ctx, filter)
	if err != nil {
		return SimilarityListResult{}, err
	}

	totalPages := 0
	if total > 0 {
		totalPages = (total + filter.PerPage - 1) / filter.PerPage
	}

	return SimilarityListResult{
		Items: items,
		Meta: SimilarityListMeta{
			PaginationMeta: PaginationMeta{
				Page:       filter.Page,
				PerPage:    filter.PerPage,
				Total:      total,
				TotalPages: totalPages,
			},
			Summary: summary,
		},
	}, nil
}

// UpdateReview menyimpan keputusan tinjauan manusia dan catatan untuk satu pasangan layanan.
func (s *SimilarityService) UpdateReview(
	ctx context.Context,
	actor auth.Identity,
	pairID int64,
	payload SimilarityReviewPayload,
) (repository.SimilarityPairRecord, error) {
	if pairID <= 0 {
		return repository.SimilarityPairRecord{}, fmt.Errorf("%w: id pasangan tidak valid", ErrValidation)
	}

	status := strings.TrimSpace(payload.ReviewStatus)
	if !similarity.ValidReviewStatuses[status] {
		return repository.SimilarityPairRecord{}, fmt.Errorf(
			"%w: status tinjauan harus salah satu dari perlu_ditinjau, duplikat_dikonfirmasi, irisan_rekomendasi_integrasi, atau beda_fungsi_abaikan",
			ErrValidation,
		)
	}

	var notePtr *string
	if payload.ReviewNote != nil {
		trimmed := strings.TrimSpace(*payload.ReviewNote)
		if utf8.RuneCountInString(trimmed) > 1000 {
			return repository.SimilarityPairRecord{}, fmt.Errorf("%w: catatan tinjauan maksimal 1000 karakter", ErrValidation)
		}
		if trimmed != "" {
			notePtr = &trimmed
		}
	}

	updated, err := s.store.UpdateReview(ctx, pairID, status, notePtr, actor.UserID)
	if err != nil {
		if errors.Is(err, repository.ErrSimilarityPairNotFound) {
			return repository.SimilarityPairRecord{}, ErrNotFound
		}
		return repository.SimilarityPairRecord{}, err
	}
	return updated, nil
}
