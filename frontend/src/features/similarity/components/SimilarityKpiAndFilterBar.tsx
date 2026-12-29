import { Clock, Copy, GitCompareArrows, Layers, Link2, Search, X } from 'lucide-react';
import {
  SIMILARITY_REVIEW_LABELS,
  type SimilarityCategory,
  type SimilarityListMeta,
  type SimilarityReviewStatus,
} from '../types';

interface SimilarityKpiAndFilterBarProps {
  summary: SimilarityListMeta['summary'] | undefined;
  category: SimilarityCategory | '';
  reviewStatus: SimilarityReviewStatus | '';
  searchInput: string;
  hasActiveFilter: boolean;
  onSelectCategory: (next: SimilarityCategory | '') => void;
  onSelectReviewStatus: (next: SimilarityReviewStatus | '') => void;
  onSearchChange: (value: string) => void;
  onResetFilters: () => void;
}

export default function SimilarityKpiAndFilterBar({
  summary,
  category,
  reviewStatus,
  searchInput,
  hasActiveFilter,
  onSelectCategory,
  onSelectReviewStatus,
  onSearchChange,
  onResetFilters,
}: SimilarityKpiAndFilterBarProps) {
  return (
    <>
      <section
        aria-label="Ringkasan kategori kemiripan"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-5"
      >
        <button
          type="button"
          aria-pressed={!category && !reviewStatus}
          onClick={onResetFilters}
          className={`flex flex-col p-4 text-left transition-colors duration-150 ${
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
        </button>

        <button
          type="button"
          aria-pressed={category === 'duplikat_entri'}
          onClick={() => onSelectCategory(category === 'duplikat_entri' ? '' : 'duplikat_entri')}
          className={`flex flex-col p-4 text-left transition-colors duration-150 ${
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
          <p className="mt-1.5 text-xs leading-snug text-ink-muted">Kesamaan URL</p>
        </button>

        <button
          type="button"
          aria-pressed={category === 'indikasi_copy_paste'}
          onClick={() =>
            onSelectCategory(category === 'indikasi_copy_paste' ? '' : 'indikasi_copy_paste')
          }
          className={`flex flex-col p-4 text-left transition-colors duration-150 ${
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
          <p className="mt-1.5 text-xs leading-snug text-ink-muted">
            Kesamaan Deskripsi Website di Katalog Pemdigi
          </p>
        </button>

        <button
          type="button"
          aria-pressed={category === 'potensi_irisan_fungsi'}
          onClick={() =>
            onSelectCategory(category === 'potensi_irisan_fungsi' ? '' : 'potensi_irisan_fungsi')
          }
          className={`flex flex-col p-4 text-left transition-colors duration-150 ${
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
          <p className="mt-1.5 text-xs leading-snug text-ink-muted">Kandidat konsolidasi SPBE</p>
        </button>

        <button
          type="button"
          aria-pressed={reviewStatus === 'perlu_ditinjau'}
          onClick={() =>
            onSelectReviewStatus(reviewStatus === 'perlu_ditinjau' ? '' : 'perlu_ditinjau')
          }
          className={`col-span-2 flex flex-col p-4 text-left transition-colors duration-150 sm:col-span-2 lg:col-span-1 ${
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
          <p className="mt-1.5 text-xs leading-snug text-ink-muted">Menunggu verifikasi admin</p>
        </button>
      </section>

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
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari nama layanan, OPD, atau URL..."
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter Kategori Kemiripan"
              value={category}
              onChange={(e) => onSelectCategory(e.target.value as SimilarityCategory | '')}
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
              onChange={(e) => onSelectReviewStatus(e.target.value as SimilarityReviewStatus | '')}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Status Tinjauan</option>
              <option value="perlu_ditinjau">{SIMILARITY_REVIEW_LABELS.perlu_ditinjau}</option>
              <option value="duplikat_dikonfirmasi">
                {SIMILARITY_REVIEW_LABELS.duplikat_dikonfirmasi}
              </option>
              <option value="irisan_rekomendasi_integrasi">
                {SIMILARITY_REVIEW_LABELS.irisan_rekomendasi_integrasi}
              </option>
              <option value="beda_fungsi_abaikan">{SIMILARITY_REVIEW_LABELS.beda_fungsi_abaikan}</option>
            </select>
          </div>

          <div className="flex items-center justify-end md:col-span-1">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle sm:min-h-10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
