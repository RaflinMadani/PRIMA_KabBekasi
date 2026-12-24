-- =============================================================================
-- PRIMA — Migrasi 004: Metadata Tiket, Anti-Duplikasi Aktif & Audit Log (Pilar 4)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/004_tickets_metadata.sql
-- Catatan : Tetap kompatibel dengan 001_init_schema.sql, menjaga trigger
--           append-only pada ticket_logs dan constraint ON DELETE RESTRICT.
-- =============================================================================

BEGIN;

-- 1. Sequence terjamin aman untuk kode tiket berformat INC-YYYY-0001
CREATE SEQUENCE IF NOT EXISTS seq_ticket_code START WITH 1 INCREMENT BY 1;

-- 2. Tambah kolom referensi opsional antar pilar & timestamp eskalasi CSIRT
ALTER TABLE tickets
    ADD COLUMN IF NOT EXISTS source             VARCHAR(30) NOT NULL DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS similarity_pair_id BIGINT REFERENCES similarity_pairs (id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS hygiene_issue_type VARCHAR(40),
    ADD COLUMN IF NOT EXISTS escalated_at       TIMESTAMPTZ;

ALTER TABLE tickets
    DROP CONSTRAINT IF EXISTS chk_tickets_source,
    DROP CONSTRAINT IF EXISTS chk_tickets_hygiene_issue_type;

ALTER TABLE tickets
    ADD CONSTRAINT chk_tickets_source
        CHECK (source IN ('manual', 'health_check', 'data_hygiene', 'similarity')),
    ADD CONSTRAINT chk_tickets_hygiene_issue_type
        CHECK (hygiene_issue_type IS NULL OR hygiene_issue_type IN (
            'missing_or_invalid_url',
            'duplicate_url',
            'duplicate_name',
            'missing_pic',
            'short_or_missing_description',
            'dead_url',
            'metadata_mismatch'
        ));

CREATE INDEX IF NOT EXISTS idx_tickets_source ON tickets (source);
CREATE INDEX IF NOT EXISTS idx_tickets_similarity_pair_id ON tickets (similarity_pair_id) WHERE similarity_pair_id IS NOT NULL;

-- 3. Proteksi tingkat database terhadap duplikasi tiket aktif (open / in_progress)
--    untuk layanan & kategori masalah yang sama.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tickets_active_service_category
    ON tickets (service_id, category)
    WHERE status IN ('open', 'in_progress');

-- 4. Perluas aksi log agar perubahan prioritas tercatat eksplisit di audit trail
--    tanpa menyentuh trigger append-only trg_ticket_logs_append_only.
ALTER TABLE ticket_logs
    DROP CONSTRAINT IF EXISTS chk_ticket_logs_action;

ALTER TABLE ticket_logs
    ADD CONSTRAINT chk_ticket_logs_action
        CHECK (action IN ('created', 'status_changed', 'assigned', 'escalated', 'priority_changed', 'commented'));

COMMIT;
