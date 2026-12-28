import {
  Activity,
  AlertOctagon,
  ArrowRight,
  ClipboardCheck,
  Download,
  Loader2,
  Play,
  Printer,
  RefreshCw,
  ShieldAlert,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { fetchHygieneSummary } from '../features/hygiene/api';
import type { HygieneSummary } from '../features/hygiene/types';
import {
  fetchBatchRunStatus,
  fetchDashboardSummary,
  runAllHealthChecks,
} from '../features/monitoring/api';
import HealthStatusBadge from '../features/monitoring/HealthStatusBadge';
import {
  ISSUE_TYPE_LABELS,
  type BatchRunStatus,
  type DashboardSummary,
} from '../features/monitoring/types';
import {
  downloadServicesReportCsv,
  downloadSimilarityReportCsv,
  downloadTicketsReportCsv,
} from '../features/reports/api';
import { exportExecutivePdf } from '../features/reports/exportExecutivePdf';
import { ApiError } from '../lib/api-client';
import { formatDateTimeWIB, formatObservationTime } from '../lib/format-date';

interface TelemetryMetricProps {
  label: string;
  value: number;
  sublabel: string;
  dotClass: string;
  valueClass?: string;
  to?: string;
}

function TelemetryMetric({
  label,
  value,
  sublabel,
  dotClass,
  valueClass = 'text-ink',
  to,
}: TelemetryMetricProps) {
  const content = (
    <div className="flex h-full flex-col justify-between px-4 py-3.5 transition-colors duration-150">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
          <span className="text-xs font-semibold text-ink-muted transition-colors duration-150 group-hover:text-brand-ink group-focus-visible:text-brand-ink">
            {label}
          </span>
        </div>
        {to && (
          <ArrowRight
            className="h-3.5 w-3.5 shrink-0 text-ink-muted/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-ink group-focus-visible:text-brand-ink print:hidden"
            aria-hidden="true"
          />
        )}
      </div>
      <p className={`mt-2 font-display text-2xl font-bold tabular-nums leading-none ${valueClass}`}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-ink-muted">{sublabel}</p>
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="group block bg-surface transition-colors duration-150 hover:bg-brand-soft/60 active:bg-brand-soft focus-visible:relative focus-visible:z-10 focus-visible:bg-brand-soft/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand print:bg-white"
      >
        {content}
      </Link>
    );
  }

  return <div className="bg-surface print:bg-white">{content}</div>;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canRunAll = user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [hygieneSummary, setHygieneSummary] = useState<HygieneSummary | null>(null);
  const [batch, setBatch] = useState<BatchRunStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [exporting, setExporting] = useState<'services' | 'similarity' | 'tickets' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wasRunningRef = useRef(false);

  const loadSummary = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    try {
      const [dashRes, hygieneRes] = await Promise.all([
        fetchDashboardSummary(signal),
        fetchHygieneSummary(signal).catch(() => null),
      ]);
      setSummary(dashRes.data);
      setBatch(dashRes.data.batch_status);
      wasRunningRef.current = dashRes.data.batch_status.running;
      if (hygieneRes) {
        setHygieneSummary(hygieneRes.data);
      }
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof ApiError ? err.message : 'Gagal memuat ringkasan dashboard monitoring.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSummary(controller.signal);
    return () => controller.abort();
  }, [loadSummary]);

  // Poll status batch saat pengecekan massal sedang berjalan.
  useEffect(() => {
    if (!batch?.running) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetchBatchRunStatus();
        setBatch(res.data);
        if (!res.data.running && wasRunningRef.current) {
          wasRunningRef.current = false;
          showToast(
            `Pengecekan massal selesai (${res.data.completed}/${res.data.total} layanan diperiksa).`,
            'success',
          );
          void loadSummary();
        }
      } catch {
        // Biarkan interval berikutnya mencoba ulang saat koneksi sementara terganggu.
      }
    }, 1500);

    return () => window.clearInterval(timer);
  }, [batch?.running, loadSummary, showToast]);

  async function handleRunAll() {
    setTriggering(true);
    setError(null);
    try {
      const res = await runAllHealthChecks();
      setBatch(res.data);
      wasRunningRef.current = res.data.running;
      if (res.data.running) {
        showToast(res.message || 'Pengecekan massal seluruh layanan dimulai.', 'info');
      } else {
        showToast(
          `Pengecekan massal selesai (${res.data.completed}/${res.data.total} layanan diperiksa).`,
          'success',
        );
        void loadSummary();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memulai pengecekan seluruh layanan.');
      void loadSummary();
    } finally {
      setTriggering(false);
    }
  }

  async function handleExportReport(kind: 'services' | 'similarity' | 'tickets') {
    setExporting(kind);
    setError(null);
    try {
      if (kind === 'services') {
        await downloadServicesReportCsv();
        showToast('Ekspor CSV katalog layanan selesai.', 'success');
      } else if (kind === 'similarity') {
        await downloadSimilarityReportCsv();
        showToast('Ekspor CSV kemiripan layanan selesai.', 'success');
      } else {
        await downloadTicketsReportCsv();
        showToast('Ekspor CSV daftar tiket selesai.', 'success');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor laporan CSV.');
    } finally {
      setExporting(null);
    }
  }

  async function handleExportPdf() {
    if (!summary) {
      showToast('Data ringkasan belum siap untuk diekspor ke PDF.', 'info');
      return;
    }
    setExporting('pdf');
    setError(null);
    try {
      const filename = await exportExecutivePdf({
        summary,
        hygieneSummary,
        printedBy: user?.full_name ?? null,
      });
      showToast(`Ekspor PDF selesai (${filename}).`, 'success');
    } catch {
      const message = 'Gagal membuat file PDF laporan eksekutif.';
      setError(message);
      showToast(message, 'error');
    } finally {
      setExporting(null);
    }
  }

  const isRunning = batch?.running ?? false;
  const progressPct =
    batch && batch.total > 0 ? Math.min(100, Math.round((batch.completed / batch.total) * 100)) : 0;

  const upCount = summary?.status_counts.up ?? 0;
  const degradedCount = summary?.status_counts.degraded ?? 0;
  const downCount = summary?.status_counts.down ?? 0;
  const errorCount = summary?.status_counts.error ?? 0;
  const downAndErrorCount = downCount + errorCount;
  const anomalyStatusCount = summary?.status_counts.anomaly ?? 0;
  const uncheckedCount = summary?.status_counts.unchecked ?? 0;
  const statusTotal = upCount + degradedCount + downAndErrorCount + anomalyStatusCount + uncheckedCount;

  const ticketSum = summary?.ticket_summary;
  const hygieneScoreTone = !hygieneSummary
    ? 'text-ink-muted'
    : hygieneSummary.hygiene_score >= 85
      ? 'text-status-up'
      : hygieneSummary.hygiene_score >= 65
        ? 'text-status-warn'
        : 'text-status-down';

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Kop Laporan Eksekutif khusus Cetak / Save as PDF */}
      <section className="hidden border-b-2 border-ink pb-4 print:block">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/logo-prima-mark.png"
              alt="Logo PRIMA"
              width={512}
              height={512}
              className="h-12 w-12 shrink-0 object-contain mix-blend-multiply"
            />
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">
                Pemerintah Kabupaten Bekasi · Dinas Komunikasi, Informatika, Persandian dan Statistik
              </p>
              <p className="mt-1 font-display text-xl font-extrabold text-ink">
                Laporan Eksekutif PRIMA: Kesehatan, Kebersihan Data, dan Insiden Layanan Digital
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right text-xs text-ink-muted">
            <p>Dicetak: {formatDateTimeWIB(new Date())}</p>
            {user && <p>Oleh: {user.full_name}</p>}
          </div>
        </div>
      </section>

      {/* Baris kendali atas: waktu pengamatan & aksi pemantauan */}
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">
            Ringkasan Kesehatan Layanan
          </h1>
          <p className="mt-0.5 font-mono text-xs text-ink-muted">
            {formatObservationTime(summary?.last_run_at)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadSummary();
            }}
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 text-ink-muted ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            Muat Ulang
          </button>

          {canRunAll && (
            <button
              type="button"
              onClick={() => void handleRunAll()}
              disabled={triggering || isRunning}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60"
            >
              {triggering || isRunning ? (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {isRunning ? 'Sedang Mengecek...' : 'Jalankan Cek Semua'}
            </button>
          )}
        </div>
      </div>

      {/* Utilitas ekspor laporan & cetak PDF */}
      <section
        aria-label="Ekspor laporan dan cetak"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 print:hidden"
      >
        <span className="text-xs font-semibold text-ink">Ekspor Laporan</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExportReport('services')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
          >
            {exporting === 'services' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Katalog (CSV)
          </button>
          {canRunAll && (
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExportReport('similarity')}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
            >
              {exporting === 'similarity' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Kemiripan (CSV)
            </button>
          )}
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExportReport('tickets')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
          >
            {exporting === 'tickets' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Tiket (CSV)
          </button>
          <button
            type="button"
            disabled={exporting !== null || !summary}
            onClick={() => void handleExportPdf()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft disabled:opacity-50 sm:min-h-9"
          >
            {exporting === 'pdf' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Ekspor PDF
          </button>
        </div>
      </section>

      {/* Progres pengecekan massal */}
      {isRunning && batch && (
        <section
          className="rounded-xl border border-brand-border bg-brand-soft p-4 print:hidden"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold text-brand-ink">
              <Loader2
                className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                aria-hidden="true"
              />
              Sedang memeriksa layanan aktif ({batch.completed} / {batch.total})
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-brand-ink">
              {progressPct}%
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-brand-border/70">
            <div
              className="h-full rounded-full bg-brand transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs tabular-nums text-ink">
            <span>UP: {batch.counts.up}</span>
            <span>Lambat: {batch.counts.degraded}</span>
            <span>DOWN: {batch.counts.down}</span>
            <span>Anomali: {batch.counts.anomaly}</span>
            <span>Error: {batch.counts.error}</span>
          </div>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border print:hidden"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Ringkasan KPI: tata letak asimetris 2 panel (telemetri layanan + tata kelola insiden) */}
      <section aria-label="Ringkasan KPI Monitoring" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Panel Kiri: Kesehatan Pemantauan & Distribusi Status */}
        <article className="overflow-hidden rounded-xl border border-line bg-surface lg:col-span-8 print:border-line-strong/40">
          <div className="px-5 pt-5 pb-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-3">
                <Link
                  to="/services"
                  className="font-display text-3xl font-extrabold tabular-nums tracking-tight text-ink transition-colors duration-150 hover:text-brand-ink"
                >
                  {summary?.total_active_services ?? 0}
                </Link>
                <div>
                  <p className="text-sm font-semibold text-ink">Layanan Aktif</p>
                  <p className="text-xs tabular-nums text-ink-muted">
                    {summary?.monitorable_services ?? 0} layanan dapat dipantau otomatis
                  </p>
                </div>
              </div>

              <Link
                to="/services"
                className="inline-flex min-h-11 items-center text-xs font-semibold text-brand-ink transition-colors duration-150 hover:text-brand-hover hover:underline sm:min-h-9 print:hidden"
              >
                Buka katalog layanan
              </Link>
            </div>

            {/* Bilah proporsi status kesehatan aktual */}
            <div
              role="img"
              aria-label={`Distribusi status pemantauan: ${upCount} UP, ${degradedCount} lambat, ${downAndErrorCount} DOWN atau error, ${anomalyStatusCount} anomali, ${uncheckedCount} belum dicek`}
              className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle"
            >
              {statusTotal > 0 && (
                <>
                  {upCount > 0 && (
                    <div
                      className="h-full bg-status-up"
                      style={{ width: `${(upCount / statusTotal) * 100}%` }}
                    />
                  )}
                  {degradedCount > 0 && (
                    <div
                      className="h-full bg-status-warn"
                      style={{ width: `${(degradedCount / statusTotal) * 100}%` }}
                    />
                  )}
                  {downAndErrorCount > 0 && (
                    <div
                      className="h-full bg-status-down"
                      style={{ width: `${(downAndErrorCount / statusTotal) * 100}%` }}
                    />
                  )}
                  {anomalyStatusCount > 0 && (
                    <div
                      className="h-full bg-status-anomaly"
                      style={{ width: `${(anomalyStatusCount / statusTotal) * 100}%` }}
                    />
                  )}
                  {uncheckedCount > 0 && (
                    <div
                      className="h-full bg-line-strong/60"
                      style={{ width: `${(uncheckedCount / statusTotal) * 100}%` }}
                    />
                  )}
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3">
            <TelemetryMetric
              label="UP"
              value={upCount}
              sublabel="Respons normal"
              dotClass="bg-status-up"
              valueClass={upCount > 0 ? 'text-status-up' : 'text-ink'}
              to="/services?health_status=up"
            />
            <TelemetryMetric
              label="Lambat"
              value={degradedCount}
              sublabel="Respons lambat"
              dotClass="bg-status-warn"
              valueClass={degradedCount > 0 ? 'text-status-warn' : 'text-ink'}
              to="/services?health_status=degraded"
            />
            <TelemetryMetric
              label="DOWN"
              value={downAndErrorCount}
              sublabel={
                errorCount > 0
                  ? `${downCount} mati, ${errorCount} error`
                  : 'Tidak dapat diakses'
              }
              dotClass="bg-status-down"
              valueClass={downAndErrorCount > 0 ? 'text-status-down' : 'text-ink'}
              to="/services?health_status=down_or_error"
            />
            <TelemetryMetric
              label="Belum Dicek"
              value={uncheckedCount}
              sublabel="Menunggu pengecekan"
              dotClass="bg-ink-muted"
              to="/services?health_status=unchecked"
            />
            <TelemetryMetric
              label="SSL Kritis"
              value={summary?.ssl_critical_count ?? 0}
              sublabel={
                summary && summary.ssl_expired_count > 0
                  ? `${summary.ssl_expired_count} kedaluwarsa`
                  : 'Masa aktif < 30 hari'
              }
              dotClass="bg-status-error"
              valueClass={(summary?.ssl_critical_count ?? 0) > 0 ? 'text-status-error' : 'text-ink'}
              to="/services?health_status=ssl_critical"
            />
            <TelemetryMetric
              label="Anomali Konten"
              value={summary?.anomaly_count ?? 0}
              sublabel="Judol / Defacement"
              dotClass="bg-status-anomaly"
              valueClass={(summary?.anomaly_count ?? 0) > 0 ? 'text-status-anomaly' : 'text-ink'}
              to="/services?health_status=anomaly"
            />
          </div>
        </article>

        {/* Panel Kanan: Tata Kelola Data & Eskalasi Insiden */}
        <article className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface lg:col-span-4 print:border-line-strong/40">
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="font-display text-sm font-bold text-ink">Tata Kelola &amp; Insiden</h2>
          </div>

          <div className="flex flex-1 flex-col divide-y divide-line">
            <Link
              to="/hygiene"
              className="flex flex-1 items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-subtle/80 active:bg-surface-subtle"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                  <ClipboardCheck className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                  <span>Skor Kebersihan Data</span>
                </div>
                <p className="mt-1 truncate text-xs text-ink-muted">
                  {hygieneSummary
                    ? `${hygieneSummary.total_issues} temuan · ${hygieneSummary.clean_services}/${hygieneSummary.total_services} bersih`
                    : 'Skala 0-100'}
                </p>
              </div>
              <p className={`shrink-0 font-display text-2xl font-extrabold tabular-nums ${hygieneScoreTone}`}>
                {hygieneSummary ? hygieneSummary.hygiene_score.toFixed(1) : '-'}
              </p>
            </Link>

            <Link
              to="/tickets?status=active"
              className="flex flex-1 items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-subtle/80 active:bg-surface-subtle"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                  <Ticket className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                  <span>Tiket Aktif</span>
                </div>
                <p className="mt-1 truncate text-xs text-ink-muted">
                  {ticketSum?.open ?? 0} terbuka · {ticketSum?.in_progress ?? 0} diproses
                </p>
              </div>
              <p className="shrink-0 font-display text-2xl font-extrabold tabular-nums text-ink">
                {ticketSum?.active_total ?? 0}
              </p>
            </Link>

            <Link
              to="/tickets?escalated_csirt=true"
              className="flex flex-1 items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-subtle/80 active:bg-surface-subtle"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-status-anomaly" aria-hidden="true" />
                  <span>Eskalasi CSIRT</span>
                </div>
                <p className="mt-1 truncate text-xs text-ink-muted">Tiket keamanan aktif</p>
              </div>
              <p
                className={`shrink-0 font-display text-2xl font-extrabold tabular-nums ${
                  (ticketSum?.escalated_csirt ?? 0) > 0 ? 'text-status-anomaly' : 'text-ink'
                }`}
              >
                {ticketSum?.escalated_csirt ?? 0}
              </p>
            </Link>
          </div>
        </article>
      </section>

      {/* Titik fokus utama: Daftar Layanan Prioritas Bermasalah */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs print:border-line-strong/40">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 shrink-0 text-status-down" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-ink">
              Layanan Prioritas Bermasalah
            </h2>
            <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink-muted">
              {summary?.priority_issues.length ?? 0}
            </span>
          </div>
          <Link
            to="/services"
            className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:text-brand-hover hover:underline sm:min-h-9 print:hidden"
          >
            <span>Lihat semua katalog</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="min-w-full divide-y divide-line text-left text-sm print:w-full print:table-fixed">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Layanan
                </th>
                <th scope="col" className="px-4 py-3">
                  OPD
                </th>
                <th scope="col" className="px-4 py-3">
                  Status &amp; Latensi
                </th>
                <th scope="col" className="px-4 py-3">
                  Temuan / Detail
                </th>
                <th scope="col" className="px-4 py-3">
                  Waktu Pengamatan
                </th>
                <th scope="col" className="px-4 py-3 text-right print:hidden">
                  Tindakan
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading && !summary ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-2">
                      <Loader2
                        className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      Memuat daftar layanan prioritas bermasalah...
                    </span>
                  </td>
                </tr>
              ) : !summary || summary.priority_issues.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-muted">
                    {summary && summary.status_counts.unchecked === summary.total_active_services ? (
                      <div className="mx-auto max-w-md space-y-1">
                        <p className="font-medium text-ink">Belum ada hasil pengecekan layanan.</p>
                        <p className="text-xs text-ink-muted">
                          Jalankan tombol &ldquo;Jalankan Cek Semua&rdquo; di atas atau buka salah satu
                          layanan di katalog untuk memulai pemantauan.
                        </p>
                      </div>
                    ) : (
                      <div className="mx-auto max-w-md space-y-1">
                        <p className="font-medium text-ink">
                          Seluruh layanan terpantau tanpa temuan prioritas.
                        </p>
                        <p className="text-xs text-ink-muted">
                          Tidak ada layanan berstatus DOWN, SSL kritis, atau anomali konten saat ini.
                        </p>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                summary.priority_issues.map((issue) => (
                  <tr
                    key={issue.service_id}
                    className="transition-colors duration-150 hover:bg-surface-subtle/60"
                  >
                    <td className="max-w-xs px-4 py-3.5">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/services/${issue.service_id}`}
                            className="font-semibold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                          >
                            {issue.service_name}
                          </Link>
                          {issue.acronym && (
                            <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                              {issue.acronym}
                            </span>
                          )}
                        </div>
                        {issue.url && (
                          <p className="truncate font-mono text-xs text-ink-muted print:whitespace-normal print:break-all">
                            {issue.url}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-ink print:whitespace-normal print:break-words">{issue.opd_name}</td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <HealthStatusBadge
                        status={issue.last_health_status}
                        latencyMs={issue.latency_ms}
                      />
                      {issue.http_status_code !== null && (
                        <p className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
                          HTTP {issue.http_status_code}
                        </p>
                      )}
                    </td>
                    <td className="max-w-sm px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {issue.issue_types.map((t) => (
                          <span
                            key={t}
                            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                              t === 'anomaly'
                                ? 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border'
                                : t === 'down' || t === 'ssl_expired'
                                  ? 'bg-status-down-bg text-status-down ring-status-down-border'
                                  : 'bg-status-warn-bg text-status-warn ring-status-warn-border'
                            }`}
                          >
                            {ISSUE_TYPE_LABELS[t] ?? t}
                          </span>
                        ))}
                        {issue.ssl_days_remaining !== null && issue.ssl_days_remaining < 30 && (
                          <span className="rounded bg-status-error-bg px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-status-error ring-1 ring-inset ring-status-error-border">
                            SSL: {issue.ssl_days_remaining} hari
                          </span>
                        )}
                      </div>
                      {issue.anomaly_flags.length > 0 && (
                        <p className="mt-1.5 flex items-center gap-1 truncate text-xs font-medium text-status-anomaly print:whitespace-normal print:break-words">
                          <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate print:whitespace-normal print:break-words">Kata kunci: {issue.anomaly_flags.join(', ')}</span>
                        </p>
                      )}
                      {issue.error_message && (
                        <p className="mt-1 truncate text-xs text-ink-muted print:whitespace-normal print:break-words" title={issue.error_message}>
                          {issue.error_message}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs tabular-nums text-ink-muted">
                      {formatDateTimeWIB(issue.checked_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right print:hidden">
                      <Link
                        to={`/services/${issue.service_id}`}
                        className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft sm:min-h-9"
                      >
                        Detail
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
