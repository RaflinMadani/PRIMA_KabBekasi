package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/errgroup"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/similarity"
)

// similaritySyncBatchChunkSize adalah jumlah baris UPSERT per pgx.Batch dalam satu transaksi SyncPairs.
const similaritySyncBatchChunkSize = 250

// ErrSimilarityPairNotFound dikembalikan bila pasangan kemiripan dengan ID tertentu tidak ditemukan.
var ErrSimilarityPairNotFound = errors.New("pasangan kemiripan tidak ditemukan")

// SimilarityServiceSnapshot adalah ringkasan layanan A atau B dalam hasil perbandingan kemiripan.
type SimilarityServiceSnapshot struct {
	ID              int64   `json:"id"`
	Name            string  `json:"name"`
	Acronym         *string `json:"acronym"`
	URL             *string `json:"url"`
	Description     string  `json:"description"`
	OPDName         string  `json:"opd_name"`
	Category        string  `json:"category"`
	LifecycleStatus string  `json:"lifecycle_status"`
}

// SimilarityPairRecord merepresentasikan satu pasangan kemiripan lengkap beserta detail layanan & status review.
type SimilarityPairRecord struct {
	ID                int64                     `json:"id"`
	ServiceAID        int64                     `json:"service_a_id"`
	ServiceBID        int64                     `json:"service_b_id"`
	ServiceA          SimilarityServiceSnapshot `json:"service_a"`
	ServiceB          SimilarityServiceSnapshot `json:"service_b"`
	CosineScore       float64                   `json:"cosine_score"`
	JaccardScore      float64                   `json:"jaccard_score"`
	CombinedScore     float64                   `json:"combined_score"`
	DescriptionCosine float64                   `json:"description_cosine"`
	Category          string                    `json:"category"`
	SharedKeywords    []string                  `json:"shared_keywords"`
	SameURL           bool                      `json:"same_url"`
	AlgorithmVersion  string                    `json:"algorithm_version"`
	ReviewStatus      string                    `json:"review_status"`
	ReviewNote        *string                   `json:"review_note"`
	ReviewedBy        *int64                    `json:"reviewed_by"`
	ReviewedByName    *string                   `json:"reviewed_by_name"`
	ReviewedAt        *time.Time                `json:"reviewed_at"`
	ComputedAt        time.Time                 `json:"computed_at"`
}

// SimilarityCategoryCounts merangkum jumlah pasangan berdasarkan kategori bisnis.
type SimilarityCategoryCounts struct {
	DuplikatEntri       int `json:"duplikat_entri"`
	IndikasiCopyPaste   int `json:"indikasi_copy_paste"`
	PotensiIrisanFungsi int `json:"potensi_irisan_fungsi"`
}

// SimilarityReviewCounts merangkum jumlah pasangan berdasarkan status tinjauan manusia.
type SimilarityReviewCounts struct {
	PerluDitinjau              int `json:"perlu_ditinjau"`
	DuplikatDikonfirmasi       int `json:"duplikat_dikonfirmasi"`
	IrisanRekomendasiIntegrasi int `json:"irisan_rekomendasi_integrasi"`
	BedaFungsiAbaikan          int `json:"beda_fungsi_abaikan"`
}

// SimilaritySummary adalah agregasi ringkas tabel similarity_pairs.
type SimilaritySummary struct {
	TotalPairs     int                      `json:"total_pairs"`
	CategoryCounts SimilarityCategoryCounts `json:"category_counts"`
	ReviewCounts   SimilarityReviewCounts   `json:"review_counts"`
	LastComputedAt *time.Time               `json:"last_computed_at"`
}

// SimilarityPairFilter menyimpan parameter filter & pagination untuk GET /api/v1/similarity/pairs.
type SimilarityPairFilter struct {
	Category     string
	ReviewStatus string
	Search       string
	Page         int
	PerPage      int
}

// SimilarityRepository menangani akses data untuk tabel similarity_pairs.
type SimilarityRepository struct {
	pool *pgxpool.Pool
}

// NewSimilarityRepository membuat SimilarityRepository.
func NewSimilarityRepository(pool *pgxpool.Pool) *SimilarityRepository {
	return &SimilarityRepository{pool: pool}
}

