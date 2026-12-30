import {
  AlertOctagon,
  ArrowLeft,
  ExternalLink,
  Globe,
  Loader2,
  Play,
  ShieldAlert,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import HealthStatusBadge from '../features/monitoring/HealthStatusBadge';
import {
  useCheckSingleServiceMutation,
  useServiceHealthChecksQuery,
} from '../features/monitoring/queries';
import { HEALTH_STATUS_LABELS, type HealthCheckRecord } from '../features/monitoring/types';
import ServiceDetailInfoGrid from '../features/services/components/ServiceDetailInfoGrid';
import ServiceHealthHistorySection from '../features/services/components/ServiceHealthHistorySection';
import { useServiceDetailQuery } from '../features/services/queries';
import type { ServiceItem } from '../features/services/types';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import { canCreateTicket } from '../features/tickets/permissions';
import { useTicketsQuery } from '../features/tickets/queries';
import type { TicketDetail, TicketPrefill } from '../features/tickets/types';
import { ApiError } from '../lib/api-client';
import { formatDateWIB, formatObservationTime } from '../lib/format-date';
import { toSafeExternalUrl } from '../lib/safe-url';

function buildHealthTicketPrefill(
  service: ServiceItem,
  latest: HealthCheckRecord | null,
  sslDays: number | null,
  flags: { hasAnomaly: boolean; isDownOrError: boolean; isSSLCritical: boolean },
  isCSIRT: boolean,
): TicketPrefill {
  let category: TicketPrefill['category'] = isCSIRT ? 'downtime' : 'other';
  let priority: TicketPrefill['priority'] = 'medium';
  let title = `Tindak lanjut layanan ${service.name}`;
  let suggestCSIRT = false;
  const descParts: string[] = [
    `Layanan: ${service.name} (${service.opd_name})`,
    service.url ? `URL: ${service.url}` : 'URL: tidak tersedia',
  ];

  if (flags.hasAnomaly) {
    category = 'content_anomaly';
    priority = 'critical';
    suggestCSIRT = true;
    const anomalyText = latest?.anomaly_flags.join(', ') || 'anomali konten terdeteksi';
    title = `[Anomali Konten] Indikasi penyusupan/defacement pada ${service.name}`;
    descParts.push(`Status Pemantauan: ANOMALI (${anomalyText})`);
    if (latest?.page_title) descParts.push(`Judul halaman terakhir: "${latest.page_title}"`);
    descParts.push('Rekomendasi: Lakukan verifikasi segera dan eskalasi ke BEKASIKAB-CSIRT.');
  } else if (flags.isDownOrError) {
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
  } else if (flags.isSSLCritical && sslDays !== null) {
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

  return {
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
  };
}

export default function ServiceDetailPage() {
  const { id } = useParams();
  const serviceId = Number(id);
  const isValidId = Number.isInteger(serviceId) && serviceId > 0;
  const { user } = useAuth();
  const { showToast } = useToast();

  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [ticketPrefill, setTicketPrefill] = useState<TicketPrefill | null>(null);

  const serviceQuery = useServiceDetailQuery(serviceId);
  const historyQuery = useServiceHealthChecksQuery(serviceId, { page, per_page: 15 }, isValidId);
  const relatedTicketsQuery = useTicketsQuery({ service_id: serviceId, page: 1, per_page: 5 }, isValidId);
  const checkMutation = useCheckSingleServiceMutation(serviceId);

  const service = serviceQuery.data ?? null;
  const history = historyQuery.data?.data ?? [];
  const meta = historyQuery.data?.meta ?? { page: 1, per_page: 15, total: 0, total_pages: 0 };
  const relatedTickets = relatedTicketsQuery.data?.data ?? [];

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
    setActionError(null);
    try {
      const res = await checkMutation.mutateAsync();
      const rec = res.data;
      showToast(
        `Pengecekan layanan selesai: ${HEALTH_STATUS_LABELS[rec.status]}${rec.latency_ms !== null ? ` (${rec.latency_ms} ms)` : ''}.`,
        'success',
      );
      setPage(1);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Gagal menjalankan pengecekan layanan.');
    }
  }

  if (!isValidId) {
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
          ID layanan tidak valid.
        </div>
      </div>
    );
  }

  if (serviceQuery.isPending) {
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

  const serviceError =
    serviceQuery.error instanceof ApiError
      ? serviceQuery.error.message
      : serviceQuery.isError
        ? 'Gagal memuat detail layanan.'
        : null;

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
          {serviceError ?? 'Layanan tidak ditemukan.'}
        </div>
      </div>
    );
  }

  const historyError =
    historyQuery.error instanceof ApiError
      ? historyQuery.error.message
      : historyQuery.isError
        ? 'Gagal memuat riwayat pengecekan.'
        : null;
  const error = actionError ?? historyError;

  const latest = page === 1 && history.length > 0 ? (history[0] ?? null) : null;
  const sslDays = latest?.ssl_days_remaining ?? service.last_ssl_days_remaining;
  const hasAnomaly =
    service.last_health_status === 'anomaly' || (latest !== null && latest.anomaly_flags.length > 0);
  const isDownOrError =
    service.last_health_status === 'down' || service.last_health_status === 'error';
  const isSSLCritical = sslDays !== null && sslDays < 30;
  const hasHealthFinding = hasAnomaly || isDownOrError || isSSLCritical;

  const canCreateHealthTicket =
    !!service && canCreateTicket(user, { opdName: service.opd_name, category: hasAnomaly ? 'content_anomaly' : 'downtime' });

  function openCreateTicketFromHealth() {
    if (!service) return;
    setTicketPrefill(
      buildHealthTicketPrefill(
        service,
        latest,
        sslDays,
        {
          hasAnomaly,
          isDownOrError,
          isSSLCritical,
        },
        user?.role === 'tim_csirt',
      ),
    );
  }

  function handleTicketCreated(created: TicketDetail) {
    showToast({
      message: `Tiket ${created.ticket_code} berhasil dibuat dari temuan monitoring.`,
      variant: 'success',
      action: { label: `Buka ${created.ticket_code}`, to: `/tickets/${created.id}` },
    });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            to="/services"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-ink-muted transition-colors duration-150 hover:text-brand-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Katalog Layanan
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-xl font-bold tracking-tight text-ink">{service.name}</h1>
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
            <div className="pt-0.5">
              {(() => {
                const safeUrl = toSafeExternalUrl(service.url);
                return safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-brand-ink hover:text-brand-hover hover:underline"
                  >
                    <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-all">{service.url}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-ink-muted">
                    <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-all">{service.url}</span>
                  </span>
                );
              })()}
            </div>
          ) : (
            <p className="text-xs italic text-ink-muted">Layanan tidak memiliki URL publik</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateHealthTicket && (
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
              disabled={checkMutation.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60 sm:min-h-10"
            >
              {checkMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {checkMutation.isPending ? 'Sedang Mengecek...' : 'Cek Sekarang'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {latest && latest.anomaly_flags.length > 0 && (
        <section
          role="alert"
          className="rounded-xl border border-status-anomaly-border bg-status-anomaly-bg p-4 text-sm text-ink"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-status-anomaly" aria-hidden="true" />
            <div>
              <h2 className="font-display font-bold text-status-anomaly">
                Terdeteksi Indikasi Anomali Konten
              </h2>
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
              {canCreateHealthTicket && (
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

      <ServiceDetailInfoGrid service={service} latest={latest} sslDays={sslDays} />

      <ServiceHealthHistorySection
        relatedTickets={relatedTickets}
        history={history}
        meta={meta}
        page={page}
        historyLoading={historyQuery.isFetching}
        onPageChange={setPage}
      />

      <CreateTicketModal
        open={ticketPrefill !== null}
        prefill={ticketPrefill}
        onClose={() => setTicketPrefill(null)}
        onCreated={handleTicketCreated}
      />
    </div>
  );
}
