import {
  Activity,
  AlertOctagon,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../features/auth/AuthContext';
import { checkSingleService, fetchServiceHealthChecks } from '../features/monitoring/api';
import HealthStatusBadge from '../features/monitoring/HealthStatusBadge';
import LatencyChart from '../features/monitoring/LatencyChart';
import { HEALTH_STATUS_LABELS, type HealthCheckRecord } from '../features/monitoring/types';
import { fetchServiceById } from '../features/services/api';
import {
  ACCESS_SCOPE_LABELS,
  CATEGORY_LABELS,
  LIFECYCLE_LABELS,
  OWNERSHIP_LABELS,
  SOURCE_LABELS,
  type PaginationMeta,
  type ServiceItem,
} from '../features/services/types';
import { fetchTickets } from '../features/tickets/api';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import {
  EscalationBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
} from '../features/tickets/TicketBadges';
import type { TicketDetail, TicketItem, TicketPrefill } from '../features/tickets/types';
import { ApiError } from '../lib/api-client';
import { formatDateTimeWIB, formatDateWIB, formatObservationTime } from '../lib/format-date';

export default function ServiceDetailPage() {
  const { id } = useParams();
  const serviceId = Number(id);
  const { user } = useAuth();

  const [service, setService] = useState<ServiceItem | null>(null);
  const [history, setHistory] = useState<HealthCheckRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, per_page: 15, total: 0, total_pages: 0 });
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createdTicketNotice, setCreatedTicketNotice] = useState<{ id: number; code: string } | null>(null);
  const [relatedTickets, setRelatedTickets] = useState<TicketItem[]>([]);
  const [ticketPrefill, setTicketPrefill] = useState<TicketPrefill | null>(null);

  const loadService = useCallback(
    async (signal?: AbortSignal) => {
      if (!Number.isInteger(serviceId) || serviceId <= 0) {
        setError('ID layanan tidak valid.');
        setLoading(false);
        return;
      }
      try {
        const res = await fetchServiceById(serviceId, signal);
        setService(res.data);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat detail layanan.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [serviceId],
  );

  const loadHistory = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      if (!Number.isInteger(serviceId) || serviceId <= 0) return;
      setHistoryLoading(true);
      try {
        const res = await fetchServiceHealthChecks(serviceId, { page: targetPage, per_page: 15 }, signal);
        setHistory(res.data);
        if (res.meta) setMeta(res.meta);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat riwayat pengecekan.');
      } finally {
        if (!signal?.aborted) setHistoryLoading(false);
      }
    },
    [serviceId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void loadService(controller.signal);
    return () => controller.abort();
  }, [loadService]);

  const loadRelatedTickets = useCallback(
    async (signal?: AbortSignal) => {
      if (!Number.isInteger(serviceId) || serviceId <= 0) return;
      try {
        const res = await fetchTickets({ service_id: serviceId, page: 1, per_page: 5 }, signal);
        setRelatedTickets(res.data);
      } catch {
        // opsional jika operator melihat layanan OPD lain
      }
    },
    [serviceId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory(page, controller.signal);
    return () => controller.abort();
  }, [loadHistory, page]);

  useEffect(() => {
    const controller = new AbortController();
    void loadRelatedTickets(controller.signal);
    return () => controller.abort();
  }, [loadRelatedTickets]);

  const canCheckNow =
    !!service &&
    !!user &&
    (user.role === 'admin_kominfo' ||
      user.role === 'tim_csirt' ||
      (user.role === 'operator_opd' &&
        !!user.opd_name &&
        user.opd_name.trim().toLowerCase() === service.opd_name.trim().toLowerCase()));

  async function handleCheckNow() {
    if (!service) return;
    setChecking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await checkSingleService(service.id);
      const rec = res.data;
      setNotice(
        `Cek selesai: status ${HEALTH_STATUS_LABELS[rec.status]}${rec.latency_ms !== null ? ` (${rec.latency_ms} ms)` : ''}.`,
      );
      setPage(1);
      await Promise.all([loadService(), loadHistory(1)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan pengecekan layanan.');
    } finally {
      setChecking(false);
    }
  }

  if (loading) {
    return (
      <div
        role="status"
        className="mx-auto flex max-w-6xl items-center justify-center py-20 text-sm text-ink-muted"
      >
        <Loader2
          className="mr-2 h-5 w-5 animate-spin text-brand motion-reduce:animate-none"
          aria-hidden="true"
        />
        Memuat detail layanan...
      </div>
    );
  }

  if (!service) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          to="/services"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand-ink hover:text-brand-hover hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Kembali ke Katalog Layanan
        </Link>
        <div
          role="alert"
          className="rounded-xl border border-status-down-border bg-status-down-bg p-6 text-sm font-medium text-status-down"
        >
          {error ?? 'Layanan tidak ditemukan.'}
        </div>
      </div>
    );
  }

  const latest = page === 1 && history.length > 0 ? (history[0] ?? null) : null;
  const sslDays = latest?.ssl_days_remaining ?? service.last_ssl_days_remaining;
  const hasAnomaly =
    service.last_health_status === 'anomaly' || (latest !== null && latest.anomaly_flags.length > 0);
  const isDownOrError =
    service.last_health_status === 'down' || service.last_health_status === 'error';
  const isSSLCritical = sslDays !== null && sslDays < 30;
  const hasHealthFinding = hasAnomaly || isDownOrError || isSSLCritical;

  function openCreateTicketFromHealth() {
    if (!service) return;
    let category: TicketPrefill['category'] = 'other';
    let priority: TicketPrefill['priority'] = 'medium';
    let title = `Tindak lanjut layanan ${service.name}`;
    let suggestCSIRT = false;
    const descParts: string[] = [
      `Layanan: ${service.name} (${service.opd_name})`,
      service.url ? `URL: ${service.url}` : 'URL: tidak tersedia',
    ];

    if (hasAnomaly) {
      category = 'content_anomaly';
      priority = 'critical';
      suggestCSIRT = true;
      const flags = latest?.anomaly_flags.join(', ') || 'anomali konten terdeteksi';
      title = `[Anomali Konten] Indikasi penyusupan/defacement pada ${service.name}`;
      descParts.push(`Status Pemantauan: ANOMALI (${flags})`);
      if (latest?.page_title) descParts.push(`Judul halaman terakhir: "${latest.page_title}"`);
      descParts.push('Rekomendasi: Lakukan verifikasi segera dan eskalasi ke BEKASIKAB-CSIRT.');
    } else if (isDownOrError) {
      category = 'downtime';
      priority = 'high';
      title = `[Downtime] Layanan ${service.name} tidak dapat diakses`;
      const statusLabel =
        service.last_health_status && service.last_health_status in HEALTH_STATUS_LABELS
          ? HEALTH_STATUS_LABELS[service.last_health_status as keyof typeof HEALTH_STATUS_LABELS]
          : (service.last_health_status?.toUpperCase() ?? 'DOWN');
      descParts.push(
        `Status terakhir: ${statusLabel}${
          latest?.http_status_code ? ` (HTTP ${latest.http_status_code})` : ''
        }`,
      );
      if (latest?.error_message) descParts.push(`Detail error: ${latest.error_message}`);
    } else if (isSSLCritical && sslDays !== null) {
      category = 'ssl';
      priority = sslDays < 0 ? 'critical' : 'high';
      title =
        sslDays < 0
          ? `[SSL Kedaluwarsa] Sertifikat HTTPS ${service.name} kedaluwarsa (${Math.abs(sslDays)} hari lalu)`
          : `[SSL Kritis] Sertifikat HTTPS ${service.name} sisa ${sslDays} hari`;
      descParts.push(`Sisa masa aktif SSL: ${sslDays} hari`);
      if (latest?.ssl_issuer) descParts.push(`Penerbit SSL: ${latest.ssl_issuer}`);
      if (latest?.ssl_expires_at) descParts.push(`Kedaluwarsa pada: ${formatDateWIB(latest.ssl_expires_at)}`);
    } else if (latest) {
      descParts.push(
        `Status terakhir: ${HEALTH_STATUS_LABELS[latest.status]} (latensi ${latest.latency_ms ?? '-'} ms)`,
      );
    }

    setTicketPrefill({
      service_id: service.id,
      service_label: service.name,
      service_opd: service.opd_name,
      health_check_id: latest?.id ?? null,
      source: 'health_check',
      category,
      priority,
      title,
      description: descParts.join('\n'),
      suggest_csirt: suggestCSIRT,
    });
  }

  function handleTicketCreated(created: TicketDetail) {
    setCreatedTicketNotice({ id: created.id, code: created.ticket_code });
    setNotice(`Tiket ${created.ticket_code} berhasil dibuat dari temuan monitoring.`);
    void loadRelatedTickets();
  }

  const sslStatusTone =
    sslDays === null
      ? 'text-ink-muted'
      : sslDays < 0
        ? 'text-status-down'
        : sslDays < 30
          ? 'text-status-error'
          : 'text-status-up';

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Breadcrumb & Header Layanan */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            to="/services"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-ink-muted transition-colors duration-150 hover:text-brand-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Katalog Layanan
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-xl font-bold tracking-tight text-ink">{service.name}</h2>
            {service.acronym && (
              <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold text-ink-muted ring-1 ring-inset ring-line">
                {service.acronym}
              </span>
            )}
            <HealthStatusBadge
              status={service.last_health_status}
              latencyMs={service.last_latency_ms}
            />
          </div>
          <p className="text-sm text-ink-muted">{service.opd_name}</p>
          <p className="font-mono text-xs text-ink-muted">
            {formatObservationTime(service.last_checked_at)}
          </p>
          {service.url ? (
            <a
              href={service.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-brand-ink hover:text-brand-hover hover:underline"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="break-all">{service.url}</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-xs italic text-ink-muted">Layanan tidak memiliki URL publik</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCheckNow && (
            <button
              type="button"
              onClick={openCreateTicketFromHealth}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors duration-150 sm:min-h-10 ${
                hasAnomaly
                  ? 'bg-status-anomaly text-white hover:opacity-90'
                  : hasHealthFinding
                    ? 'bg-status-warn text-white hover:opacity-90'
                    : 'border border-line-strong bg-surface text-ink hover:bg-surface-subtle active:bg-line'
              }`}
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              {hasAnomaly ? 'Buat Tiket & Eskalasi CSIRT' : 'Buat Tiket'}
            </button>
          )}
          {canCheckNow && (
            <button
              type="button"
              onClick={() => void handleCheckNow()}
              disabled={checking}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60 sm:min-h-10"
            >
              {checking ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {checking ? 'Sedang Mengecek...' : 'Cek Sekarang'}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-status-up-bg px-4 py-3 text-sm font-medium text-status-up ring-1 ring-inset ring-status-up-border"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {notice}
          </span>
          {createdTicketNotice && (
            <Link
              to={`/tickets/${createdTicketNotice.id}`}
              className="inline-flex min-h-9 items-center rounded-md bg-status-up px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
            >
              Buka {createdTicketNotice.code}
            </Link>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Peringatan Anomali Konten jika ada pada cek terbaru */}
      {latest && latest.anomaly_flags.length > 0 && (
        <section
          role="alert"
          className="rounded-xl border border-status-anomaly-border bg-status-anomaly-bg p-4 text-sm text-ink"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-status-anomaly" aria-hidden="true" />
            <div>
              <h3 className="font-display font-bold text-status-anomaly">
                Terdeteksi Indikasi Anomali Konten
              </h3>
              <p className="mt-1 text-xs text-ink">
                Pengecekan terakhir menemukan kata kunci mencurigakan (defacement / judi online) pada
                halaman depan:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {latest.anomaly_flags.map((flag) => (
                  <span
                    key={flag}
                    className="rounded-md bg-surface px-2 py-0.5 font-mono text-xs font-semibold text-status-anomaly ring-1 ring-inset ring-status-anomaly-border"
                  >
                    {flag}
                  </span>
                ))}
              </div>
              {canCheckNow && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={openCreateTicketFromHealth}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-status-anomaly px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Buat Tiket &amp; Eskalasi CSIRT
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Grid Status Terkini, SSL, & Metadata */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Status Terakhir */}
        <section className="rounded-xl border border-line bg-surface p-5">
          <h3 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
            <Activity className="h-4 w-4 text-brand" aria-hidden="true" /> Status Kesehatan Terakhir
          </h3>
          <dl className="mt-4 divide-y divide-line text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Status</dt>
              <dd>
                <HealthStatusBadge status={service.last_health_status} showLatency={false} />
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">HTTP Status</dt>
              <dd className="font-mono font-semibold tabular-nums text-ink">
                {latest?.http_status_code ?? service.last_http_status ?? '-'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Latensi</dt>
              <dd className="font-mono font-semibold tabular-nums text-ink">
                {service.last_latency_ms !== null ? `${service.last_latency_ms} ms` : '-'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="shrink-0 text-ink-muted">Judul Halaman</dt>
              <dd className="truncate text-right font-medium text-ink" title={latest?.page_title ?? ''}>
                {latest?.page_title ?? '-'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="shrink-0 text-ink-muted">URL Akhir</dt>
              <dd
                className="truncate text-right font-mono text-xs text-ink-muted"
                title={latest?.final_url ?? ''}
              >
                {latest?.final_url ?? '-'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Waktu Pengamatan</dt>
              <dd className="text-right font-mono text-xs font-medium tabular-nums text-ink">
                {formatDateTimeWIB(service.last_checked_at)}
              </dd>
            </div>
          </dl>
          {latest?.error_message && (
            <div className="mt-3 rounded-lg bg-status-down-bg p-3 text-xs text-status-down ring-1 ring-inset ring-status-down-border">
              <span className="font-semibold">Error: </span>
              {latest.error_message}
            </div>
          )}
        </section>

        {/* Detail Sertifikat TLS/SSL */}
        <section className="rounded-xl border border-line bg-surface p-5">
          <h3 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
            <Lock className="h-4 w-4 text-brand" aria-hidden="true" /> Sertifikat TLS / SSL
          </h3>

          {latest?.ssl_expires_at || sslDays !== null ? (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2.5 rounded-lg border border-line bg-surface-subtle p-3">
                {sslDays !== null && sslDays < 30 ? (
                  <ShieldAlert className={`h-5 w-5 shrink-0 ${sslStatusTone}`} aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-5 w-5 shrink-0 text-status-up" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${sslStatusTone}`}>
                    {sslDays === null
                      ? 'Informasi SSL tersedia'
                      : sslDays < 0
                        ? `Kedaluwarsa (${Math.abs(sslDays)} hari lalu)`
                        : sslDays < 30
                          ? `Kritis: sisa ${sslDays} hari`
                          : `Aktif: sisa ${sslDays} hari`}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    Penerbit: {latest?.ssl_issuer ?? 'Tidak tercatat'}
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-line text-sm">
                <div className="flex items-start justify-between gap-3 py-2.5">
                  <dt className="text-ink-muted">Penerbit (Issuer)</dt>
                  <dd className="text-right font-medium text-ink">{latest?.ssl_issuer ?? '-'}</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-ink-muted">Berlaku Hingga</dt>
                  <dd className="font-mono text-xs font-medium text-ink">
                    {formatDateWIB(latest?.ssl_expires_at)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-ink-muted">Sisa Masa Aktif</dt>
                  <dd className={`font-mono font-semibold tabular-nums ${sslStatusTone}`}>
                    {sslDays !== null ? `${sslDays} hari` : '-'}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-dashed border-line bg-surface-subtle/60 p-4 text-xs leading-relaxed text-ink-muted">
              {service.url?.toLowerCase().startsWith('http://')
                ? 'Layanan memakai protokol HTTP (tanpa enkripsi TLS/SSL).'
                : 'Belum ada data sertifikat TLS/SSL. Jalankan "Cek Sekarang" untuk memeriksa sertifikat HTTPS.'}
            </div>
          )}
        </section>

        {/* Metadata Layanan */}
        <section className="rounded-xl border border-line bg-surface p-5">
          <h3 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
            <Info className="h-4 w-4 text-brand" aria-hidden="true" /> Metadata Layanan
          </h3>
          <dl className="mt-4 divide-y divide-line text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Kategori</dt>
              <dd className="font-medium text-ink">{CATEGORY_LABELS[service.category]}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Kepemilikan</dt>
              <dd className="font-medium text-ink">{OWNERSHIP_LABELS[service.ownership]}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Lingkup Akses</dt>
              <dd className="font-medium text-ink">{ACCESS_SCOPE_LABELS[service.access_scope]}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Siklus Hidup</dt>
              <dd className="font-medium text-ink">{LIFECYCLE_LABELS[service.lifecycle_status]}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Sumber &amp; Tahun</dt>
              <dd className="font-medium text-ink">
                {SOURCE_LABELS[service.catalog_source]}
                {service.release_year ? (
                  <span className="font-mono"> ({service.release_year})</span>
                ) : (
                  ''
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-muted">Monitoring Otomatis</dt>
              <dd className="font-medium text-ink">
                {service.monitoring_enabled ? 'Aktif' : 'Nonaktif'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3 py-2.5">
              <dt className="text-ink-muted">PIC</dt>
              <dd className="text-right font-medium text-ink">
                {service.pic_name ? (
                  <>
                    <p>{service.pic_name}</p>
                    {service.pic_contact && (
                      <p className="text-xs font-normal text-ink-muted">{service.pic_contact}</p>
                    )}
                  </>
                ) : (
                  <span className="font-medium text-status-warn">Kosong</span>
                )}
              </dd>
            </div>
          </dl>
          {service.description && (
            <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
              {service.description}
            </p>
          )}
        </section>
      </div>

      {/* Tiket Terkait Layanan */}
      {relatedTickets.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <Ticket className="h-4 w-4 text-brand" aria-hidden="true" />
              Tiket Terkait Layanan Ini ({relatedTickets.length})
            </h3>
            <Link
              to="/tickets"
              className="text-xs font-semibold text-brand-ink hover:text-brand-hover hover:underline"
            >
              Lihat semua tiket
            </Link>
          </div>
          <div className="divide-y divide-line">
            {relatedTickets.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"
              >
                <div className="min-w-0">
                  <Link
                    to={`/tickets/${t.id}`}
                    className="font-mono text-xs font-bold text-brand-ink hover:underline"
                  >
                    {t.ticket_code}
                  </Link>
                  <Link
                    to={`/tickets/${t.id}`}
                    className="ml-2 font-medium text-ink hover:text-brand-ink hover:underline"
                  >
                    {t.title}
                  </Link>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <TicketStatusBadge status={t.status} />
                  <TicketPriorityBadge priority={t.priority} />
                  <EscalationBadge target={t.escalation_target} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Grafik Latensi Ringan */}
      <section className="rounded-xl border border-line bg-surface p-5">
        <h3 className="mb-3 font-display text-sm font-bold text-ink">
          Tren Latensi Pengecekan Terakhir
        </h3>
        <LatencyChart records={history} />
      </section>

      {/* Tabel Riwayat Pengecekan */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h3 className="font-display text-base font-bold text-ink">
            Riwayat Pengecekan (
            <span className="font-mono tabular-nums">{meta.total}</span>)
          </h3>
          {historyLoading && (
            <Loader2
              className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Waktu Pengamatan</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">HTTP</th>
                <th scope="col" className="px-4 py-3">Latensi</th>
                <th scope="col" className="px-4 py-3">SSL</th>
                <th scope="col" className="px-4 py-3">Judul / Catatan</th>
                <th scope="col" className="px-4 py-3">Pemicu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-ink-muted">
                    Belum ada riwayat pengecekan untuk layanan ini. Jalankan &ldquo;Cek Sekarang&rdquo;
                    untuk mengambil sampel pertama.
                  </td>
                </tr>
              ) : (
                history.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors duration-150 hover:bg-surface-subtle/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-ink">
                      {formatDateTimeWIB(row.checked_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <HealthStatusBadge status={row.status} showLatency={false} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-ink">
                      {row.http_status_code ?? '-'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-ink">
                      {row.latency_ms !== null ? `${row.latency_ms} ms` : '-'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {row.ssl_days_remaining !== null ? (
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            row.ssl_days_remaining < 0
                              ? 'text-status-down'
                              : row.ssl_days_remaining < 30
                                ? 'text-status-error'
                                : 'text-status-up'
                          }`}
                        >
                          {row.ssl_days_remaining} hari
                        </span>
                      ) : (
                        <span className="text-ink-muted">-</span>
                      )}
                    </td>
                    <td className="max-w-md px-4 py-3 text-xs">
                      {row.page_title && (
                        <p className="truncate font-medium text-ink" title={row.page_title}>
                          {row.page_title}
                        </p>
                      )}
                      {row.anomaly_flags.length > 0 && (
                        <p className="mt-0.5 font-medium text-status-anomaly">
                          Anomali: {row.anomaly_flags.join(', ')}
                        </p>
                      )}
                      {row.error_message && (
                        <p className="mt-0.5 text-status-down" title={row.error_message}>
                          {row.error_message}
                        </p>
                      )}
                      {!row.page_title && row.anomaly_flags.length === 0 && !row.error_message && (
                        <span className="text-ink-muted">-</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">
                      {row.trigger_source === 'scheduler' ? 'Otomatis' : 'Manual'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination riwayat */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/60 px-4 py-3 text-xs text-ink-muted">
          <p className="tabular-nums">
            Halaman <span className="font-mono font-semibold text-ink">{meta.page}</span> dari{' '}
            <span className="font-mono font-semibold text-ink">{Math.max(meta.total_pages, 1)}</span> (
            <span className="font-mono">{meta.total}</span> total)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || historyLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={meta.total_pages === 0 || page >= meta.total_pages || historyLoading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      <CreateTicketModal
        open={ticketPrefill !== null}
        prefill={ticketPrefill}
        onClose={() => setTicketPrefill(null)}
        onCreated={handleTicketCreated}
      />
    </div>
  );
}