// ListActiveForSimilarity mengambil seluruh layanan aktif (non-arsip) untuk diproses oleh mesin kemiripan.
func (r *SimilarityRepository) ListActiveForSimilarity(ctx context.Context) ([]similarity.Document, error) {
	const q = `
		SELECT
			id,
			name,
			COALESCE(acronym, ''),
			COALESCE(url, ''),
			description,
			opd_name
		FROM services
		WHERE lifecycle_status <> 'diarsipkan'
		ORDER BY id ASC`

	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	docs := make([]similarity.Document, 0)
	for rows.Next() {
		var d similarity.Document
		if err := rows.Scan(&d.ID, &d.Name, &d.Acronym, &d.URL, &d.Description, &d.OPDName); err != nil {
			return nil, err
		}
		docs = append(docs, d)
	}
	return docs, rows.Err()
}

type similarityUpsertRow struct {
	serviceAID        int64
	serviceBID        int64
	cosineScore       float64
	jaccardScore      float64
	combinedScore     float64
	descriptionCosine float64
	category          string
	sharedKeywords    []string
	sameURL           bool
	algorithmVersion  string
}

func prepareSimilarityUpsertRows(pairs []similarity.PairResult) []similarityUpsertRow {
	rows := make([]similarityUpsertRow, 0, len(pairs))
	for _, p := range pairs {
		aID, bID := p.ServiceAID, p.ServiceBID
		if aID > bID {
			aID, bID = bID, aID
		}
		if aID == bID {
			continue
		}
		keywords := p.SharedKeywords
		if keywords == nil {
			keywords = []string{}
		}
		rows = append(rows, similarityUpsertRow{
			serviceAID:        aID,
			serviceBID:        bID,
			cosineScore:       p.CosineScore,
			jaccardScore:      p.JaccardScore,
			combinedScore:     p.CombinedScore,
			descriptionCosine: p.DescriptionCosine,
			category:          p.Category,
			sharedKeywords:    keywords,
			sameURL:           p.SameURL,
			algorithmVersion:  p.AlgorithmVersion,
		})
	}
	return rows
}

type batchSender interface {
	SendBatch(ctx context.Context, b *pgx.Batch) pgx.BatchResults
}

func execSimilarityUpsertBatches(
	ctx context.Context,
	sender batchSender,
	upsertQ string,
	rows []similarityUpsertRow,
	computedAt time.Time,
	chunkSize int,
) (int, error) {
	if chunkSize <= 0 {
		chunkSize = similaritySyncBatchChunkSize
	}
	upserted := 0
	for start := 0; start < len(rows); start += chunkSize {
		end := start + chunkSize
		if end > len(rows) {
			end = len(rows)
		}
		chunk := rows[start:end]

		batch := &pgx.Batch{}
		for _, row := range chunk {
			batch.Queue(upsertQ,
				row.serviceAID, row.serviceBID,
				row.cosineScore, row.jaccardScore, row.combinedScore, row.descriptionCosine,
				row.category, row.sharedKeywords, row.sameURL, row.algorithmVersion, computedAt,
			)
		}

		br := sender.SendBatch(ctx, batch)
		for i := range chunk {
			if _, err := br.Exec(); err != nil {
				_ = br.Close()
				return 0, fmt.Errorf("gagal upsert similarity pair batch baris #%d: %w", start+i+1, err)
			}
		}
		if err := br.Close(); err != nil {
			return 0, fmt.Errorf("menutup batch similarity pairs: %w", err)
		}
		upserted += len(chunk)
	}
	return upserted, nil
}

