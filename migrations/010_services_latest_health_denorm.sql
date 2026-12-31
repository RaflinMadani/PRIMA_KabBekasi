-- =============================================================================
-- PRIMA — Migrasi 010: Denormalisasi Ringkasan Cek Terakhir di Tabel services (Fase 3)
-- Target  : PostgreSQL 14+
-- Eksekusi: psql -U prima -d prima_db -f migrations/010_services_latest_health_denorm.sql
-- Catatan :
--   1. Transaksional & idempoten (ADD COLUMN IF NOT EXISTS + backfill ulang aman).
--   2. Seluruh kolom baru bersifat nullable dengan default aman untuk layanan baru
--      yang belum pernah dicek (unchecked).
--   3. Menghilangkan kebutuhan LEFT JOIN LATERAL ke tabel health_checks pada
--      Dashboard Summary, Katalog Layanan, dan Audit Data Hygiene.
-- =============================================================================

BEGIN;

-- 1. Tambahkan kolom ringkasan health check terakhir pada tabel services
ALTER TABLE services
    ADD COLUMN IF NOT EXISTS last_http_status_code   SMALLINT,
    ADD COLUMN IF NOT EXISTS last_latency_ms         INTEGER,
    ADD COLUMN IF NOT EXISTS last_ssl_issuer         VARCHAR(255),
    ADD COLUMN IF NOT EXISTS last_ssl_expires_at     TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_ssl_days_remaining INTEGER,
    ADD COLUMN IF NOT EXISTS last_anomaly_flags      TEXT[],
    ADD COLUMN IF NOT EXISTS last_anomaly_count      INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_page_title         VARCHAR(500),
    ADD COLUMN IF NOT EXISTS last_error_message      TEXT;

-- 2. Backfill idempoten dari baris health_checks terbaru per layanan
WITH latest AS (
    SELECT DISTINCT ON (hc.service_id)
        hc.service_id,
        hc.status,
        hc.checked_at,
        hc.http_status_code,
        hc.latency_ms,
        hc.ssl_issuer,
        hc.ssl_expires_at,
        hc.ssl_days_remaining,
        COALESCE(hc.anomaly_flags, '{}')                  AS anomaly_flags,
        COALESCE(cardinality(hc.anomaly_flags), 0)::INT   AS anomaly_count,
        hc.page_title,
        hc.error_message
    FROM health_checks hc
    ORDER BY hc.service_id, hc.checked_at DESC, hc.id DESC
)
UPDATE services s
SET last_health_status      = latest.status,
    last_checked_at         = latest.checked_at,
    last_http_status_code   = latest.http_status_code,
    last_latency_ms         = latest.latency_ms,
    last_ssl_issuer         = latest.ssl_issuer,
    last_ssl_expires_at     = latest.ssl_expires_at,
    last_ssl_days_remaining = latest.ssl_days_remaining,
    last_anomaly_flags      = latest.anomaly_flags,
    last_anomaly_count      = latest.anomaly_count,
    last_page_title         = latest.page_title,
    last_error_message      = latest.error_message
FROM latest
WHERE s.id = latest.service_id;

-- 3. Index parsial untuk MAX(last_checked_at) & urutan prioritas Dashboard
CREATE INDEX IF NOT EXISTS idx_services_last_checked_at
    ON services (last_checked_at DESC)
    WHERE last_checked_at IS NOT NULL;

COMMIT;
