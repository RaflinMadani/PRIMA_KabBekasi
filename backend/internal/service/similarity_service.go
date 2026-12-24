package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/similarity"
)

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

// SimilarityService mengoordinasikan analisis kemiripan TF-IDF + Cosine/Jaccard dan alur review manusia.
type SimilarityService struct {
	store     SimilarityStore
	threshold float64
}

// NewSimilarityService membuat SimilarityService.
func NewSimilarityService(store SimilarityStore) *SimilarityService {
	return &SimilarityService{
		store:     store,
		threshold: similarity.DefaultThreshold,
	}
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
