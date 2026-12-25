import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardEdit,
  Clock,
  Copy,
  Download,
  ExternalLink,
  GitCompareArrows,
  Layers,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Tag,
  Ticket,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../features/auth/AuthContext';
import { downloadSimilarityReportCsv } from '../features/reports/api';
import { LIFECYCLE_LABELS } from '../features/services/types';
import {
  fetchSimilarityPairs,
  reviewSimilarityPair,
  runSimilarityAnalysis,
} from '../features/similarity/api';
import SimilarityReviewModal from '../features/similarity/SimilarityReviewModal';
import {
  SIMILARITY_CATEGORY_LABELS,
  SIMILARITY_REVIEW_LABELS,
  type SimilarityCategory,
  type SimilarityListMeta,
  type SimilarityPair,
  type SimilarityReviewPayload,
  type SimilarityReviewStatus,
  type SimilarityServiceSnapshot,
} from '../features/similarity/types';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import type { TicketDetail, TicketPrefill } from '../features/tickets/types';
import { ApiError } from '../lib/api-client';
import { formatDateTimeWIB, formatObservationTime } from '../lib/format-date';

function formatPct(score: number) {
  return `${(score * 100).toFixed(1)}%`;
}

const CATEGORY_BADGE: Record<SimilarityCategory, string> = {
  duplikat_entri: 'bg-status-down-bg text-status-down ring-status-down-border',
  indikasi_copy_paste: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  potensi_irisan_fungsi: 'bg-brand-soft text-brand-ink ring-brand-border',
};

const REVIEW_BADGE: Record<SimilarityReviewStatus, string> = {
  perlu_ditinjau: 'bg-surface-subtle text-ink-muted ring-line',
  duplikat_dikonfirmasi: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
  irisan_rekomendasi_integrasi: 'bg-brand-soft text-brand-ink ring-brand-border',
  beda_fungsi_abaikan: 'bg-status-up-bg text-status-up ring-status-up-border',
};

function ServiceColumn({
  sideLabel,
  svc,
}: {
  sideLabel: 'Layanan A' | 'Layanan B';
  svc: SimilarityServiceSnapshot;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-surface-subtle/65 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {sideLabel}
          </span>
          <h4 className="mt-0.5 font-display text-sm font-bold text-ink">
            <Link
              to={`/services/${svc.id}`}
              className="transition-colors duration-150 hover:text-brand-ink hover:underline"
            >
              {svc.name}
            </Link>
            {svc.acronym && (
              <span className="ml-1.5 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-line">
                {svc.acronym}
              </span>
            )}
          </h4>
        </div>
        <span className="shrink-0 rounded-md bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-muted ring-1 ring-inset ring-line">
          {LIFECYCLE_LABELS[svc.lifecycle_status]}
        </span>
      </div>

      <p className="mt-1 text-xs font-medium text-ink-muted">{svc.opd_name}</p>

      {svc.url ? (
        <a
          href={svc.url}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
        >
          <span className="truncate">{svc.url}</span>
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
      ) : (
        <p className="mt-1.5 text-xs italic text-ink-muted">Tanpa URL</p>
      )}

      <p className="mt-3 flex-1 border-t border-line pt-3 text-xs leading-relaxed text-ink">
        {svc.description.trim() !== '' ? (
          svc.description
        ) : (
          <span className="italic text-ink-muted">Deskripsi kosong</span>
        )}
      </p>
    </div>
  );
}

