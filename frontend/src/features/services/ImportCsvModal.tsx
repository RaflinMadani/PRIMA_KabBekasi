import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError } from '../../lib/api-client';
import { importServicesCSV } from './api';
import type { CSVImportResult } from './types';

interface ImportCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (importedCount: number) => void;
}

export default function ImportCsvModal({ open, onClose, onImported }: ImportCsvModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CSVImportResult | null>(null);

  const handleClose = useCallback(() => {
    setFile(null);
    setError(null);
    setResult(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        handleClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, handleClose]);

  if (!open) return null;

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] ?? null;
    setFile(selected);
    setError(null);
    setResult(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) {
      setError('Pilih file .csv terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const res = await importServicesCSV(file);
      setResult(res.data);
      if (res.data.imported_count > 0) {
        onImported(res.data.imported_count);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengimpor file CSV.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-modal-title"
      onClick={() => {
        if (!submitting) handleClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-line bg-surface shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
            <h2 id="csv-modal-title" className="font-display text-base font-bold text-ink">
              Import CSV Katalog Pemdigi
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink disabled:opacity-50 sm:min-h-9 sm:min-w-9"
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div className="rounded-lg border border-line bg-surface-subtle p-3.5 text-xs leading-relaxed text-ink-muted">
            <p className="font-semibold text-ink">Struktur kolom yang didukung:</p>
            <p className="mt-1 text-ink">
              Kolom wajib: Nama layanan dan Perangkat Daerah (OPD). Kolom opsional: akronim, URL,
              deskripsi fungsi, kategori, kepemilikan, lingkup akses, status siklus hidup, nama dan
              kontak PIC, tahun rilis, sumber katalog, serta status pemantauan otomatis.
            </p>
            <p className="mt-1.5 text-ink-muted">
              Nama atau URL duplikat tetap diperbolehkan masuk agar dapat ditinjau di Audit
              Kebersihan Data. Maksimal ukuran file 5 MB.
            </p>
          </div>

          <div>
            <label htmlFor="csv-file" className="mb-1.5 block text-xs font-semibold text-ink">
              Pilih File CSV
            </label>
            <input
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="block w-full rounded-lg border border-line-strong bg-surface-elevated text-sm text-ink file:mr-3 file:border-0 file:bg-brand-soft file:px-4 file:py-2.5 file:text-xs file:font-semibold file:text-brand-ink hover:file:bg-brand-border/60"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-status-down-bg px-3.5 py-2.5 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
            >
              {error}
            </div>
          )}

          {result && (
            <div
              role="status"
              className={`rounded-xl p-4 text-sm ring-1 ring-inset ${
                result.failed_count === 0
                  ? 'bg-status-up-bg text-status-up ring-status-up-border'
                  : 'bg-status-warn-bg text-status-warn ring-status-warn-border'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {result.failed_count === 0 ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                Ringkasan Impor CSV
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line text-center text-xs">
                <div className="bg-surface p-2.5">
                  <dt className="text-ink-muted">Total baris</dt>
                  <dd className="mt-0.5 font-display text-base font-bold tabular-nums text-ink">
                    {result.total_rows}
                  </dd>
                </div>
                <div className="bg-surface p-2.5">
                  <dt className="text-status-up">Berhasil</dt>
                  <dd className="mt-0.5 font-display text-base font-bold tabular-nums text-status-up">
                    {result.imported_count}
                  </dd>
                </div>
                <div className="bg-surface p-2.5">
                  <dt className="text-status-down">Gagal</dt>
                  <dd className="mt-0.5 font-display text-base font-bold tabular-nums text-status-down">
                    {result.failed_count}
                  </dd>
                </div>
              </dl>

              {result.errors.length > 0 && (
                <div className="mt-3 max-h-36 overflow-y-auto rounded-lg border border-status-down-border bg-surface p-2.5 text-xs text-status-down">
                  <ul className="space-y-1">
                    {result.errors.map((e, i) => (
                      <li key={`${e.row}-${i}`}>
                        <span className="font-mono font-semibold">Baris {e.row}:</span> {e.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="min-h-11 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
            >
              {result ? 'Tutup' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={submitting || !file}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-50 sm:min-h-10"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Upload className="h-4 w-4" aria-hidden="true" />
              )}
              Unggah &amp; Impor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
