-- =============================================================================
-- PRIMA — Migrasi 002: Metadata tambahan health_checks (final_url & ssl_issuer)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/002_health_checks_metadata.sql
-- =============================================================================

BEGIN;

ALTER TABLE health_checks
    ADD COLUMN IF NOT EXISTS final_url  VARCHAR(500),
    ADD COLUMN IF NOT EXISTS ssl_issuer VARCHAR(255);

COMMIT;
