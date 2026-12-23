-- =============================================================================
-- PRIMA — Migrasi 001: Skema Awal (6 tabel inti)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/001_init_schema.sql
-- Catatan : Migrasi bersifat transaksional (semua berhasil atau tidak sama sekali).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Fungsi utilitas: perbarui kolom updated_at secara otomatis
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. users — akun & role
-- -----------------------------------------------------------------------------
CREATE TABLE users (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username        VARCHAR(50)  NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    full_name       VARCHAR(120) NOT NULL,
    role            VARCHAR(20)  NOT NULL DEFAULT 'operator_opd',
    opd_name        VARCHAR(160),
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT chk_users_username_format
        CHECK (username ~ '^[a-z0-9_.]{3,50}$'),
    CONSTRAINT chk_users_role
        CHECK (role IN ('admin_kominfo', 'tim_csirt', 'operator_opd')),
    CONSTRAINT chk_users_operator_has_opd
        CHECK (role <> 'operator_opd' OR opd_name IS NOT NULL)
);

CREATE UNIQUE INDEX uq_users_username ON users (lower(username));
CREATE INDEX idx_users_role ON users (role);

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. services — katalog layanan digital
--    name & url sengaja TIDAK unik: duplikat dideteksi oleh Data Hygiene Audit.
-- -----------------------------------------------------------------------------
CREATE TABLE services (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                VARCHAR(160) NOT NULL,
    acronym             VARCHAR(40),
    url                 VARCHAR(255),
    description         TEXT         NOT NULL DEFAULT '',
    opd_name            VARCHAR(160) NOT NULL,
    category            VARCHAR(30)  NOT NULL DEFAULT 'layanan_publik',
    ownership           VARCHAR(20)  NOT NULL DEFAULT 'lokal_pemkab',
    access_scope        VARCHAR(20)  NOT NULL DEFAULT 'publik',
    lifecycle_status    VARCHAR(20)  NOT NULL DEFAULT 'aktif',
    pic_name            VARCHAR(120),
    pic_contact         VARCHAR(120),
    release_year        SMALLINT,
    catalog_source      VARCHAR(25)  NOT NULL DEFAULT 'pemdigi',
    monitoring_enabled  BOOLEAN      NOT NULL DEFAULT TRUE,
    last_health_status  VARCHAR(20),
    last_checked_at     TIMESTAMPTZ,
    created_by          BIGINT REFERENCES users (id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT chk_services_name_not_blank
        CHECK (btrim(name) <> ''),
    CONSTRAINT chk_services_url_scheme
        CHECK (url IS NULL OR url ~* '^https?://'),
    CONSTRAINT chk_services_category
        CHECK (category IN ('layanan_publik', 'administrasi_pemerintahan')),
    CONSTRAINT chk_services_ownership
        CHECK (ownership IN ('lokal_pemkab', 'aplikasi_pusat', 'non_web')),
    CONSTRAINT chk_services_access_scope
        CHECK (access_scope IN ('publik', 'intranet', 'desktop_mobile')),
    CONSTRAINT chk_services_lifecycle_status
        CHECK (lifecycle_status IN ('aktif', 'perlu_evaluasi', 'kaji_konsolidasi', 'diarsipkan')),
    CONSTRAINT chk_services_catalog_source
        CHECK (catalog_source IN ('pemdigi', 'inventaris_internal')),
    CONSTRAINT chk_services_release_year
        CHECK (release_year IS NULL OR release_year BETWEEN 1990 AND 2100),
    CONSTRAINT chk_services_last_health_status
        CHECK (last_health_status IS NULL
               OR last_health_status IN ('up', 'down', 'degraded', 'anomaly', 'error', 'skipped'))
);

CREATE INDEX idx_services_opd_name         ON services (opd_name);
CREATE INDEX idx_services_lifecycle_status ON services (lifecycle_status);
CREATE INDEX idx_services_health_status    ON services (last_health_status);
CREATE INDEX idx_services_created_by       ON services (created_by);
-- Index fungsional untuk audit duplikat (case-insensitive)
CREATE INDEX idx_services_lower_name       ON services (lower(name));
CREATE INDEX idx_services_lower_url        ON services (lower(url)) WHERE url IS NOT NULL;
-- Index parsial untuk worker health check: hanya layanan yang dipantau
CREATE INDEX idx_services_monitorable      ON services (id)
    WHERE monitoring_enabled AND url IS NOT NULL AND lifecycle_status <> 'diarsipkan';

CREATE TRIGGER trg_services_updated_at
    BEFORE UPDATE ON services
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. health_checks — riwayat hasil health check eksternal
-- -----------------------------------------------------------------------------
CREATE TABLE health_checks (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_id          BIGINT      NOT NULL REFERENCES services (id) ON DELETE CASCADE,
    checked_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    status              VARCHAR(20) NOT NULL,
    http_status_code    SMALLINT,
    latency_ms          INTEGER,
    ssl_expires_at      TIMESTAMPTZ,
    ssl_days_remaining  INTEGER,
    page_title          VARCHAR(500),
    anomaly_flags       TEXT[]      NOT NULL DEFAULT '{}',
    error_message       TEXT,
    trigger_source      VARCHAR(20) NOT NULL DEFAULT 'scheduler',
    triggered_by        BIGINT REFERENCES users (id) ON DELETE SET NULL,

    CONSTRAINT chk_health_checks_status
        CHECK (status IN ('up', 'down', 'degraded', 'anomaly', 'error', 'skipped')),
    CONSTRAINT chk_health_checks_http_status_code
        CHECK (http_status_code IS NULL OR http_status_code BETWEEN 100 AND 599),
    CONSTRAINT chk_health_checks_latency
        CHECK (latency_ms IS NULL OR latency_ms >= 0),
    CONSTRAINT chk_health_checks_trigger_source
        CHECK (trigger_source IN ('scheduler', 'manual'))
);

-- Riwayat per layanan (query paling sering: N cek terakhir sebuah layanan)
CREATE INDEX idx_health_checks_service_time ON health_checks (service_id, checked_at DESC);
CREATE INDEX idx_health_checks_status_time  ON health_checks (status, checked_at DESC);
CREATE INDEX idx_health_checks_triggered_by ON health_checks (triggered_by);

-- -----------------------------------------------------------------------------
-- 4. similarity_pairs — pasangan layanan mirip + review manusia
-- -----------------------------------------------------------------------------
CREATE TABLE similarity_pairs (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_a_id        BIGINT       NOT NULL REFERENCES services (id) ON DELETE CASCADE,
    service_b_id        BIGINT       NOT NULL REFERENCES services (id) ON DELETE CASCADE,
    cosine_score        NUMERIC(5,4) NOT NULL,
    jaccard_score       NUMERIC(5,4) NOT NULL,
    combined_score      NUMERIC(5,4) NOT NULL,
    algorithm_version   VARCHAR(20)  NOT NULL,
    review_status       VARCHAR(20)  NOT NULL DEFAULT 'pending',
    review_note         TEXT,
    reviewed_by         BIGINT REFERENCES users (id) ON DELETE SET NULL,
    reviewed_at         TIMESTAMPTZ,
    computed_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT chk_similarity_pairs_ordered
        CHECK (service_a_id < service_b_id),
    CONSTRAINT chk_similarity_pairs_scores
        CHECK (cosine_score   BETWEEN 0 AND 1
           AND jaccard_score  BETWEEN 0 AND 1
           AND combined_score BETWEEN 0 AND 1),
    CONSTRAINT chk_similarity_pairs_review_status
        CHECK (review_status IN ('pending', 'confirmed_overlap', 'not_overlap', 'consolidation_planned')),
    CONSTRAINT chk_similarity_pairs_review_complete
        CHECK (review_status = 'pending' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
    CONSTRAINT uq_similarity_pairs_pair
        UNIQUE (service_a_id, service_b_id)
);

-- service_a_id sudah tercakup oleh uq_similarity_pairs_pair (kolom terdepan)
CREATE INDEX idx_similarity_pairs_service_b   ON similarity_pairs (service_b_id);
CREATE INDEX idx_similarity_pairs_review_rank ON similarity_pairs (review_status, combined_score DESC);
CREATE INDEX idx_similarity_pairs_reviewed_by ON similarity_pairs (reviewed_by);

-- -----------------------------------------------------------------------------
-- 5. tickets — tiket insiden / temuan & eskalasi
-- -----------------------------------------------------------------------------
CREATE TABLE tickets (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_code         VARCHAR(20)  NOT NULL,
    service_id          BIGINT       NOT NULL REFERENCES services (id) ON DELETE RESTRICT,
    health_check_id     BIGINT REFERENCES health_checks (id) ON DELETE SET NULL,
    title               VARCHAR(200) NOT NULL,
    description         TEXT         NOT NULL DEFAULT '',
    category            VARCHAR(20)  NOT NULL,
    priority            VARCHAR(10)  NOT NULL DEFAULT 'medium',
    status              VARCHAR(15)  NOT NULL DEFAULT 'open',
    escalation_target   VARCHAR(20)  NOT NULL DEFAULT 'pic_opd',
    reporter_id         BIGINT       NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    assignee_id         BIGINT REFERENCES users (id) ON DELETE SET NULL,
    resolution_note     TEXT,
    resolved_at         TIMESTAMPTZ,
    closed_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT uq_tickets_ticket_code
        UNIQUE (ticket_code),
    CONSTRAINT chk_tickets_ticket_code_format
        CHECK (ticket_code ~ '^INC-[0-9]{4}-[0-9]{4,}$'),
    CONSTRAINT chk_tickets_title_not_blank
        CHECK (btrim(title) <> ''),
    CONSTRAINT chk_tickets_category
        CHECK (category IN ('downtime', 'ssl', 'content_anomaly', 'data_hygiene', 'rationalization', 'other')),
    CONSTRAINT chk_tickets_priority
        CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    CONSTRAINT chk_tickets_status
        CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
    CONSTRAINT chk_tickets_escalation_target
        CHECK (escalation_target IN ('pic_opd', 'admin_pemdigi', 'bekasikab_csirt')),
    CONSTRAINT chk_tickets_resolved_timestamp
        CHECK (status NOT IN ('resolved', 'closed') OR resolved_at IS NOT NULL),
    CONSTRAINT chk_tickets_closed_timestamp
        CHECK (status <> 'closed' OR closed_at IS NOT NULL)
);

CREATE INDEX idx_tickets_status_created   ON tickets (status, created_at DESC);
CREATE INDEX idx_tickets_service_id       ON tickets (service_id);
CREATE INDEX idx_tickets_health_check_id  ON tickets (health_check_id);
CREATE INDEX idx_tickets_reporter_id      ON tickets (reporter_id);
CREATE INDEX idx_tickets_assignee_id      ON tickets (assignee_id);
CREATE INDEX idx_tickets_escalation       ON tickets (escalation_target) WHERE status IN ('open', 'in_progress');

CREATE TRIGGER trg_tickets_updated_at
    BEFORE UPDATE ON tickets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. ticket_logs — audit trail append-only
-- -----------------------------------------------------------------------------
CREATE TABLE ticket_logs (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id       BIGINT      NOT NULL REFERENCES tickets (id) ON DELETE RESTRICT,
    actor_id        BIGINT      NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    action          VARCHAR(20) NOT NULL,
    from_status     VARCHAR(15),
    to_status       VARCHAR(15),
    note            TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_ticket_logs_action
        CHECK (action IN ('created', 'status_changed', 'assigned', 'escalated', 'commented')),
    CONSTRAINT chk_ticket_logs_status_values
        CHECK ((from_status IS NULL OR from_status IN ('open', 'in_progress', 'resolved', 'closed'))
           AND (to_status   IS NULL OR to_status   IN ('open', 'in_progress', 'resolved', 'closed'))),
    CONSTRAINT chk_ticket_logs_status_change
        CHECK (action <> 'status_changed' OR (from_status IS NOT NULL AND to_status IS NOT NULL))
);

CREATE INDEX idx_ticket_logs_ticket_time ON ticket_logs (ticket_id, created_at);
CREATE INDEX idx_ticket_logs_actor_id    ON ticket_logs (actor_id);

-- Audit trail tidak boleh diubah atau dihapus
CREATE OR REPLACE FUNCTION prevent_ticket_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'ticket_logs bersifat append-only: % tidak diizinkan', TG_OP;
END;
$$;

CREATE TRIGGER trg_ticket_logs_append_only
    BEFORE UPDATE OR DELETE ON ticket_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_ticket_log_mutation();

COMMIT;
