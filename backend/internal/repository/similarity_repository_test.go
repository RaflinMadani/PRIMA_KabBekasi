package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/similarity"
)

type fakeBatchResults struct {
	pgx.BatchResults
	remaining int
	failAtIdx int
	execCount int
	closed    bool
}

func (f *fakeBatchResults) Exec() (pgconn.CommandTag, error) {
	idx := f.execCount
	f.execCount++
	if f.failAtIdx >= 0 && idx == f.failAtIdx {
		return pgconn.CommandTag{}, errors.New("simulasi gagal exec batch")
	}
	return pgconn.NewCommandTag("INSERT 0 1"), nil
}

func (f *fakeBatchResults) Query() (pgx.Rows, error) {
	return nil, errors.New("tidak didukung")
}

func (f *fakeBatchResults) QueryRow() pgx.Row {
	return nil
}

func (f *fakeBatchResults) Close() error {
	f.closed = true
	return nil
}

type recordingBatchSender struct {
	chunkSizes []int
	results    []*fakeBatchResults
	failBatch  int
	failRowIdx int
}

func (s *recordingBatchSender) SendBatch(_ context.Context, b *pgx.Batch) pgx.BatchResults {
	batchIdx := len(s.chunkSizes)
	s.chunkSizes = append(s.chunkSizes, b.Len())
	failAt := -1
	if s.failBatch == batchIdx {
		failAt = s.failRowIdx
	}
	res := &fakeBatchResults{
		remaining: b.Len(),
		failAtIdx: failAt,
	}
	s.results = append(s.results, res)
	return res
}

func TestPrepareSimilarityUpsertRows(t *testing.T) {
	pairs := []similarity.PairResult{
		{ServiceAID: 9, ServiceBID: 3, CombinedScore: 0.88, Category: "duplikat_entri"},
		{ServiceAID: 5, ServiceBID: 5, CombinedScore: 1.00, Category: "duplikat_entri"}, // harus dilewati
		{ServiceAID: 1, ServiceBID: 4, CombinedScore: 0.62, Category: "potensi_irisan_fungsi", SharedKeywords: []string{"pajak"}},
	}

	rows := prepareSimilarityUpsertRows(pairs)
	if len(rows) != 2 {
		t.Fatalf("diharapkan 2 baris valid, dapat %d", len(rows))
	}
	if rows[0].serviceAID != 3 || rows[0].serviceBID != 9 {
		t.Fatalf("urutan ID tidak dinormalisasi a<b: (%d, %d)", rows[0].serviceAID, rows[0].serviceBID)
	}
	if rows[0].sharedKeywords == nil || len(rows[0].sharedKeywords) != 0 {
		t.Fatalf("sharedKeywords nil seharusnya dinormalisasi menjadi slice kosong: %#v", rows[0].sharedKeywords)
	}
	if rows[1].serviceAID != 1 || rows[1].serviceBID != 4 || len(rows[1].sharedKeywords) != 1 {
		t.Fatalf("baris kedua tidak sesuai: %+v", rows[1])
	}
}

func TestExecSimilarityUpsertBatches_ChunkingAndErrorHandling(t *testing.T) {
	const totalRows = 610
	pairs := make([]similarity.PairResult, 0, totalRows)
	for i := 1; i <= totalRows; i++ {
		pairs = append(pairs, similarity.PairResult{
			ServiceAID:       int64(i),
			ServiceBID:       int64(i + 1000),
			CosineScore:      0.7,
			JaccardScore:     0.6,
			CombinedScore:    0.67,
			Category:         "potensi_irisan_fungsi",
			AlgorithmVersion: "tfidf-cj-v1",
		})
	}
	rows := prepareSimilarityUpsertRows(pairs)

	t.Run("splits into chunks of 250 and closes every batch", func(t *testing.T) {
		sender := &recordingBatchSender{failBatch: -1}
		upserted, err := execSimilarityUpsertBatches(context.Background(), sender, "INSERT ...", rows, time.Now().UTC(), 250)
		if err != nil {
			t.Fatalf("execSimilarityUpsertBatches error: %v", err)
		}
		if upserted != totalRows {
			t.Fatalf("upserted = %d, want %d", upserted, totalRows)
		}
		wantChunks := []int{250, 250, 110}
		if len(sender.chunkSizes) != len(wantChunks) {
			t.Fatalf("jumlah chunk = %d, want %d (%v)", len(sender.chunkSizes), len(wantChunks), sender.chunkSizes)
		}
		for i, w := range wantChunks {
			if sender.chunkSizes[i] != w {
				t.Fatalf("chunk[%d] size = %d, want %d", i, sender.chunkSizes[i], w)
			}
			if !sender.results[i].closed {
				t.Fatalf("batch results chunk[%d] belum ditutup", i)
			}
		}
	})

	t.Run("closes batch and returns indexed error on failure", func(t *testing.T) {
		sender := &recordingBatchSender{failBatch: 1, failRowIdx: 3}
		_, err := execSimilarityUpsertBatches(context.Background(), sender, "INSERT ...", rows, time.Now().UTC(), 250)
		if err == nil {
			t.Fatal("diharapkan error saat batch kedua gagal, dapat nil")
		}
		if len(sender.results) != 2 || !sender.results[1].closed {
			t.Fatal("BatchResults pada chunk yang gagal wajib tetap di-Close()")
		}
	})
}