// SyncPairs melakukan UPSERT pasangan hasil analisis terbaru menggunakan pgx.Batch per chunk
// sambil mempertahankan keputusan review manusia (review_status, review_note, reviewed_by, reviewed_at)
// dan membersihkan pasangan lama yang belum ditinjau namun kini sudah di bawah ambang batas.
func (r *SimilarityRepository) SyncPairs(ctx context.Context, pairs []similarity.PairResult, computedAt time.Time) (int, int, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	const upsertQ = `
		INSERT INTO similarity_pairs (
			service_a_id,
			service_b_id,
			cosine_score,
			jaccard_score,
			combined_score,
			description_cosine,
			category,
			shared_keywords,
			same_url,
			algorithm_version,
			review_status,
			computed_at
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'perlu_ditinjau', $11
		)
		ON CONFLICT (service_a_id, service_b_id) DO UPDATE SET
			cosine_score       = EXCLUDED.cosine_score,
			jaccard_score      = EXCLUDED.jaccard_score,
			combined_score     = EXCLUDED.combined_score,
			description_cosine = EXCLUDED.description_cosine,
			category           = EXCLUDED.category,
			shared_keywords    = EXCLUDED.shared_keywords,
			same_url           = EXCLUDED.same_url,
			algorithm_version  = EXCLUDED.algorithm_version,
			computed_at        = EXCLUDED.computed_at`

	prepared := prepareSimilarityUpsertRows(pairs)
	upserted, err := execSimilarityUpsertBatches(ctx, tx, upsertQ, prepared, computedAt, similaritySyncBatchChunkSize)
	if err != nil {
		return 0, 0, err
	}

	// Bersihkan pasangan lama yang belum ditinjau manusia (perlu_ditinjau) dan tidak muncul lagi di run ini.
	// Pasangan yang sudah diberi keputusan review manusia tetap dipertahankan sebagai jejak keputusan.
	tag, err := tx.Exec(ctx, `
		DELETE FROM similarity_pairs
		WHERE review_status = 'perlu_ditinjau'
		  AND computed_at < $1`, computedAt)
	if err != nil {
		return 0, 0, err
	}
	staleRemoved := int(tag.RowsAffected())

	if err := tx.Commit(ctx); err != nil {
		return 0, 0, err
	}
	return upserted, staleRemoved, nil
}

const similarityPairSelect = `
	SELECT
		sp.id,
		sp.service_a_id,
		sp.service_b_id,
		sa.id, sa.name, sa.acronym, sa.url, sa.description, sa.opd_name, sa.category, sa.lifecycle_status,
		sb.id, sb.name, sb.acronym, sb.url, sb.description, sb.opd_name, sb.category, sb.lifecycle_status,
		sp.cosine_score::DOUBLE PRECISION,
		sp.jaccard_score::DOUBLE PRECISION,
		sp.combined_score::DOUBLE PRECISION,
		sp.description_cosine::DOUBLE PRECISION,
		sp.category,
		COALESCE(sp.shared_keywords, '{}'),
		sp.same_url,
		sp.algorithm_version,
		sp.review_status,
		sp.review_note,
		sp.reviewed_by,
		u.full_name,
		sp.reviewed_at,
		sp.computed_at
	FROM similarity_pairs sp
	JOIN services sa ON sa.id = sp.service_a_id
	JOIN services sb ON sb.id = sp.service_b_id
	LEFT JOIN users u ON u.id = sp.reviewed_by`

func scanSimilarityPair(row pgx.Row) (SimilarityPairRecord, error) {
	var rec SimilarityPairRecord
	err := row.Scan(
		&rec.ID,
		&rec.ServiceAID,
		&rec.ServiceBID,
		&rec.ServiceA.ID, &rec.ServiceA.Name, &rec.ServiceA.Acronym, &rec.ServiceA.URL,
		&rec.ServiceA.Description, &rec.ServiceA.OPDName, &rec.ServiceA.Category, &rec.ServiceA.LifecycleStatus,
		&rec.ServiceB.ID, &rec.ServiceB.Name, &rec.ServiceB.Acronym, &rec.ServiceB.URL,
		&rec.ServiceB.Description, &rec.ServiceB.OPDName, &rec.ServiceB.Category, &rec.ServiceB.LifecycleStatus,
		&rec.CosineScore,
		&rec.JaccardScore,
		&rec.CombinedScore,
		&rec.DescriptionCosine,
		&rec.Category,
		&rec.SharedKeywords,
		&rec.SameURL,
		&rec.AlgorithmVersion,
		&rec.ReviewStatus,
		&rec.ReviewNote,
		&rec.ReviewedBy,
		&rec.ReviewedByName,
		&rec.ReviewedAt,
		&rec.ComputedAt,
	)
	if rec.SharedKeywords == nil {
		rec.SharedKeywords = []string{}
	}
	return rec, err
}

