-- =============================================================================
-- PRIMA — Migrasi 003: Metadata & Status Tinjauan similarity_pairs (Pilar 3)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/003_similarity_metadata.sql
-- Catatan : Tetap kompatibel dengan 001_init_schema.sql dan bersifat transaksional.
-- =============================================================================

BEGIN;

-- 1. Tambah kolom metadata temuan kemiripan fungsi
ALTER TABLE similarity_pairs
    ADD COLUMN IF NOT EXISTS category           VARCHAR(30)  NOT NULL DEFAULT 'potensi_irisan_fungsi',
    ADD COLUMN IF NOT EXISTS shared_keywords    TEXT[]       NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS description_cosine NUMERIC(5,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS same_url           BOOLEAN      NOT NULL DEFAULT FALSE;

-- 2. Perbarui constraint & ukuran kolom review_status ke istilah tinjauan resmi
ALTER TABLE similarity_pairs
    DROP CONSTRAINT IF EXISTS chk_similarity_pairs_review_status,
    DROP CONSTRAINT IF EXISTS chk_similarity_pairs_review_complete,
    DROP CONSTRAINT IF EXISTS chk_similarity_pairs_category,
    DROP CONSTRAINT IF EXISTS chk_similarity_pairs_description_cosine;

ALTER TABLE similarity_pairs
    ALTER COLUMN review_status TYPE VARCHAR(40),
    ALTER COLUMN review_status SET DEFAULT 'perlu_ditinjau';

-- Migrasi nilai lama bila sebelumnya sudah ada data pada tabel
UPDATE similarity_pairs
SET review_status = CASE review_status
    WHEN 'pending'               THEN 'perlu_ditinjau'
    WHEN 'confirmed_overlap'     THEN 'duplikat_dikonfirmasi'
    WHEN 'consolidation_planned' THEN 'irisan_rekomendasi_integrasi'
    WHEN 'not_overlap'           THEN 'beda_fungsi_abaikan'
    ELSE review_status
END
WHERE review_status IN ('pending', 'confirmed_overlap', 'consolidation_planned', 'not_overlap');

ALTER TABLE similarity_pairs
    ADD CONSTRAINT chk_similarity_pairs_category
        CHECK (category IN ('duplikat_entri', 'indikasi_copy_paste', 'potensi_irisan_fungsi')),
    ADD CONSTRAINT chk_similarity_pairs_description_cosine
        CHECK (description_cosine BETWEEN 0 AND 1),
    ADD CONSTRAINT chk_similarity_pairs_review_status
        CHECK (review_status IN (
            'perlu_ditinjau',
            'duplikat_dikonfirmasi',
            'irisan_rekomendasi_integrasi',
            'beda_fungsi_abaikan'
        )),
    ADD CONSTRAINT chk_similarity_pairs_review_complete
        CHECK (review_status = 'perlu_ditinjau' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL));

CREATE INDEX IF NOT EXISTS idx_similarity_pairs_category_score
    ON similarity_pairs (category, combined_score DESC);

COMMIT;