export default function SimilarityPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin_kominfo';
  const isOperator = user?.role === 'operator_opd';
  const canExportCSV = user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';

  const [pairs, setPairs] = useState<SimilarityPair[]>([]);
  const [meta, setMeta] = useState<SimilarityListMeta | null>(null);

  const [category, setCategory] = useState<SimilarityCategory | ''>('');
  const [reviewStatus, setReviewStatus] = useState<SimilarityReviewStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createdTicketNotice, setCreatedTicketNotice] = useState<{ id: number; code: string } | null>(null);

  const [reviewingPair, setReviewingPair] = useState<SimilarityPair | null>(null);
  const [ticketPrefill, setTicketPrefill] = useState<TicketPrefill | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadPairs = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchSimilarityPairs(
          {
            category,
            review_status: reviewStatus,
            search,
            page,
            per_page: 10,
          },
          signal,
        );
        setPairs(res.data);
        if (res.meta) setMeta(res.meta);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat pasangan kemiripan layanan.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [category, reviewStatus, search, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadPairs(controller.signal);
    return () => controller.abort();
  }, [loadPairs]);

  async function handleRunAnalysis() {
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runSimilarityAnalysis();
      const d = res.data;
      setNotice(
        `Analisis selesai (${d.services_analyzed} layanan): ditemukan ${d.pairs_detected} pasangan mirip ` +
          `(${d.category_counts.duplikat_entri} duplikat entri, ${d.category_counts.indikasi_copy_paste} copy-paste, ` +
          `${d.category_counts.potensi_irisan_fungsi} potensi irisan).`,
      );
      setPage(1);
      await loadPairs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan analisis kemiripan fungsi.');
    } finally {
      setRunning(false);
    }
  }

  async function handleReviewSubmit(pairId: number, payload: SimilarityReviewPayload) {
    await reviewSimilarityPair(pairId, payload);
    setNotice('Keputusan tinjauan manusia berhasil disimpan.');
    window.setTimeout(() => setNotice(null), 4000);
    await loadPairs();
  }

  async function handleExportCSV() {
    setExportingCsv(true);
    setError(null);
    try {
      await downloadSimilarityReportCsv({
        category,
        review_status: reviewStatus,
        search,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor laporan CSV kemiripan layanan.');
    } finally {
      setExportingCsv(false);
    }
  }

  function getEligibleChoicesForPair(pair: SimilarityPair) {
    const all = [
      { id: pair.service_a.id, name: pair.service_a.name, opd_name: pair.service_a.opd_name },
      { id: pair.service_b.id, name: pair.service_b.name, opd_name: pair.service_b.opd_name },
    ];
    if (isAdmin) return all;
    if (isOperator && user?.opd_name) {
      const own = user.opd_name.trim().toLowerCase();
      return all.filter((c) => c.opd_name.trim().toLowerCase() === own);
    }
    return [];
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
        `Tingkat kemiripan: ${formatPct(pair.combined_score)}`,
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
    setCreatedTicketNotice({ id: created.id, code: created.ticket_code });
    setNotice(`Tiket rasionalisasi ${created.ticket_code} berhasil dibuat.`);
  }

  function handleResetFilters() {
    setCategory('');
    setReviewStatus('');
    setSearchInput('');
    setSearch('');
    setPage(1);
  }

  const summary = meta?.summary;
  const hasActiveFilter = Boolean(category || reviewStatus || search);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header aksi */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-ink">
            Kemiripan &amp; Rasionalisasi Layanan
          </h2>
          <p className="mt-0.5 font-mono text-xs text-ink-muted">
            {formatObservationTime(summary?.last_computed_at, 'Belum pernah dijalankan')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPairs()}
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            <RefreshCw
              className={`h-4 w-4 text-ink-muted ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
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
              disabled={running}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60 sm:min-h-10"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {running ? 'Menganalisis...' : 'Jalankan Analisis Kemiripan'}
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

      {/* Ringkasan KPI Kemiripan (panel hairline terpadu, bukan 5 kartu terpisah identik) */}
      <section
        aria-label="Ringkasan kategori kemiripan"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-5"
      >
        <button
          type="button"
          aria-pressed={!category && !reviewStatus}
          onClick={handleResetFilters}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            !category && !reviewStatus
              ? 'bg-brand-soft/75'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Total Pasangan</span>
            <GitCompareArrows className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink">
            {summary?.total_pairs ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Melewati ambang batas</p>
        </button>

        <button
          type="button"
          aria-pressed={category === 'duplikat_entri'}
          onClick={() => {
            setCategory((cur) => (cur === 'duplikat_entri' ? '' : 'duplikat_entri'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            category === 'duplikat_entri'
              ? 'bg-status-down-bg'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Duplikat Entri</span>
            <Link2 className="h-4 w-4 shrink-0 text-status-down" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-down">
            {summary?.category_counts.duplikat_entri ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">URL sama atau skor &ge; 90%</p>
        </button>

        <button
          type="button"
          aria-pressed={category === 'indikasi_copy_paste'}
          onClick={() => {
            setCategory((cur) => (cur === 'indikasi_copy_paste' ? '' : 'indikasi_copy_paste'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            category === 'indikasi_copy_paste'
              ? 'bg-status-warn-bg'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Copy-Paste</span>
            <Copy className="h-4 w-4 shrink-0 text-status-warn" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-warn">
            {summary?.category_counts.indikasi_copy_paste ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Deskripsi mirip &ge; 85%</p>
        </button>

        <button
          type="button"
          aria-pressed={category === 'potensi_irisan_fungsi'}
          onClick={() => {
            setCategory((cur) => (cur === 'potensi_irisan_fungsi' ? '' : 'potensi_irisan_fungsi'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            category === 'potensi_irisan_fungsi'
              ? 'bg-brand-soft'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Irisan Fungsi</span>
            <Layers className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-brand-ink">
            {summary?.category_counts.potensi_irisan_fungsi ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Kandidat konsolidasi SPBE</p>
        </button>

        <button
          type="button"
          aria-pressed={reviewStatus === 'perlu_ditinjau'}
          onClick={() => {
            setReviewStatus((cur) => (cur === 'perlu_ditinjau' ? '' : 'perlu_ditinjau'));
            setPage(1);
          }}
          className={`col-span-2 flex flex-col justify-between p-4 text-left transition-colors duration-150 sm:col-span-2 lg:col-span-1 ${
            reviewStatus === 'perlu_ditinjau'
              ? 'bg-surface-subtle'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Perlu Ditinjau</span>
            <Clock className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink">
            {summary?.review_counts.perlu_ditinjau ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Menunggu verifikasi admin</p>
        </button>
      </section>

      {/* Bar Filter */}
      <section aria-label="Filter pasangan kemiripan" className="rounded-xl border border-line bg-surface p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari pasangan layanan"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama layanan, OPD, atau URL..."
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter Kategori Kemiripan"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as SimilarityCategory | '');
                setPage(1);
              }}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Kategori Temuan</option>
              <option value="duplikat_entri">Duplikat Entri</option>
              <option value="indikasi_copy_paste">Indikasi Copy-Paste</option>
              <option value="potensi_irisan_fungsi">Potensi Irisan Fungsi</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter Status Tinjauan"
              value={reviewStatus}
              onChange={(e) => {
                setReviewStatus(e.target.value as SimilarityReviewStatus | '');
                setPage(1);
              }}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Status Tinjauan</option>
              <option value="perlu_ditinjau">Perlu Ditinjau</option>
              <option value="duplikat_dikonfirmasi">Duplikat Dikonfirmasi</option>
              <option value="irisan_rekomendasi_integrasi">Irisan: Rekomendasi Integrasi</option>
              <option value="beda_fungsi_abaikan">Beda Fungsi (Abaikan)</option>
            </select>
          </div>

          <div className="flex items-center justify-end md:col-span-1">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle sm:min-h-10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Daftar Perbandingan Pasangan Berdampingan */}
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
            <article
              key={pair.id}
              className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs"
            >
              {/* Header skor & kategori */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-subtle/80 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${CATEGORY_BADGE[pair.category]}`}
                  >
                    {SIMILARITY_CATEGORY_LABELS[pair.category]}
                  </span>
                  {pair.same_url && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-status-down px-2 py-0.5 text-[11px] font-semibold text-white">
                      <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      URL Identik
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${REVIEW_BADGE[pair.review_status]}`}
                  >
                    {pair.review_status !== 'perlu_ditinjau' && (
                      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    {SIMILARITY_REVIEW_LABELS[pair.review_status]}
                  </span>
                </div>

                {/* Skor kemiripan */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-sidebar px-2.5 py-1 font-mono font-bold tabular-nums text-sidebar-ink-active">
                    Kemiripan {formatPct(pair.combined_score)}
                  </span>
                  {pair.description_cosine >= 0.85 && (
                    <span className="rounded-md bg-status-warn-bg px-2.5 py-1 font-mono font-semibold tabular-nums text-status-warn ring-1 ring-inset ring-status-warn-border">
                      Deskripsi {formatPct(pair.description_cosine)}
                    </span>
                  )}
                </div>
              </div>

              {/* Perbandingan Layanan A vs Layanan B */}
              <div className="p-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <ServiceColumn sideLabel="Layanan A" svc={pair.service_a} />
                  <ServiceColumn sideLabel="Layanan B" svc={pair.service_b} />
                </div>

                {/* Kata kunci beririsan */}
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted">
                    <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Kata kunci beririsan:
                  </span>
                  {pair.shared_keywords.length > 0 ? (
                    pair.shared_keywords.map((kw) => (
                      <span
                        key={kw}
                        className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-xs font-medium text-brand-ink ring-1 ring-inset ring-brand-border"
                      >
                        {kw}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs italic text-ink-muted">
                      Terdeteksi melalui kesamaan URL (tidak ada irisan kata kunci teks)
                    </span>
                  )}
                </div>
              </div>

              {/* Footer review manusia */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/50 px-5 py-3.5">
                <div className="min-w-0 flex-1 text-xs text-ink-muted">
                  {pair.review_note ? (
                    <p>
                      <span className="font-semibold text-ink">Catatan tinjauan:</span>{' '}
                      {pair.review_note}
                    </p>
                  ) : (
                    <p className="italic text-ink-muted">Belum ada catatan tinjauan.</p>
                  )}
                  {pair.reviewed_at && (
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Ditinjau oleh{' '}
                      <span className="font-semibold text-ink">{pair.reviewed_by_name ?? 'Admin'}</span>{' '}
                      pada{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateTimeWIB(pair.reviewed_at)}
                      </span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {pair.review_status !== 'beda_fungsi_abaikan' &&
                    getEligibleChoicesForPair(pair).length > 0 && (
                      <button
                        type="button"
                        onClick={() => openTicketForPair(pair)}
                        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-status-warn-border bg-status-warn-bg px-3 py-1.5 text-xs font-semibold text-status-warn transition-opacity duration-150 hover:opacity-90 sm:min-h-9"
                      >
                        <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                        Buat Tiket
                      </button>
                    )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setReviewingPair(pair)}
                      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:border-brand sm:min-h-9"
                    >
                      <ClipboardEdit className="h-3.5 w-3.5" aria-hidden="true" />
                      {pair.review_status === 'perlu_ditinjau' ? 'Tinjau Keputusan' : 'Ubah Keputusan'}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </section>

      {/* Pagination */}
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
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={meta.total_pages === 0 || page >= meta.total_pages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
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
