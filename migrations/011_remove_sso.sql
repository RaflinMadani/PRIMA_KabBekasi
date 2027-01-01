-- =============================================================================
-- PRIMA — Migrasi 011: Hapus Total Fitur & Kolom SSO (OAuth2 / OIDC)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/011_remove_sso.sql
-- Catatan : Transaksional & idempoten. Mengembalikan tabel users sepenuhnya ke
--           autentikasi lokal (bcrypt + JWT HttpOnly cookie) sembari menjaga
--           seluruh kolom & indeks manajemen user lokal (email, role, opd_name,
--           is_active, token_version, must_change_password, uq_users_email,
--           chk_users_email_not_blank, idx_users_is_active, idx_users_opd_name).
-- =============================================================================

BEGIN;

-- 1. Guard: pastikan tidak ada akun yang masih memiliki password_hash NULL atau kosong
DO $$
DECLARE
    missing_password_count INTEGER;
BEGIN
    SELECT COUNT(*)
    INTO missing_password_count
    FROM users
    WHERE password_hash IS NULL OR btrim(password_hash) = '';

    IF missing_password_count > 0 THEN
        RAISE EXCEPTION 'Migrasi 011 gagal: masih ditemukan % akun pada tabel users tanpa password_hash yang valid. Tetapkan sandi lokal terlebih dahulu sebelum menghapus kolom SSO.', missing_password_count;
    END IF;
END $$;

-- 2. Hapus indeks unik subjek eksternal SSO
DROP INDEX IF EXISTS uq_users_external_subject;

-- 3. Hapus constraint & kolom terkait SSO
ALTER TABLE users
    DROP CONSTRAINT IF EXISTS chk_users_auth_provider,
    DROP CONSTRAINT IF EXISTS chk_users_auth_credentials,
    DROP COLUMN IF EXISTS auth_provider,
    DROP COLUMN IF EXISTS external_subject_id;

-- 4. Kembalikan password_hash menjadi wajib (NOT NULL) dan tidak boleh kosong
ALTER TABLE users
    ALTER COLUMN password_hash SET NOT NULL,
    DROP CONSTRAINT IF EXISTS chk_users_password_hash_not_blank;

ALTER TABLE users
    ADD CONSTRAINT chk_users_password_hash_not_blank
        CHECK (btrim(password_hash) <> '');

COMMIT;
