import { Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/api-client';
import {
  SIMILARITY_CATEGORY_LABELS,
  SIMILARITY_REVIEW_DESCRIPTIONS,
  SIMILARITY_REVIEW_LABELS,
  type SimilarityPair,
  type SimilarityReviewPayload,
  type SimilarityReviewStatus,
} from './types';

interface SimilarityReviewModalProps {
  pair: SimilarityPair | null;
  onClose: () => void;
  onSubmit: (pairId: number, payload: SimilarityReviewPayload) => Promise<void>;
}

const REVIEW_OPTIONS: SimilarityReviewStatus[] = [
  'perlu_ditinjau',
  'duplikat_dikonfirmasi',
  'irisan_rekomendasi_integrasi',
  'beda_fungsi_abaikan',
];

function formatPct(score: number) {
  return `${Math.round(score * 100)}%`;
}

export default function SimilarityReviewModal({ pair, onClose, onSubmit }: SimilarityReviewModalProps) {
  const [status, setStatus] = useState<SimilarityReviewStatus>('perlu_ditinjau');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pair) return;
    setStatus(pair.review_status);
    setNote(pair.review_note ?? '');
    setError(null);
  }, [pair]);

  useEffect(() => {
    if (!pair) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pair, submitting, onClose]);

  if (!pair) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pair) return;
    setSubmitting(true);
    setError(null);
    try {
      const trimmed = note.trim();
      await onSubmit(pair.id, {
        review_status: status,
        review_note: trimmed === '' ? null : trimmed,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan keputusan tinjauan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="similarity-review-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h2 id="similarity-review-title" className="font-display text-base font-bold text-ink">
              Keputusan Tinjauan Kemiripan Layanan
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {SIMILARITY_CATEGORY_LABELS[pair.category]} · Kemiripan{' '}
              <span className="font-mono font-semibold tabular-nums text-ink">
                {formatPct(pair.combined_score)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink disabled:opacity-50 sm:min-h-9 sm:min-w-9"
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 p-6">
          {/* Ringkasan pasangan */}
          <div className="grid gap-3 rounded-xl border border-line bg-surface-subtle p-4 text-xs sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Layanan A
              </p>
              <p className="mt-0.5 font-semibold text-ink">{pair.service_a.name}</p>
              <p className="text-ink-muted">{pair.service_a.opd_name}</p>
              {pair.service_a.url && (
                <p className="block truncate font-mono text-xs text-brand-ink">
                  {pair.service_a.url}
                </p>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Layanan B
              </p>
              <p className="mt-0.5 font-semibold text-ink">{pair.service_b.name}</p>
              <p className="text-ink-muted">{pair.service_b.opd_name}</p>
              {pair.service_b.url && (
                <p className="block truncate font-mono text-xs text-brand-ink">
                  {pair.service_b.url}
                </p>
              )}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-status-down-bg px-3.5 py-2.5 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
            >
              {error}
            </div>
          )}

          {/* Pilihan status tinjauan */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Status Keputusan Tinjauan
            </legend>
            <div className="grid gap-2">
              {REVIEW_OPTIONS.map((opt) => {
                const selected = status === opt;
                return (
                  <label
                    key={opt}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors duration-150 ${
                      selected
                        ? 'border-brand bg-brand-soft ring-1 ring-inset ring-brand-border'
                        : 'border-line bg-surface-elevated hover:bg-surface-subtle'
                    }`}
                  >
                    <input
                      type="radio"
                      name="review_status"
                      value={opt}
                      checked={selected}
                      onChange={() => setStatus(opt)}
                      className="mt-0.5 h-4 w-4 accent-brand"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{SIMILARITY_REVIEW_LABELS[opt]}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                        {SIMILARITY_REVIEW_DESCRIPTIONS[opt]}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Catatan review */}
          <div>
            <label
              htmlFor="review-note"
              className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              Catatan Tinjauan (Opsional)
            </label>
            <textarea
              id="review-note"
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Deskripsi menyalin layanan lain, koordinasikan perbaikan metadata ke PIC OPD..."
              className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-ink-muted">
              {note.length} / 1000 karakter
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-11 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60 sm:min-h-10"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
              Simpan Keputusan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
