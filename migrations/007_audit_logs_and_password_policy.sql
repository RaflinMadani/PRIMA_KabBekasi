-- =============================================================================
-- PRIMA — Migrasi 007: Audit Logs Append-Only & Kebijakan Force Change Password
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/007_audit_logs_and_password_policy.sql
-- Catatan : Transaksional, backward-compatible untuk seluruh akun eksisting.
-- =============================================================================

BEGIN;

-- 1. Flag wajib ganti password pasca reset oleh Admin Kominfo
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Tabel audit_logs bersifat append-only untuk forensik keamanan & manajemen user
CREATE TABLE IF NOT EXISTS audit_logs (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id   BIGINT REFERENCES users (id) ON DELETE SET NULL,
    actor_username  VARCHAR(80),
    action          VARCHAR(50) NOT NULL,
    target_type     VARCHAR(40),
    target_id       VARCHAR(64),
    ip_address      VARCHAR(64),
    user_agent      VARCHAR(300),
    status          VARCHAR(16) NOT NULL,
    summary         TEXT        NOT NULL DEFAULT '',
    metadata        JSONB       NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_audit_logs_action_not_blank
        CHECK (btrim(action) <> ''),
    CONSTRAINT chk_audit_logs_status
        CHECK (status IN ('success', 'failure'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
    ON audit_logs (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_time
    ON audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_user_id
    ON audit_logs (actor_user_id, created_at DESC)
    WHERE actor_user_id IS NOT NULL;

-- Cegah modifikasi atau penghapusan baris audit_logs (append-only)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs bersifat append-only: % tidak diizinkan', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;

CREATE TRIGGER trg_audit_logs_append_only
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

COMMIT;