// ListPairs mengambil daftar pasangan mirip terpaginasi, terurut dari skor gabungan tertinggi,
// disertai ringkasan agregasi kategori & status review secara paralel.
func (r *SimilarityRepository) ListPairs(ctx context.Context, filter SimilarityPairFilter) ([]SimilarityPairRecord, int, SimilaritySummary, error) {
	where := make([]string, 0, 3)
	baseArgs := make([]any, 0, 3)

	if filter.Category != "" {
		baseArgs = append(baseArgs, filter.Category)
		where = append(where, fmt.Sprintf("sp.category = $%d", len(baseArgs)))
	}
	if filter.ReviewStatus != "" {
		baseArgs = append(baseArgs, filter.ReviewStatus)
		where = append(where, fmt.Sprintf("sp.review_status = $%d", len(baseArgs)))
	}
	hasSearch := false
	if q := strings.TrimSpace(filter.Search); q != "" {
		hasSearch = true
		baseArgs = append(baseArgs, ilikeContainsPattern(q))
		idx := len(baseArgs)
		where = append(where, fmt.Sprintf(
			`(sa.name ILIKE $%d ESCAPE '\' OR sb.name ILIKE $%d ESCAPE '\' OR sa.opd_name ILIKE $%d ESCAPE '\' OR sb.opd_name ILIKE $%d ESCAPE '\' OR COALESCE(sa.url, '') ILIKE $%d ESCAPE '\' OR COALESCE(sb.url, '') ILIKE $%d ESCAPE '\')`,
			idx, idx, idx, idx, idx, idx,
		))
	}

	clause := ""
	if len(where) > 0 {
		clause = "WHERE " + strings.Join(where, " AND ")
	}

	countQ := `SELECT COUNT(*) FROM similarity_pairs sp ` + clause
	if hasSearch {
		countQ = `
			SELECT COUNT(*)
			FROM similarity_pairs sp
			JOIN services sa ON sa.id = sp.service_a_id
			JOIN services sb ON sb.id = sp.service_b_id ` + clause
	}

	offset := (filter.Page - 1) * filter.PerPage
	countArgs := append([]any(nil), baseArgs...)
	listArgs := append(append([]any(nil), baseArgs...), filter.PerPage, offset)
	listQ := fmt.Sprintf(
		"%s %s ORDER BY sp.combined_score DESC, sp.cosine_score DESC, sp.id ASC LIMIT $%d OFFSET $%d",
		similarityPairSelect, clause, len(listArgs)-1, len(listArgs),
	)

	var (
		summary SimilaritySummary
		total   int
		items   []SimilarityPairRecord
	)

	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		var err error
		summary, err = r.GetSummary(gctx)
		return err
	})
	g.Go(func() error {
		return r.pool.QueryRow(gctx, countQ, countArgs...).Scan(&total)
	})
	g.Go(func() error {
		rows, err := r.pool.Query(gctx, listQ, listArgs...)
		if err != nil {
			return err
		}
		defer rows.Close()

		scanned := make([]SimilarityPairRecord, 0)
		for rows.Next() {
			rec, scanErr := scanSimilarityPair(rows)
			if scanErr != nil {
				return scanErr
			}
			scanned = append(scanned, rec)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		items = scanned
		return nil
	})

	if err := g.Wait(); err != nil {
		return nil, 0, SimilaritySummary{}, err
	}

	return items, total, summary, nil
}

