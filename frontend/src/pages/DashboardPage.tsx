import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Play, RefreshCw, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { useHygieneSummaryQuery } from '../features/hygiene/queries';
import DashboardExportToolbar, {
  type DashboardExportKind,
} from '../features/monitoring/components/DashboardExportToolbar';
import DashboardGovernancePanel from '../features/monitoring/components/DashboardGovernancePanel';
import DashboardPriorityIssuesTable from '../features/monitoring/components/DashboardPriorityIssuesTable';
import DashboardTelemetryPanel from '../features/monitoring/components/DashboardTelemetryPanel';
import {
  useBatchRunStatusQuery,
  useDashboardSummaryQuery,
  useRunAllHealthChecksMutation,
} from '../features/monitoring/queries';
import {
  downloadServicesReportCsv,
  downloadSimilarityReportCsv,
  downloadTicketsReportCsv,
  fetchTicketsReportJson,
} from '../features/reports/api';
import { ApiError } from '../lib/api-client';
import { formatDateTimeWIB, formatObservationTime } from '../lib/format-date';
import { queryKeys } from '../lib/query-keys';

export default function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const canRunAll = user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';

  const [exporting, setExporting] = useState<DashboardExportKind | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pollingActive, setPollingActive] = useState(false);

  const dashboardQuery = useDashboardSummaryQuery();
  const hygieneQuery = useHygieneSummaryQuery();
  const batchQuery = useBatchRunStatusQuery(pollingActive);
  const runAllMutation = useRunAllHealthChecksMutation();

  const summary = dashboardQuery.data ?? null;
  const hygieneSummary = hygieneQuery.data ?? null;
  const batch = batchQuery.data ?? summary?.batch_status ?? null;
  const isRunning = batch?.running ?? false;

  const wasRunningRef = useRef(false);

  useEffect(() => {
    if (summary?.batch_status.running) {
      setPollingActive(true);
      wasRunningRef.current = true;
    }
  }, [summary?.batch_status.running]);

  useEffect(() => {
    const polled = batchQuery.data;
    if (!polled) return;
    if (polled.running) {
      wasRunningRef.current = true;
      return;
    }
    if (wasRunningRef.current) {
      wasRunningRef.current = false;
      setPollingActive(false);
      showToast(
        `Pengecekan massal selesai (${polled.completed}/${polled.total} layanan diperiksa).`,
        'success',
      );
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
      ]);
    }
  }, [batchQuery.data, queryClient, showToast]);

  async function handleRunAll() {
    setActionError(null);
    try {
      const res = await runAllMutation.mutateAsync();
      wasRunningRef.current = res.data.running;
      setPollingActive(res.data.running);
      if (res.data.running) {
        showToast(res.message || 'Pengecekan massal seluruh layanan dimulai.', 'info');
      } else {
        showToast(
          `Pengecekan massal selesai (${res.data.completed}/${res.data.total} layanan diperiksa).`,
          'success',
        );
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Gagal memulai pengecekan seluruh layanan.',
      );
      void dashboardQuery.refetch();
    }
  }

  async function handleExportReport(kind: 'services' | 'similarity' | 'tickets') {
    setExporting(kind);
    setActionError(null);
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
      setActionError(err instanceof ApiError ? err.message : 'Gagal mengekspor laporan CSV.');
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
    setActionError(null);
    try {
      const [ticketsRes, { exportExecutivePdf }] = await Promise.all([
        fetchTicketsReportJson(),
        import('../features/reports/exportExecutivePdf'),
      ]);
      const scopedOpd =
        ticketsRes.meta?.scoped_opd ?? (user?.role === 'operator_opd' ? user.opd_name : null);
      const filename = await exportExecutivePdf({
        summary,
        hygieneSummary,
        tickets: ticketsRes.data ?? [],
        ticketSummary: ticketsRes.meta?.summary ?? null,
        scopedOpd,
        printedBy: user?.full_name ?? null,
      });
      showToast(`Ekspor PDF selesai (${filename}).`, 'success');
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Gagal membuat file PDF laporan eksekutif.';
      setActionError(message);
      showToast(message, 'error');
    } finally {
      setExporting(null);
    }
  }

  const loading = dashboardQuery.isPending || dashboardQuery.isFetching;
  const queryError =
    dashboardQuery.error instanceof ApiError
      ? dashboardQuery.error.message
      : dashboardQuery.isError
        ? 'Gagal memuat ringkasan dashboard monitoring.'
        : null;
  const error = actionError ?? queryError;

  const progressPct =
    batch && batch.total > 0 ? Math.min(100, Math.round((batch.completed / batch.total) * 100)) : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <section className="hidden border-b-2 border-ink pb-4 print:block">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <picture className="h-12 w-12 shrink-0">
              <source srcSet="/logo-prima-mark.webp" type="image/webp" />
              <img
                src="/logo-prima-mark.png"
                alt="Logo PRIMA"
                width={256}
                height={256}
                className="h-12 w-12 shrink-0 object-contain mix-blend-multiply"
              />
            </picture>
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
              setActionError(null);
              void Promise.all([dashboardQuery.refetch(), hygieneQuery.refetch()]);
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
              disabled={runAllMutation.isPending || isRunning}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60"
            >
              {runAllMutation.isPending || isRunning ? (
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

      <DashboardExportToolbar
        canExportSimilarity={canRunAll}
        exporting={exporting}
        canExportPdf={summary !== null}
        onExportCsv={(kind) => void handleExportReport(kind)}
        onExportPdf={() => void handleExportPdf()}
      />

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

      <section aria-label="Ringkasan KPI Monitoring" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <DashboardTelemetryPanel summary={summary} />
        <DashboardGovernancePanel
          hygieneSummary={hygieneSummary}
          ticketSummary={summary?.ticket_summary}
        />
      </section>

      <DashboardPriorityIssuesTable summary={summary} loading={loading} canRunAll={canRunAll} />
    </div>
  );
}
