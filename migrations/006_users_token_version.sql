-- =============================================================================
-- PRIMA — Migrasi 006: Revokasi Sesi JWT berbasis token_version
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/006_users_token_version.sql
-- Catatan : Transaksional, backward-compatible untuk seluruh akun eksisting.
-- =============================================================================

BEGIN;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE users
    DROP CONSTRAINT IF EXISTS chk_users_token_version_positive;

ALTER TABLE users
    ADD CONSTRAINT chk_users_token_version_positive
        CHECK (token_version >= 1);

COMMIT;
