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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="similarity-review-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="similarity-review-title" className="text-base font-semibold text-slate-900">
              Keputusan Tinjauan Kemiripan Layanan
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {SIMILARITY_CATEGORY_LABELS[pair.category]} · Gabungan {formatPct(pair.combined_score)} (Cosine{' '}
              {formatPct(pair.cosine_score)}, Jaccard {formatPct(pair.jaccard_score)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 p-6">
          {/* Ringkasan pasangan */}
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
            <div>
              <p className="font-semibold uppercase tracking-wide text-slate-400">Layanan A</p>
              <p className="mt-1 font-semibold text-slate-900">{pair.service_a.name}</p>
              <p className="text-slate-600">{pair.service_a.opd_name}</p>
              {pair.service_a.url && <p className="mt-0.5 truncate text-sky-700">{pair.service_a.url}</p>}
            </div>
            <div>
              <p className="font-semibold uppercase tracking-wide text-slate-400">Layanan B</p>
              <p className="mt-1 font-semibold text-slate-900">{pair.service_b.name}</p>
              <p className="text-slate-600">{pair.service_b.opd_name}</p>
              {pair.service_b.url && <p className="mt-0.5 truncate text-sky-700">{pair.service_b.url}</p>}
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
              {error}
            </div>
          )}

          {/* Pilihan status tinjauan */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Status Keputusan Tinjauan
            </legend>
            <div className="grid gap-2">
              {REVIEW_OPTIONS.map((opt) => {
                const selected = status === opt;
                return (
                  <label
                    key={opt}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                      selected
                        ? 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-200'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="review_status"
                      value={opt}
                      checked={selected}
                      onChange={() => setStatus(opt)}
                      className="mt-0.5 h-4 w-4 text-sky-600 focus:ring-sky-500"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{SIMILARITY_REVIEW_LABELS[opt]}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{SIMILARITY_REVIEW_DESCRIPTIONS[opt]}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Catatan review */}
          <div>
            <label htmlFor="review-note" className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Catatan Tinjauan (Opsional)
            </label>
            <textarea
              id="review-note"
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Deskripsi Sitangguh keliru menyalin teks iBekasiKab, koordinasikan perbaikan metadata ke PIC BPBD..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
            <p className="mt-1 text-right text-[11px] text-slate-400">{note.length} / 1000 karakter</p>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Simpan Keputusan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
