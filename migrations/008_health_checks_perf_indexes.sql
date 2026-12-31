-- =============================================================================
-- PRIMA — Migrasi 008: Index Performa health_checks (Fase 1)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/008_health_checks_perf_indexes.sql
-- Catatan : Transaksional, idempoten, selaras dengan query MAX(checked_at)
--           dan LATERAL ORDER BY checked_at DESC, id DESC LIMIT 1.
-- =============================================================================

BEGIN;

-- 1. Index khusus MAX(checked_at) pada Dashboard Summary (menghindari full table scan)
CREATE INDEX IF NOT EXISTS idx_health_checks_checked_at
    ON health_checks (checked_at DESC);

-- 2. Selaraskan index riwayat per layanan dengan tie-breaker id DESC
DROP INDEX IF EXISTS idx_health_checks_service_time;
CREATE INDEX idx_health_checks_service_time
    ON health_checks (service_id, checked_at DESC, id DESC);

COMMIT;
