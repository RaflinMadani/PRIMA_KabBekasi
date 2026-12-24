import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Database,
  Download,
  HelpCircle,
  Loader2,
  Play,
  Printer,
  RefreshCw,
  Server,
  ShieldAlert,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { env } from '../config/env';
import { pillarNavItems } from '../config/navigation';
import { useAuth } from '../features/auth/AuthContext';
import { ROLE_LABELS } from '../features/auth/types';
import { useHealth } from '../features/health/useHealth';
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
import { ApiError } from '../lib/api-client';

function formatTime(value: Date | string | null | undefined) {
  if (!value) return '—';
  return new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

interface KPICardProps {
  label: string;
  value: number | string;
  sublabel?: string;
  icon: React.ReactNode;
  tone: string;
  to?: string;
}

function KPICard({ label, value, sublabel, icon, tone, to }: KPICardProps) {
  const inner = (
    <div className={`rounded-xl border bg-white p-4 shadow-sm transition ${tone} ${to ? 'hover:shadow' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      {sublabel && <p className="mt-1 text-xs text-slate-500">{sublabel}</p>}
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}

function SystemHealthStrip() {
  const { state, refresh } = useHealth();

  let badge = (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memeriksa koneksi sistem...
    </span>
  );

  if (state.status === 'success' && state.report.status === 'ok') {
    badge = (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        API v{state.report.version} &amp; PostgreSQL terhubung ({state.report.database.latency_ms.toFixed(1)} ms)
      </span>
    );
  } else if (state.status === 'success') {
    badge = (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
        <AlertTriangle className="h-4 w-4 text-amber-500" />
        Terhubung, tabel belum lengkap: {state.report.database.missing_tables.join(', ')}
      </span>
    );
  } else if (state.status === 'error') {
    badge = (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
        <XCircle className="h-4 w-4 text-red-600" />
        {state.error.code} — {state.error.message}
      </span>
    );
  }

  return (
    <section
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm print:hidden"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Server className="h-3.5 w-3.5 text-slate-400" /> Status Sistem
        </span>
        <span className="hidden text-slate-300 sm:inline">|</span>
        {badge}
      </div>
      <div className="flex items-center gap-3">
        <code className="hidden text-[11px] text-slate-400 md:inline">GET {env.apiBaseUrl}/health</code>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={state.status === 'loading'}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${state.status === 'loading' ? 'animate-spin' : ''}`} />
          Cek DB
        </button>
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const canRunAll = user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [hygieneSummary, setHygieneSummary] = useState<HygieneSummary | null>(null);
  const [batch, setBatch] = useState<BatchRunStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [exporting, setExporting] = useState<'services' | 'similarity' | 'tickets' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
          setNotice(
            `Pengecekan massal selesai (${res.data.completed}/${res.data.total} layanan diperiksa).`,
          );
          void loadSummary();
        }
      } catch {
        // biarkan interval berikutnya mencoba lagi
      }
    }, 1500);

    return () => window.clearInterval(timer);
  }, [batch?.running, loadSummary]);

  async function handleRunAll() {
    setTriggering(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runAllHealthChecks();
      setBatch(res.data);
      wasRunningRef.current = res.data.running;
      setNotice(res.message);
      if (!res.data.running) {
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
      if (kind === 'services') await downloadServicesReportCsv();
      else if (kind === 'similarity') await downloadSimilarityReportCsv();
      else await downloadTicketsReportCsv();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor laporan CSV.');
    } finally {
      setExporting(null);
    }
  }

  const isRunning = batch?.running ?? false;
  const progressPct =
    batch && batch.total > 0 ? Math.min(100, Math.round((batch.completed / batch.total) * 100)) : 0;
  const downAndErrorCount =
    (summary?.status_counts.down ?? 0) + (summary?.status_counts.error ?? 0);
  const ticketSum = summary?.ticket_summary;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Kop Laporan Eksekutif khusus tampilan Cetak / Save as PDF */}
      <section className="hidden border-b-2 border-slate-900 pb-4 print:block">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
              Pemerintah Kabupaten Bekasi · Dinas Komunikasi, Informatika, Persandian dan Statistik
            </p>
            <h1 className="mt-1 text-xl font-extrabold text-slate-900">
              Laporan Eksekutif PRIMA — Kesehatan, Kebersihan Data &amp; Insiden Layanan Digital
            </h1>
          </div>
          <div className="text-right text-xs text-slate-600">
            <p>Dicetak: {formatTime(new Date())}</p>
            {user && (
              <p>
                Oleh: {user.full_name} ({ROLE_LABELS[user.role]})
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Header aksi monitoring */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Ringkasan Kesehatan Layanan Digital</h2>
          <p className="text-xs text-slate-500">
            Data agregasi langsung dari PostgreSQL · Pengecekan terakhir:{' '}
            <span className="font-medium text-slate-700">{formatTime(summary?.last_run_at)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Cetak Laporan Eksekutif
          </button>

          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadSummary();
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Muat Ulang
          </button>

          {canRunAll && (
            <button
              type="button"
              onClick={() => void handleRunAll()}
              disabled={triggering || isRunning}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {triggering || isRunning ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {isRunning ? 'Sedang Mengecek...' : 'Jalankan Cek Semua'}
            </button>
          )}
        </div>
      </div>

      {/* Bar cepat Ekspor Laporan CSV (UTF-8 BOM untuk Excel Windows) */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm print:hidden">
        <div className="text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Ekspor Laporan Eksekutif (CSV Excel UTF-8 BOM):</span>{' '}
          Unduh rekap langsung sesuai hak akses role &amp; cakupan OPD.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExportReport('services')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-50"
          >
            {exporting === 'services' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Katalog &amp; Kesehatan (.csv)
          </button>
          {canRunAll && (
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExportReport('similarity')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-50"
            >
              {exporting === 'similarity' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Kemiripan Fungsi (.csv)
            </button>
          )}
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExportReport('tickets')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-50"
          >
            {exporting === 'tickets' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Tiket &amp; CSIRT (.csv)
          </button>
        </div>
      </section>

      {/* Indikator progres batch run-all */}
      {isRunning && batch && (
        <section
          className="rounded-xl border border-sky-200 bg-sky-50/80 p-4 shadow-sm"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold text-sky-900">
              <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
              Worker pool sedang memeriksa layanan aktif ({batch.completed} / {batch.total})
            </span>
            <span className="font-mono text-xs font-semibold text-sky-800">{progressPct}%</span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-sky-200/80">
            <div
              className="h-full rounded-full bg-sky-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-sky-900/80">
            <span>UP: {batch.counts.up}</span>
            <span>Lambat: {batch.counts.degraded}</span>
            <span>DOWN: {batch.counts.down}</span>
            <span>Anomali: {batch.counts.anomaly}</span>
            <span>Error: {batch.counts.error}</span>
          </div>
        </section>
      )}

      {notice && !isRunning && (
        <div
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"
        >
          {notice}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {/* Kartu KPI utama */}
      <section aria-label="Ringkasan KPI Monitoring">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <KPICard
            label="Layanan Aktif"
            value={summary?.total_active_services ?? 0}
            sublabel={`${summary?.monitorable_services ?? 0} dipantau`}
            icon={<Database className="h-4 w-4 text-sky-600" aria-hidden="true" />}
            tone="border-slate-200"
            to="/services"
          />
          <KPICard
            label="Data Hygiene Score"
            value={hygieneSummary ? `${hygieneSummary.hygiene_score.toFixed(1)}` : '—'}
            sublabel={
              hygieneSummary
                ? `${hygieneSummary.total_issues} temuan · ${hygieneSummary.clean_services}/${hygieneSummary.total_services} bersih`
                : 'Skor kebersihan katalog (0–100)'
            }
            icon={<ClipboardCheck className="h-4 w-4 text-teal-600" aria-hidden="true" />}
            tone={
              !hygieneSummary
                ? 'border-slate-200'
                : hygieneSummary.hygiene_score >= 85
                  ? 'border-emerald-200'
                  : hygieneSummary.hygiene_score >= 65
                    ? 'border-amber-200'
                    : 'border-red-200'
            }
            to="/hygiene"
          />
          <KPICard
            label="Tiket Aktif"
            value={ticketSum?.active_total ?? 0}
            sublabel={`${ticketSum?.open ?? 0} open · ${ticketSum?.in_progress ?? 0} in progress`}
            icon={<Ticket className="h-4 w-4 text-indigo-600" aria-hidden="true" />}
            tone={(ticketSum?.active_total ?? 0) > 0 ? 'border-indigo-200' : 'border-slate-200'}
            to="/tickets?status=active"
          />
          <KPICard
            label="Eskalasi CSIRT"
            value={ticketSum?.escalated_csirt ?? 0}
            sublabel="Tiket keamanan aktif"
            icon={<ShieldAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />}
            tone={(ticketSum?.escalated_csirt ?? 0) > 0 ? 'border-rose-300' : 'border-slate-200'}
            to="/tickets?escalated_csirt=true"
          />
          <KPICard
            label="UP"
            value={summary?.status_counts.up ?? 0}
            sublabel="Respons normal"
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />}
            tone="border-emerald-200"
            to="/services"
          />
          <KPICard
            label="Lambat"
            value={summary?.status_counts.degraded ?? 0}
            sublabel="Degraded / 4xx"
            icon={<Clock className="h-4 w-4 text-amber-500" aria-hidden="true" />}
            tone="border-amber-200"
            to="/services"
          />
          <KPICard
            label="DOWN"
            value={downAndErrorCount}
            sublabel={
              summary && summary.status_counts.error > 0
                ? `${summary.status_counts.down} down, ${summary.status_counts.error} error`
                : 'Tidak dapat diakses'
            }
            icon={<XCircle className="h-4 w-4 text-red-600" aria-hidden="true" />}
            tone="border-red-200"
            to="/services"
          />
          <KPICard
            label="Belum Dicek"
            value={summary?.status_counts.unchecked ?? 0}
            sublabel="Menunggu cek"
            icon={<HelpCircle className="h-4 w-4 text-slate-400" aria-hidden="true" />}
            tone="border-slate-200"
            to="/services"
          />
          <KPICard
            label="SSL Kritis"
            value={summary?.ssl_critical_count ?? 0}
            sublabel={
              summary && summary.ssl_expired_count > 0
                ? `${summary.ssl_expired_count} kedaluwarsa`
                : '< 30 hari'
            }
            icon={<ShieldAlert className="h-4 w-4 text-orange-600" aria-hidden="true" />}
            tone="border-orange-200"
          />
          <KPICard
            label="Anomali Konten"
            value={summary?.anomaly_count ?? 0}
            sublabel="Judol / Defacement"
            icon={<AlertOctagon className="h-4 w-4 text-rose-600" aria-hidden="true" />}
            tone="border-rose-200"
          />
        </div>
      </section>

      {/* Daftar layanan prioritas bermasalah */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-rose-600" aria-hidden="true" />
            <h3 className="font-semibold text-slate-900">Layanan Prioritas Bermasalah</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              {summary?.priority_issues.length ?? 0}
            </span>
          </div>
          <Link
            to="/services"
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700"
          >
            Lihat semua katalog <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Layanan</th>
                <th className="px-4 py-3">OPD</th>
                <th className="px-4 py-3">Status &amp; Latensi</th>
                <th className="px-4 py-3">Temuan / Detail</th>
                <th className="px-4 py-3">Dicek Pada</th>
                <th className="px-4 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !summary ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
                      Memuat ringkasan monitoring...
                    </span>
                  </td>
                </tr>
              ) : !summary || summary.priority_issues.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    {summary && summary.status_counts.unchecked === summary.total_active_services
                      ? 'Belum ada hasil pengecekan. Klik "Jalankan Cek Semua" atau buka salah satu layanan untuk memulai pemantauan.'
                      : 'Tidak ada layanan bermasalah (DOWN / SSL kritis / anomali) saat ini.'}
                  </td>
                </tr>
              ) : (
                summary.priority_issues.map((issue) => (
                  <tr key={issue.service_id} className="hover:bg-slate-50/80">
                    <td className="max-w-xs px-4 py-3">
                      <Link
                        to={`/services/${issue.service_id}`}
                        className="font-medium text-slate-900 hover:text-sky-700 hover:underline"
                      >
                        {issue.service_name}
                      </Link>
                      {issue.acronym && (
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                          {issue.acronym}
                        </span>
                      )}
                      {issue.url && (
                        <p className="mt-0.5 truncate text-xs text-slate-400">{issue.url}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{issue.opd_name}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <HealthStatusBadge
                        status={issue.last_health_status}
                        latencyMs={issue.latency_ms}
                      />
                      {issue.http_status_code !== null && (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          HTTP {issue.http_status_code}
                        </p>
                      )}
                    </td>
                    <td className="max-w-sm px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {issue.issue_types.map((t) => (
                          <span
                            key={t}
                            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              t === 'anomaly' || t === 'down' || t === 'ssl_expired'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {ISSUE_TYPE_LABELS[t] ?? t}
                          </span>
                        ))}
                        {issue.ssl_days_remaining !== null && issue.ssl_days_remaining < 30 && (
                          <span className="rounded bg-orange-50 px-1.5 py-0.5 font-mono text-[11px] text-orange-800 ring-1 ring-orange-200">
                            SSL: {issue.ssl_days_remaining} hari
                          </span>
                        )}
                      </div>
                      {issue.anomaly_flags.length > 0 && (
                        <p className="mt-1 truncate text-xs font-medium text-rose-700">
                          Flag: {issue.anomaly_flags.join(', ')}
                        </p>
                      )}
                      {issue.error_message && (
                        <p className="mt-1 truncate text-xs text-slate-600" title={issue.error_message}>
                          {issue.error_message}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatTime(issue.checked_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Link
                        to={`/services/${issue.service_id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                      >
                        Detail
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Ringkasan 4 Pilar PRIMA */}
      <section className="print:hidden">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">4 Pilar PRIMA</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {pillarNavItems.map((item) => {
            const Icon = item.icon;
            const targetPath = item.path === '/monitoring' ? '/services' : item.path;
            return (
              <Link
                key={item.path}
                to={targetPath}
                className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-sky-300 hover:shadow"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="rounded-lg bg-sky-50 p-2 text-sky-700">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h4 className="font-semibold text-slate-900 group-hover:text-sky-700">{item.label}</h4>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                    Aktif
                  </span>
                </div>
                <p className="mt-2.5 text-sm text-slate-600">{item.description}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <SystemHealthStrip />
    </div>
  );
}
