package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/similarity"
)

type fakeSimilarityStore struct {
	docs          []similarity.Document
	synced        []similarity.PairResult
	updatedStatus string
	updatedNote   *string
	notFound      bool
}

func (f *fakeSimilarityStore) ListActiveForSimilarity(_ context.Context) ([]similarity.Document, error) {
	return f.docs, nil
}

func (f *fakeSimilarityStore) SyncPairs(_ context.Context, pairs []similarity.PairResult, _ time.Time) (int, int, error) {
	f.synced = pairs
	return len(pairs), 0, nil
}

func (f *fakeSimilarityStore) ListPairs(_ context.Context, _ repository.SimilarityPairFilter) ([]repository.SimilarityPairRecord, int, repository.SimilaritySummary, error) {
	return []repository.SimilarityPairRecord{}, 0, repository.SimilaritySummary{}, nil
}

func (f *fakeSimilarityStore) UpdateReview(_ context.Context, id int64, status string, note *string, _ int64) (repository.SimilarityPairRecord, error) {
	if f.notFound {
		return repository.SimilarityPairRecord{}, repository.ErrSimilarityPairNotFound
	}
	f.updatedStatus = status
	f.updatedNote = note
	return repository.SimilarityPairRecord{
		ID:           id,
		ReviewStatus: status,
		ReviewNote:   note,
	}, nil
}

func TestSimilarityService_RunAnalysisAndReviewValidation(t *testing.T) {
	store := &fakeSimilarityStore{
		docs: []similarity.Document{
			{
				ID:          1,
				Name:        "Banpin",
				URL:         "https://banpin.bekasikab.go.id",
				Description: "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
				OPDName:     "Dinas Pendidikan",
			},
			{
				ID:          2,
				Name:        "Banpin",
				URL:         "https://banpin.bekasikab.go.id/",
				Description: "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
				OPDName:     "Disbudpora",
			},
		},
	}

	svc := NewSimilarityService(store)

	runRes, err := svc.RunAnalysis(context.Background())
	if err != nil {
		t.Fatalf("RunAnalysis error: %v", err)
	}
	if runRes.ServicesAnalyzed != 2 || runRes.PairsDetected != 1 || runRes.CategoryCounts.DuplikatEntri != 1 {
		t.Fatalf("hasil RunAnalysis tidak sesuai: %+v", runRes)
	}

	// Validasi filter tidak sah pada ListPairs.
	if _, err := svc.ListPairs(context.Background(), repository.SimilarityPairFilter{Category: "asal"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("diharapkan ErrValidation untuk kategori tak valid, dapat: %v", err)
	}

	// Validasi review status tak sah.
	admin := auth.Identity{UserID: 1, Role: auth.RoleAdminKominfo}
	if _, err := svc.UpdateReview(context.Background(), admin, 1, SimilarityReviewPayload{ReviewStatus: "pending"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("diharapkan ErrValidation untuk review_status tak valid, dapat: %v", err)
	}

	// Review sah tersimpan.
	note := "  Konfirmasi duplikat, ajukan penggabungan ke Disdik  "
	updated, err := svc.UpdateReview(context.Background(), admin, 1, SimilarityReviewPayload{
		ReviewStatus: similarity.ReviewDuplikatDikonfirmasi,
		ReviewNote:   &note,
	})
	if err != nil {
		t.Fatalf("UpdateReview sah gagal: %v", err)
	}
	if updated.ReviewStatus != similarity.ReviewDuplikatDikonfirmasi {
		t.Fatalf("ReviewStatus = %q", updated.ReviewStatus)
	}
	if store.updatedNote == nil || *store.updatedNote != "Konfirmasi duplikat, ajukan penggabungan ke Disdik" {
		t.Fatalf("ReviewNote tidak di-trim dengan benar: %v", store.updatedNote)
	}

	// Pasangan tidak ditemukan -> ErrNotFound.
	store.notFound = true
	if _, err := svc.UpdateReview(context.Background(), admin, 999, SimilarityReviewPayload{
		ReviewStatus: similarity.ReviewBedaFungsiAbaikan,
	}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("diharapkan ErrNotFound, dapat: %v", err)
	}
}
