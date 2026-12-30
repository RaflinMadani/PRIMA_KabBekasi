-- =============================================================================
-- PRIMA — Migrasi 005: Manajemen User Lengkap & Kesiapan SSO (OAuth2 / OIDC)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/005_users_management_and_sso.sql
-- Catatan : Transaksional, backward-compatible dengan akun lokal 001-004,
--           menjaga ON DELETE RESTRICT pada tickets & ticket_logs.
-- =============================================================================

BEGIN;

-- 1. Tambah kolom identitas & penyedia autentikasi pada tabel users
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email               VARCHAR(160),
    ADD COLUMN IF NOT EXISTS auth_provider       VARCHAR(20)  NOT NULL DEFAULT 'local',
    ADD COLUMN IF NOT EXISTS external_subject_id VARCHAR(255);

-- 2. Buat password_hash nullable khusus akun auth_provider = 'sso'
ALTER TABLE users
    ALTER COLUMN password_hash DROP NOT NULL;

-- 3. Normalisasi email kosong menjadi NULL sebelum memasang constraint & unique index
UPDATE users
SET email = NULL
WHERE email IS NOT NULL AND btrim(email) = '';

UPDATE users
SET external_subject_id = NULL
WHERE external_subject_id IS NOT NULL AND btrim(external_subject_id) = '';

-- 4. Constraint integritas email, auth_provider, dan kredensial sesuai penyedia autentikasi
ALTER TABLE users
    DROP CONSTRAINT IF EXISTS chk_users_email_not_blank,
    DROP CONSTRAINT IF EXISTS chk_users_auth_provider,
    DROP CONSTRAINT IF EXISTS chk_users_auth_credentials;

ALTER TABLE users
    ADD CONSTRAINT chk_users_email_not_blank
        CHECK (email IS NULL OR btrim(email) <> ''),
    ADD CONSTRAINT chk_users_auth_provider
        CHECK (auth_provider IN ('local', 'sso')),
    ADD CONSTRAINT chk_users_auth_credentials
        CHECK (
            (auth_provider = 'local' AND password_hash IS NOT NULL AND btrim(password_hash) <> '')
            OR
            (auth_provider = 'sso' AND external_subject_id IS NOT NULL AND btrim(external_subject_id) <> '')
        );

-- 5. Indeks unik parsial & indeks filter manajemen user
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email
    ON users (lower(email))
    WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_external_subject
    ON users (auth_provider, external_subject_id)
    WHERE external_subject_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_is_active
    ON users (is_active);

CREATE INDEX IF NOT EXISTS idx_users_opd_name
    ON users (opd_name)
    WHERE opd_name IS NOT NULL;

COMMIT;
