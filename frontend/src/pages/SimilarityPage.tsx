import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardEdit,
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
  Sparkles,
  Tag,
  Ticket,
  X,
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

function formatTime(iso: string | null | undefined) {
  if (!iso) return 'Belum pernah dijalankan';
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatPct(score: number) {
  return `${(score * 100).toFixed(1)}%`;
}

const CATEGORY_BADGE: Record<SimilarityCategory, string> = {
  duplikat_entri: 'bg-red-100 text-red-800 ring-red-200',
  indikasi_copy_paste: 'bg-amber-100 text-amber-800 ring-amber-200',
  potensi_irisan_fungsi: 'bg-violet-100 text-violet-800 ring-violet-200',
};

const REVIEW_BADGE: Record<SimilarityReviewStatus, string> = {
  perlu_ditinjau: 'bg-slate-100 text-slate-700 ring-slate-200',
  duplikat_dikonfirmasi: 'bg-rose-50 text-rose-700 ring-rose-200',
  irisan_rekomendasi_integrasi: 'bg-sky-50 text-sky-700 ring-sky-200',
  beda_fungsi_abaikan: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
};

function ServiceColumn({
  sideLabel,
  svc,
}: {
  sideLabel: 'Layanan A' | 'Layanan B';
  svc: SimilarityServiceSnapshot;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{sideLabel}</span>
          <h4 className="mt-0.5 text-sm font-semibold text-slate-900">
            <Link to={`/services/${svc.id}`} className="hover:text-sky-700 hover:underline">
              {svc.name}
            </Link>
            {svc.acronym && (
              <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 text-[11px] font-normal text-slate-600 ring-1 ring-slate-200">
                {svc.acronym}
              </span>
            )}
          </h4>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
          {LIFECYCLE_LABELS[svc.lifecycle_status]}
        </span>
      </div>

      <p className="mt-1 text-xs font-medium text-slate-600">{svc.opd_name}</p>

      {svc.url ? (
        <a
          href={svc.url}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate text-xs text-sky-600 hover:underline"
        >
          <span className="truncate">{svc.url}</span>
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
      ) : (
        <p className="mt-1.5 text-xs italic text-slate-400">Tanpa URL</p>
      )}

      <p className="mt-3 flex-1 rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-700 ring-1 ring-slate-200/80">
        {svc.description.trim() !== '' ? (
          svc.description
        ) : (
          <span className="italic text-slate-400">Deskripsi kosong</span>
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
        `Analisis selesai (${d.services_analyzed} layanan dianalisis): ditemukan ${d.pairs_detected} pasangan mirip ` +
          `(${d.category_counts.duplikat_entri} duplikat entri, ${d.category_counts.indikasi_copy_paste} copy-paste, ` +
          `${d.category_counts.potensi_irisan_fungsi} potensi irisan). Keputusan review sebelumnya tetap dipertahankan.`,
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
      title: `[Rasionalisasi] ${SIMILARITY_CATEGORY_LABELS[pair.category]}: ${pair.service_a.name} ↔ ${pair.service_b.name}`,
      description: [
        `Kategori temuan: ${SIMILARITY_CATEGORY_LABELS[pair.category]}`,
        `Skor Gabungan: ${formatPct(pair.combined_score)} (Cosine ${formatPct(pair.cosine_score)}, Jaccard ${formatPct(pair.jaccard_score)})`,
        `Layanan A: ${pair.service_a.name} (${pair.service_a.opd_name})${pair.service_a.url ? ` — ${pair.service_a.url}` : ''}`,
        `Layanan B: ${pair.service_b.name} (${pair.service_b.opd_name})${pair.service_b.url ? ` — ${pair.service_b.url}` : ''}`,
        pair.shared_keywords.length > 0 ? `Kata kunci beririsan: ${pair.shared_keywords.join(', ')}` : 'URL terdeteksi identik.',
        pair.review_note ? `Catatan review: ${pair.review_note}` : 'Mohon lakukan verifikasi tumpang tindih / rencana konsolidasi SPBE.',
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Penyaring Kemiripan Fungsi Layanan (TF-IDF + Cosine &amp; Jaccard)
          </h2>
          <p className="text-xs text-slate-500">
            Analisis teks murni Go dengan penyaringan stopword pemerintahan &amp; Pemkab Bekasi · Analisis terakhir:{' '}
            <span className="font-medium text-slate-700">{formatTime(summary?.last_computed_at)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPairs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Muat Ulang
          </button>

          {canExportCSV && (
            <button
              type="button"
              onClick={() => void handleExportCSV()}
              disabled={exportingCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {exportingCsv ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              Ekspor CSV
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleRunAnalysis()}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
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
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"
        >
          <span>{notice}</span>
          {createdTicketNotice && (
            <Link
              to={`/tickets/${createdTicketNotice.id}`}
              className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Buka {createdTicketNotice.code}
            </Link>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {/* Ringkasan KPI Kemiripan */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          onClick={handleResetFilters}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            !category && !reviewStatus ? 'border-sky-400 ring-1 ring-sky-200' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Pasangan</p>
            <GitCompareArrows className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{summary?.total_pairs ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">Melewati ambang batas</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategory((cur) => (cur === 'duplikat_entri' ? '' : 'duplikat_entri'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            category === 'duplikat_entri'
              ? 'border-red-400 bg-red-50/30 ring-1 ring-red-200'
              : 'border-red-200 hover:border-red-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Duplikat Entri</p>
            <Link2 className="h-4 w-4 text-red-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-red-700">
            {summary?.category_counts.duplikat_entri ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">URL sama atau skor &ge; 90%</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategory((cur) => (cur === 'indikasi_copy_paste' ? '' : 'indikasi_copy_paste'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            category === 'indikasi_copy_paste'
              ? 'border-amber-400 bg-amber-50/30 ring-1 ring-amber-200'
              : 'border-amber-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Copy-Paste</p>
            <Copy className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-amber-700">
            {summary?.category_counts.indikasi_copy_paste ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Deskripsi mirip &ge; 85%</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategory((cur) => (cur === 'potensi_irisan_fungsi' ? '' : 'potensi_irisan_fungsi'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            category === 'potensi_irisan_fungsi'
              ? 'border-violet-400 bg-violet-50/30 ring-1 ring-violet-200'
              : 'border-violet-200 hover:border-violet-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Irisan Fungsi</p>
            <Layers className="h-4 w-4 text-violet-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-violet-700">
            {summary?.category_counts.potensi_irisan_fungsi ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Kandidat konsolidasi SPBE</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setReviewStatus((cur) => (cur === 'perlu_ditinjau' ? '' : 'perlu_ditinjau'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            reviewStatus === 'perlu_ditinjau'
              ? 'border-sky-400 bg-sky-50/30 ring-1 ring-sky-200'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Perlu Ditinjau</p>
            <Sparkles className="h-4 w-4 text-slate-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {summary?.review_counts.perlu_ditinjau ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Menunggu verifikasi admin</p>
        </button>
      </section>

      {/* Bar Filter */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama layanan, OPD, atau URL..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Semua Status Tinjauan</option>
              <option value="perlu_ditinjau">Perlu Ditinjau</option>
              <option value="duplikat_dikonfirmasi">Duplikat Dikonfirmasi</option>
              <option value="irisan_rekomendasi_integrasi">Irisan — Rekomendasi Integrasi</option>
              <option value="beda_fungsi_abaikan">Beda Fungsi (Abaikan)</option>
            </select>
          </div>

          <div className="flex items-center justify-end md:col-span-1">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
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
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center text-sm text-slate-500 shadow-sm">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
              Memuat hasil analisis kemiripan fungsi...
            </span>
          </div>
        ) : pairs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
            <GitCompareArrows className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-800">
              {hasActiveFilter
                ? 'Tidak ada pasangan layanan yang cocok dengan filter saat ini.'
                : 'Belum ada hasil analisis kemiripan fungsi.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasActiveFilter
                ? 'Coba ubah atau reset filter kategori dan status tinjauan.'
                : isAdmin
                  ? 'Klik tombol "Jalankan Analisis Kemiripan" di kanan atas untuk menghitung kemiripan seluruh layanan aktif.'
                  : 'Hubungi Admin Diskominfosantik untuk menjalankan analisis kemiripan fungsi katalog.'}
            </p>
          </div>
        ) : (
          pairs.map((pair) => (
            <article
              key={pair.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              {/* Header skor & kategori */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${CATEGORY_BADGE[pair.category]}`}
                  >
                    {SIMILARITY_CATEGORY_LABELS[pair.category]}
                  </span>
                  {pair.same_url && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                      <Link2 className="h-3 w-3" aria-hidden="true" />
                      URL Identik
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${REVIEW_BADGE[pair.review_status]}`}
                  >
                    {pair.review_status !== 'perlu_ditinjau' && (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    )}
                    {SIMILARITY_REVIEW_LABELS[pair.review_status]}
                  </span>
                </div>

                {/* Skor Cosine, Jaccard, Gabungan */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono font-bold text-white">
                    Gabungan {formatPct(pair.combined_score)}
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-mono font-semibold text-slate-700 ring-1 ring-slate-200">
                    Cosine {formatPct(pair.cosine_score)}
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-1 font-mono font-semibold text-slate-700 ring-1 ring-slate-200">
                    Jaccard {formatPct(pair.jaccard_score)}
                  </span>
                  {pair.description_cosine >= 0.85 && (
                    <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-mono font-semibold text-amber-800 ring-1 ring-amber-200">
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
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    Kata kunci beririsan:
                  </span>
                  {pair.shared_keywords.length > 0 ? (
                    pair.shared_keywords.map((kw) => (
                      <span
                        key={kw}
                        className="rounded-md bg-sky-50 px-2 py-0.5 font-mono text-xs font-medium text-sky-800 ring-1 ring-sky-200/80"
                      >
                        {kw}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs italic text-slate-400">
                      Terdeteksi melalui kesamaan URL (tidak ada irisan kata kunci teks)
                    </span>
                  )}
                </div>
              </div>

              {/* Footer review manusia */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-3">
                <div className="min-w-0 flex-1 text-xs text-slate-600">
                  {pair.review_note ? (
                    <p>
                      <span className="font-semibold text-slate-800">Catatan tinjauan:</span> {pair.review_note}
                    </p>
                  ) : (
                    <p className="italic text-slate-400">Belum ada catatan tinjauan.</p>
                  )}
                  {pair.reviewed_at && (
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Ditinjau oleh <span className="font-medium text-slate-600">{pair.reviewed_by_name ?? 'Admin'}</span>{' '}
                      pada {formatTime(pair.reviewed_at)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {pair.review_status !== 'beda_fungsi_abaikan' && getEligibleChoicesForPair(pair).length > 0 && (
                    <button
                      type="button"
                      onClick={() => openTicketForPair(pair)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 shadow-sm hover:bg-violet-100"
                    >
                      <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                      Buat Tiket
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setReviewingPair(pair)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 shadow-sm hover:bg-sky-50"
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-sm">
          <p>
            Halaman <span className="font-semibold text-slate-800">{meta.page}</span> dari{' '}
            <span className="font-semibold text-slate-800">{Math.max(meta.total_pages, 1)}</span> ({meta.total}{' '}
            pasangan)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={meta.total_pages === 0 || page >= meta.total_pages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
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
