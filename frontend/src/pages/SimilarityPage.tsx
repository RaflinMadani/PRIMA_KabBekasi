import { useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  GitCompareArrows,
  Loader2,
  Play,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { downloadSimilarityReportCsv } from '../features/reports/api';
import SimilarityKpiAndFilterBar from '../features/similarity/components/SimilarityKpiAndFilterBar';
import SimilarityPairCard, {
  formatSimilarityPct,
} from '../features/similarity/components/SimilarityPairCard';
import {
  useReviewSimilarityPairMutation,
  useRunSimilarityAnalysisMutation,
  useSimilarityPairsQuery,
  useSimilarityRunStatusQuery,
} from '../features/similarity/queries';
import SimilarityReviewModal from '../features/similarity/SimilarityReviewModal';
import {
  SIMILARITY_CATEGORY_LABELS,
  type SimilarityCategory,
  type SimilarityPair,
  type SimilarityReviewPayload,
  type SimilarityReviewStatus,
} from '../features/similarity/types';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import { canCreateTicket } from '../features/tickets/permissions';
import type { TicketDetail, TicketPrefill } from '../features/tickets/types';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ApiError } from '../lib/api-client';
import { formatObservationTime } from '../lib/format-date';
import { queryKeys } from '../lib/query-keys';

