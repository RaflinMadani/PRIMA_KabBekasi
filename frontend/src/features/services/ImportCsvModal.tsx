import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError } from '../../lib/api-client';
import { importServicesCSV } from './api';
import type { CSVImportResult } from './types';

interface ImportCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

export default function ImportCsvModal({ open, onClose, onImported }: ImportCsvModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CSVImportResult | null>(null);

  if (!open) return null;

  function handleClose() {
    setFile(null);
    setError(null);
    setResult(null);
    onClose();
  }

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
        onImported();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengimpor file CSV.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-sky-600" aria-hidden="true" />
            <h2 id="csv-modal-title" className="text-base font-semibold text-slate-900">
              Import CSV Katalog Pemdigi
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200">
            <p className="font-semibold text-slate-700">Kolom yang didukung:</p>
            <p className="mt-1 font-mono text-[11px] text-slate-600">
              name*, opd_name*, acronym, url, description, category, ownership, access_scope, lifecycle_status,
              pic_name, pic_contact, release_year, catalog_source, monitoring_enabled
            </p>
            <p className="mt-1.5 text-slate-500">
              Nama atau URL duplikat tetap diperbolehkan masuk agar dapat diaudit pada Pilar 2 (Data Hygiene Audit).
              Maksimal ukuran file 5 MB.
            </p>
          </div>

          <div>
            <label htmlFor="csv-file" className="mb-1.5 block text-xs font-medium text-slate-700">
              Pilih File CSV
            </label>
            <input
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white text-sm text-slate-600 file:mr-3 file:border-0 file:bg-sky-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-sky-700 hover:file:bg-sky-100"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
              {error}
            </div>
          )}

          {result && (
            <div
              className={`rounded-lg p-3.5 text-sm ring-1 ${
                result.failed_count === 0
                  ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                  : 'bg-amber-50 text-amber-900 ring-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {result.failed_count === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                )}
                Ringkasan Impor CSV
              </div>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded bg-white/70 p-2">
                  <dt className="text-slate-500">Total baris</dt>
                  <dd className="text-base font-bold text-slate-800">{result.total_rows}</dd>
                </div>
                <div className="rounded bg-white/70 p-2">
                  <dt className="text-emerald-700">Berhasil</dt>
                  <dd className="text-base font-bold text-emerald-700">{result.imported_count}</dd>
                </div>
                <div className="rounded bg-white/70 p-2">
                  <dt className="text-red-700">Gagal</dt>
                  <dd className="text-base font-bold text-red-700">{result.failed_count}</dd>
                </div>
              </dl>

              {result.errors.length > 0 && (
                <div className="mt-3 max-h-36 overflow-y-auto rounded bg-white/80 p-2 text-xs text-red-700">
                  <ul className="space-y-1">
                    {result.errors.map((e, i) => (
                      <li key={`${e.row}-${i}`}>
                        <span className="font-semibold">Baris {e.row}:</span> {e.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {result ? 'Tutup' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={submitting || !file}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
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
