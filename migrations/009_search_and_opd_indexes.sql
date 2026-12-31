-- =============================================================================
-- PRIMA — Migrasi 009: Functional Index OPD & Trigram Search GIN Index (Fase 2)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/009_search_and_opd_indexes.sql
-- Catatan :
--   1. Migrasi bersifat transaksional dan idempoten (IF NOT EXISTS).
--   2. Prasyarat Privilege PostgreSQL:
--      Ekstensi `pg_trgm` merupakan trusted extension sejak PostgreSQL 13+,
--      sehingga dapat dipasang oleh pemilik database (DB owner) yang memiliki
--      hak `CREATE` pada database. Pada lingkungan PostgreSQL terproteksi ketat
--      di mana user aplikasi tidak memiliki privilege `CREATE` pada database,
--      jalankan perintah berikut sekali oleh akun superuser sebelum migrasi:
--          CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- =============================================================================

BEGIN;

-- 1. Aktifkan ekstensi trigram untuk mengakselerasi pencarian substring ILIKE '%...%' ESCAPE '\'
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Functional index normalisasi nama OPD agar selaras dengan filter RBAC & pencarian OPD
CREATE INDEX IF NOT EXISTS idx_services_opd_norm
    ON services (lower(btrim(opd_name)));

CREATE INDEX IF NOT EXISTS idx_users_opd_norm
    ON users (lower(COALESCE(btrim(opd_name), '')));

-- 3. GIN trigram index pada kolom pencarian teks utama (services & tickets)
CREATE INDEX IF NOT EXISTS idx_services_name_trgm
    ON services USING GIN (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_services_opd_name_trgm
    ON services USING GIN (opd_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_tickets_title_trgm
    ON tickets USING GIN (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_tickets_ticket_code_trgm
    ON tickets USING GIN (ticket_code gin_trgm_ops);

-- 4. Index komposit pembersihan pasangan lama pada SimilarityRepository.SyncPairs
CREATE INDEX IF NOT EXISTS idx_similarity_pairs_review_computed
    ON similarity_pairs (review_status, computed_at);

COMMIT;