export default function SimilarityPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin_kominfo';
  const canExportCSV = user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';

  const [category, setCategory] = useState<SimilarityCategory | ''>('');
  const [reviewStatus, setReviewStatus] = useState<SimilarityReviewStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [page, setPage] = useState(1);

  const [exportingCsv, setExportingCsv] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pollingActive, setPollingActive] = useState(false);
  const [reviewingPair, setReviewingPair] = useState<SimilarityPair | null>(null);
  const [ticketPrefill, setTicketPrefill] = useState<TicketPrefill | null>(null);
  const wasRunningRef = useRef(false);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const pairsQuery = useSimilarityPairsQuery({
    category,
    review_status: reviewStatus,
    search: debouncedSearch,
    page,
    per_page: 10,
  });
  const runStatusQuery = useSimilarityRunStatusQuery(canExportCSV && pollingActive);
  const runMutation = useRunSimilarityAnalysisMutation();
  const reviewMutation = useReviewSimilarityPairMutation();

  const pairs = pairsQuery.data?.data ?? [];
  const meta = pairsQuery.data?.meta ?? null;
  const summary = meta?.summary;
  const runStatus = runStatusQuery.data ?? null;
  const isRunning = runStatus?.running ?? false;

  useEffect(() => {
    const polled = runStatusQuery.data;
    if (!polled) return;
    if (polled.running) {
      wasRunningRef.current = true;
      return;
    }
    if (wasRunningRef.current) {
      wasRunningRef.current = false;
      setPollingActive(false);
      if (polled.last_error) {
        setActionError(polled.last_error);
        showToast('Analisis kemiripan gagal dijalankan.', 'error');
      } else if (polled.last_result) {
        showToast(
          `Analisis kemiripan selesai: ${polled.last_result.pairs_detected} pasangan terdeteksi (${polled.last_result.services_analyzed} layanan).`,
          'success',
        );
      } else {
        showToast('Analisis kemiripan selesai dijalankan.', 'success');
      }
      setPage(1);
      void queryClient.invalidateQueries({ queryKey: queryKeys.similarity.all });
    }
  }, [queryClient, runStatusQuery.data, showToast]);

  async function handleRunAnalysis() {
    setActionError(null);
    try {
      const res = await runMutation.mutateAsync();
      wasRunningRef.current = res.data.running;
      setPollingActive(res.data.running);
      if (res.data.running) {
        showToast(res.message || 'Analisis kemiripan fungsi layanan dimulai.', 'info');
      } else {
        setPage(1);
        const d = res.data.last_result;
        showToast(
          d
            ? `Analisis kemiripan selesai: ${d.pairs_detected} pasangan terdeteksi (${d.services_analyzed} layanan).`
            : 'Analisis kemiripan selesai dijalankan.',
          'success',
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        wasRunningRef.current = true;
        setPollingActive(true);
      }
      setActionError(
        err instanceof ApiError ? err.message : 'Gagal menjalankan analisis kemiripan fungsi.',
      );
    }
  }

  async function handleReviewSubmit(pairId: number, payload: SimilarityReviewPayload) {
    await reviewMutation.mutateAsync({ pairId, payload });
    showToast('Keputusan tinjauan kemiripan berhasil disimpan.', 'success');
  }

  async function handleExportCSV() {
    setExportingCsv(true);
    setActionError(null);
    try {
      await downloadSimilarityReportCsv({
        category,
        review_status: reviewStatus,
        search: debouncedSearch,
      });
      showToast('Ekspor CSV kemiripan layanan selesai.', 'success');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Gagal mengekspor laporan CSV kemiripan layanan.',
      );
    } finally {
      setExportingCsv(false);
    }
  }

  function getEligibleChoicesForPair(pair: SimilarityPair) {
    const all = [
      { id: pair.service_a.id, name: pair.service_a.name, opd_name: pair.service_a.opd_name },
      { id: pair.service_b.id, name: pair.service_b.name, opd_name: pair.service_b.opd_name },
    ];
    return all.filter((c) =>
      canCreateTicket(user, { opdName: c.opd_name, category: 'rationalization' }),
    );
  }

  function openTicketForPair(pair: SimilarityPair) {
    const choices = getEligibleChoicesForPair(pair);
    const primary = choices[0];
    if (!primary) return;

    setTicketPrefill({
      service_id: primary.id,
      service_label: primary.name,
      service_opd: primary.opd_name,
      service_choices: choices,
      similarity_pair_id: pair.id,
      source: 'similarity',
      category: 'rationalization',
      priority: pair.category === 'duplikat_entri' ? 'high' : 'medium',
      title: `[Rasionalisasi] ${SIMILARITY_CATEGORY_LABELS[pair.category]}: ${pair.service_a.name} & ${pair.service_b.name}`,
      description: [
        `Kategori temuan: ${SIMILARITY_CATEGORY_LABELS[pair.category]}`,
        `Tingkat kemiripan: ${formatSimilarityPct(pair.combined_score)}`,
        `Layanan A: ${pair.service_a.name} (${pair.service_a.opd_name})${pair.service_a.url ? ` (${pair.service_a.url})` : ''}`,
        `Layanan B: ${pair.service_b.name} (${pair.service_b.opd_name})${pair.service_b.url ? ` (${pair.service_b.url})` : ''}`,
        pair.shared_keywords.length > 0
          ? `Kata kunci beririsan: ${pair.shared_keywords.join(', ')}`
          : 'URL terdeteksi identik.',
        pair.review_note
          ? `Catatan tinjauan: ${pair.review_note}`
          : 'Mohon lakukan verifikasi tumpang tindih atau rencana konsolidasi.',
      ].join('\n'),
    });
  }

  function handleTicketCreated(created: TicketDetail) {
    showToast({
      message: `Tiket rasionalisasi ${created.ticket_code} berhasil dibuat.`,
      variant: 'success',
      action: { label: `Buka ${created.ticket_code}`, to: `/tickets/${created.id}` },
    });
  }

  function handleResetFilters() {
    setCategory('');
    setReviewStatus('');
    setSearchInput('');
    setPage(1);
  }

  const loading = pairsQuery.isPending;
  const queryError =
    pairsQuery.error instanceof ApiError
      ? pairsQuery.error.message
      : pairsQuery.isError
        ? 'Gagal memuat pasangan kemiripan layanan.'
        : null;
  const error = actionError ?? queryError;
  const hasActiveFilter = Boolean(category || reviewStatus || debouncedSearch);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">
            Kemiripan &amp; Rasionalisasi Layanan
          </h1>
          <p className="mt-0.5 font-mono text-xs text-ink-muted">
            {formatObservationTime(summary?.last_computed_at, 'Belum pernah dijalankan')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              void pairsQuery.refetch();
            }}
            disabled={pairsQuery.isFetching}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            <RefreshCw
              className={`h-4 w-4 text-ink-muted ${pairsQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            Muat Ulang
          </button>

          {canExportCSV && (
            <button
              type="button"
              onClick={() => void handleExportCSV()}
              disabled={exportingCsv}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
            >
              {exportingCsv ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              )}
              Ekspor CSV
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleRunAnalysis()}
              disabled={runMutation.isPending || isRunning}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60 sm:min-h-10"
            >
              {runMutation.isPending || isRunning ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {runMutation.isPending || isRunning ? 'Menganalisis...' : 'Jalankan Analisis Kemiripan'}
            </button>
          )}
        </div>
      </div>

      {isRunning && (
        <section
          className="rounded-xl border border-brand-border bg-brand-soft px-4 py-3 text-sm text-brand-ink"
          role="status"
          aria-live="polite"
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <Loader2
              className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
              aria-hidden="true"
            />
            Analisis kemiripan fungsi layanan sedang berjalan di latar belakang...
          </span>
        </section>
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

      <SimilarityKpiAndFilterBar
        summary={summary}
        category={category}
        reviewStatus={reviewStatus}
        searchInput={searchInput}
        hasActiveFilter={hasActiveFilter}
        onSelectCategory={(next) => {
          setCategory(next);
          setPage(1);
        }}
        onSelectReviewStatus={(next) => {
          setReviewStatus(next);
          setPage(1);
        }}
        onSearchChange={setSearchInput}
        onResetFilters={handleResetFilters}
      />

      <section className="space-y-4">
        {loading ? (
          <div
            role="status"
            className="rounded-xl border border-line bg-surface px-6 py-16 text-center text-sm text-ink-muted"
          >
            <span className="inline-flex items-center gap-2">
              <Loader2
                className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                aria-hidden="true"
              />
              Memuat hasil analisis kemiripan fungsi...
            </span>
          </div>
        ) : pairs.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface px-6 py-16 text-center">
            <GitCompareArrows className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
            <p className="mt-3 font-display text-sm font-bold text-ink">
              {hasActiveFilter
                ? 'Tidak ada pasangan layanan yang cocok dengan filter saat ini.'
                : 'Belum ada hasil analisis kemiripan fungsi.'}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {hasActiveFilter
                ? 'Ubah atau reset filter kategori dan status tinjauan untuk menampilkan pasangan lain.'
                : isAdmin
                  ? 'Klik tombol "Jalankan Analisis Kemiripan" di kanan atas untuk menghitung kemiripan seluruh layanan aktif.'
                  : 'Hubungi Admin Diskominfosantik untuk menjalankan analisis kemiripan fungsi katalog.'}
            </p>
          </div>
        ) : (
          pairs.map((pair) => (
            <SimilarityPairCard
              key={pair.id}
              pair={pair}
              isAdmin={isAdmin}
              canCreateTicket={getEligibleChoicesForPair(pair).length > 0}
              onCreateTicket={openTicketForPair}
              onReview={setReviewingPair}
            />
          ))
        )}
      </section>

      {meta && meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-xs text-ink-muted">
          <p className="tabular-nums">
            Halaman <span className="font-mono font-semibold text-ink">{meta.page}</span> dari{' '}
            <span className="font-mono font-semibold text-ink">{Math.max(meta.total_pages, 1)}</span> (
            <span className="font-mono">{meta.total}</span> pasangan)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || pairsQuery.isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={meta.total_pages === 0 || page >= meta.total_pages || pairsQuery.isFetching}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <SimilarityReviewModal
        pair={reviewingPair}
        onClose={() => setReviewingPair(null)}
        onSubmit={handleReviewSubmit}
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