// ListAllPairsForExport mengembalikan seluruh pasangan kemiripan yang cocok filter untuk ekspor CSV.
func (r *SimilarityRepository) ListAllPairsForExport(ctx context.Context, filter SimilarityPairFilter) ([]SimilarityPairRecord, error) {
	where := make([]string, 0, 3)
	args := make([]any, 0, 3)

	if filter.Category != "" {
		args = append(args, filter.Category)
		where = append(where, fmt.Sprintf("sp.category = $%d", len(args)))
	}
	if filter.ReviewStatus != "" {
		args = append(args, filter.ReviewStatus)
		where = append(where, fmt.Sprintf("sp.review_status = $%d", len(args)))
	}
	if q := strings.TrimSpace(filter.Search); q != "" {
		args = append(args, ilikeContainsPattern(q))
		idx := len(args)
		where = append(where, fmt.Sprintf(
			`(sa.name ILIKE $%d ESCAPE '\' OR sb.name ILIKE $%d ESCAPE '\' OR sa.opd_name ILIKE $%d ESCAPE '\' OR sb.opd_name ILIKE $%d ESCAPE '\' OR COALESCE(sa.url, '') ILIKE $%d ESCAPE '\' OR COALESCE(sb.url, '') ILIKE $%d ESCAPE '\')`,
			idx, idx, idx, idx, idx, idx,
		))
	}

	clause := ""
	if len(where) > 0 {
		clause = "WHERE " + strings.Join(where, " AND ")
	}

	q := fmt.Sprintf(
		"%s %s ORDER BY sp.combined_score DESC, sp.cosine_score DESC, sp.id ASC",
		similarityPairSelect, clause,
	)

	rows, err := r.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]SimilarityPairRecord, 0)
	for rows.Next() {
		rec, err := scanSimilarityPair(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, rec)
	}
	return items, rows.Err()
}

// GetSummary mengembalikan rekap jumlah pasangan berdasarkan kategori dan status review.
func (r *SimilarityRepository) GetSummary(ctx context.Context) (SimilaritySummary, error) {
	const q = `
		SELECT
			COUNT(*)::INT AS total_pairs,
			COUNT(*) FILTER (WHERE category = 'duplikat_entri')::INT,
			COUNT(*) FILTER (WHERE category = 'indikasi_copy_paste')::INT,
			COUNT(*) FILTER (WHERE category = 'potensi_irisan_fungsi')::INT,
			COUNT(*) FILTER (WHERE review_status = 'perlu_ditinjau')::INT,
			COUNT(*) FILTER (WHERE review_status = 'duplikat_dikonfirmasi')::INT,
			COUNT(*) FILTER (WHERE review_status = 'irisan_rekomendasi_integrasi')::INT,
			COUNT(*) FILTER (WHERE review_status = 'beda_fungsi_abaikan')::INT,
			MAX(computed_at)
		FROM similarity_pairs`

	var s SimilaritySummary
	err := r.pool.QueryRow(ctx, q).Scan(
		&s.TotalPairs,
		&s.CategoryCounts.DuplikatEntri,
		&s.CategoryCounts.IndikasiCopyPaste,
		&s.CategoryCounts.PotensiIrisanFungsi,
		&s.ReviewCounts.PerluDitinjau,
		&s.ReviewCounts.DuplikatDikonfirmasi,
		&s.ReviewCounts.IrisanRekomendasiIntegrasi,
		&s.ReviewCounts.BedaFungsiAbaikan,
		&s.LastComputedAt,
	)
	return s, err
}

// UpdateReview memperbarui status tinjauan manusia dan catatan untuk satu pasangan kemiripan.
func (r *SimilarityRepository) UpdateReview(ctx context.Context, id int64, status string, note *string, reviewerID int64) (SimilarityPairRecord, error) {
	var err error
	if status == similarity.ReviewPerluDitinjau {
		tag, execErr := r.pool.Exec(ctx, `
			UPDATE similarity_pairs
			SET review_status = $1,
			    review_note   = $2,
			    reviewed_by   = NULL,
			    reviewed_at   = NULL
			WHERE id = $3`, status, note, id)
		if execErr != nil {
			return SimilarityPairRecord{}, execErr
		}
		if tag.RowsAffected() == 0 {
			return SimilarityPairRecord{}, ErrSimilarityPairNotFound
		}
	} else {
		tag, execErr := r.pool.Exec(ctx, `
			UPDATE similarity_pairs
			SET review_status = $1,
			    review_note   = $2,
			    reviewed_by   = $3,
			    reviewed_at   = now()
			WHERE id = $4`, status, note, reviewerID, id)
		if execErr != nil {
			return SimilarityPairRecord{}, execErr
		}
		if tag.RowsAffected() == 0 {
			return SimilarityPairRecord{}, ErrSimilarityPairNotFound
		}
	}

	rec, err := scanSimilarityPair(r.pool.QueryRow(ctx, similarityPairSelect+" WHERE sp.id = $1", id))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SimilarityPairRecord{}, ErrSimilarityPairNotFound
		}
		return SimilarityPairRecord{}, err
	}
	return rec, nil
}
