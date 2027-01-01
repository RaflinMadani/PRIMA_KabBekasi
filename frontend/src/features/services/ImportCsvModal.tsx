import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import ErrorAlert from '../../components/ui/ErrorAlert';
import { useErrorAlert } from '../../hooks/useScrollToError';
import { getFriendlyErrorMessage } from '../../lib/error-messages';
import { useHealth } from '../health/useHealth';
import { importServicesCSV } from './api';
import type { CSVImportResult } from './types';

interface ImportCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (importedCount: number) => void;
}

type ModalTab = 'upload' | 'template';

interface CsvColumnSpec {
  header: string;
  aliases?: string;
  required: boolean;
  example: string;
  note?: string;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const TEMPLATE_FILENAME = 'template-katalog-prima.csv';

const CSV_COLUMNS: CsvColumnSpec[] = [
  {
    header: 'name',
    aliases: 'nama, nama_layanan, nama_aplikasi',
    required: true,
    example: 'Portal Layanan Publik',
  },
  {
    header: 'opd_name',
    aliases: 'opd, nama_opd, perangkat_daerah',
    required: true,
    example: 'Diskominfosantik',
  },
  {
    header: 'acronym',
    aliases: 'akronim, singkatan',
    required: false,
    example: 'PLP',
  },
  {
    header: 'url',
    aliases: 'tautan, alamat_url',
    required: false,
    example: 'https://layanan.bekasikab.go.id',
    note: 'Awali http:// atau https://',
  },
  {
    header: 'description',
    aliases: 'deskripsi',
    required: false,
    example: 'Portal informasi dan layanan publik terpadu',
  },
  {
    header: 'category',
    aliases: 'kategori',
    required: false,
    example: 'layanan_publik',
    note: 'layanan_publik | administrasi_pemerintahan',
  },
  {
    header: 'ownership',
    aliases: 'kepemilikan',
    required: false,
    example: 'lokal_pemkab',
    note: 'lokal_pemkab | aplikasi_pusat | non_web',
  },
  {
    header: 'access_scope',
    aliases: 'akses, lingkup_akses',
    required: false,
    example: 'publik',
    note: 'publik | intranet | desktop_mobile',
  },
  {
    header: 'lifecycle_status',
    aliases: 'status, status_siklus',
    required: false,
    example: 'aktif',
    note: 'aktif | perlu_evaluasi | kaji_konsolidasi | diarsipkan',
  },
  {
    header: 'pic_name',
    aliases: 'pic, nama_pic',
    required: false,
    example: 'Budi Santoso',
  },
  {
    header: 'pic_contact',
    aliases: 'kontak_pic',
    required: false,
    example: 'budi@bekasikab.go.id',
  },
  {
    header: 'release_year',
    aliases: 'tahun_rilis, tahun',
    required: false,
    example: '2024',
    note: 'Angka 1990-2100 atau tanggal',
  },
  {
    header: 'catalog_source',
    aliases: 'sumber, sumber_katalog',
    required: false,
    example: 'pemdigi',
    note: 'pemdigi | inventaris_internal',
  },
  {
    header: 'monitoring_enabled',
    aliases: 'pantau',
    required: false,
    example: 'true',
    note: 'true | false (atau ya/tidak, 1/0)',
  },
];

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function downloadCsvTemplate(): void {
  const headerRow = CSV_COLUMNS.map((col) => escapeCsvCell(col.header)).join(',');
  const sampleRow = CSV_COLUMNS.map((col) => escapeCsvCell(col.example)).join(',');
  const csvContent = `\uFEFF${headerRow}\r\n${sampleRow}\r\n`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = TEMPLATE_FILENAME;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  return `${(kb / 1024).toFixed(2).replace('.', ',')} MB`;
}

export default function ImportCsvModal({ open, onClose, onImported }: ImportCsvModalProps) {
  const { isServerOffline } = useHealth();
  const [activeTab, setActiveTab] = useState<ModalTab>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { error, errorTrigger, setError } = useErrorAlert();
  const [result, setResult] = useState<CSVImportResult | null>(null);
  const controlsDisabled = submitting || isServerOffline;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTabRef = useRef<HTMLButtonElement>(null);
  const templateTabRef = useRef<HTMLButtonElement>(null);

  const handleClose = useCallback(() => {
    setActiveTab('upload');
    setFile(null);
    setIsDragging(false);
    setError(null);
    setResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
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

  function applySelectedFile(selected: File | null) {
    setResult(null);
    if (!selected) {
      setFile(null);
      setError(null);
      return;
    }

    const lowerName = selected.name.toLowerCase();
    if (!lowerName.endsWith('.csv')) {
      setFile(null);
      setError('Format file harus .csv.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    if (selected.size > MAX_FILE_SIZE_BYTES) {
      setFile(null);
      setError('Ukuran file melebihi batas maksimal 5 MB.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    setFile(selected);
    setError(null);
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    applySelectedFile(e.target.files?.[0] ?? null);
  }

  function handleClearFile() {
    setFile(null);
    setError(null);
    setResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleDragEnter(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!controlsDisabled) {
      setIsDragging(true);
    }
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!controlsDisabled && !isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (controlsDisabled) return;
    const dropped = e.dataTransfer.files?.[0] ?? null;
    applySelectedFile(dropped);
  }

  function handleTabKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const nextTab: ModalTab = activeTab === 'upload' ? 'template' : 'upload';
      setActiveTab(nextTab);
      (nextTab === 'upload' ? uploadTabRef : templateTabRef).current?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveTab('upload');
      uploadTabRef.current?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveTab('template');
      templateTabRef.current?.focus();
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isServerOffline) return;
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
      setError(getFriendlyErrorMessage(err, 'Gagal mengimpor file CSV.'));
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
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
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lg"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
            <h2 id="csv-modal-title" className="font-display text-base font-bold text-ink">
              Impor CSV Katalog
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

        {/* Tab bar */}
        <div
          role="tablist"
          aria-label="Mode impor CSV"
          className="flex border-b border-line bg-surface-subtle/60 px-6"
        >
          <button
            ref={uploadTabRef}
            id="csv-tab-upload"
            type="button"
            role="tab"
            aria-selected={activeTab === 'upload'}
            aria-controls="csv-panel-upload"
            tabIndex={activeTab === 'upload' ? 0 : -1}
            onClick={() => setActiveTab('upload')}
            onKeyDown={handleTabKeyDown}
            className={`relative min-h-11 px-4 py-2.5 text-sm font-semibold transition-colors duration-150 sm:min-h-10 ${
              activeTab === 'upload'
                ? 'text-brand-ink after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-brand'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Unggah File
          </button>
          <button
            ref={templateTabRef}
            id="csv-tab-template"
            type="button"
            role="tab"
            aria-selected={activeTab === 'template'}
            aria-controls="csv-panel-template"
            tabIndex={activeTab === 'template' ? 0 : -1}
            onClick={() => setActiveTab('template')}
            onKeyDown={handleTabKeyDown}
            className={`relative min-h-11 px-4 py-2.5 text-sm font-semibold transition-colors duration-150 sm:min-h-10 ${
              activeTab === 'template'
                ? 'text-brand-ink after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-brand'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Template &amp; Kolom
          </button>
        </div>

        {/* Form & Tab Panels */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {isServerOffline && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-lg bg-status-down-bg px-3.5 py-2.5 text-xs font-medium text-status-down ring-1 ring-inset ring-status-down-border"
              >
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Tidak terhubung ke server. Unduh template dan impor CSV dinonaktifkan sementara.
                </span>
              </div>
            )}
            {/* Tab 1: Unggah File */}
            <div
              id="csv-panel-upload"
              role="tabpanel"
              aria-labelledby="csv-tab-upload"
              hidden={activeTab !== 'upload'}
              className={activeTab === 'upload' ? 'space-y-4' : undefined}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-ink-muted">
                  Format <span className="font-mono font-semibold text-ink">.csv</span> (maks. 5 MB).
                  Kolom wajib:{' '}
                  <span className="font-semibold text-ink">Nama Layanan</span> dan{' '}
                  <span className="font-semibold text-ink">Perangkat Daerah (OPD)</span>.
                </p>
                <button
                  type="button"
                  onClick={downloadCsvTemplate}
                  disabled={isServerOffline}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Unduh Template CSV
                </button>
              </div>

              <div>
                <input
                  ref={fileInputRef}
                  id="csv-file"
                  type="file"
                  accept=".csv,text/csv"
                  disabled={controlsDisabled}
                  tabIndex={file || controlsDisabled ? -1 : 0}
                  onChange={handleFileChange}
                  className="peer sr-only"
                />

                {!file ? (
                  <div
                    onDragEnter={handleDragEnter}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className="rounded-xl peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
                  >
                    <label
                      htmlFor="csv-file"
                      aria-disabled={controlsDisabled || undefined}
                      className={`flex min-h-36 flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-6 text-center transition-colors duration-150 ${
                        isDragging
                          ? 'border-brand bg-brand-soft/70'
                          : 'border-line-strong/60 bg-surface-subtle/50 hover:border-brand hover:bg-brand-soft/35'
                      } ${controlsDisabled ? 'pointer-events-none cursor-not-allowed opacity-50' : ''}`}
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
                        <Upload className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="mt-3 text-sm font-semibold text-ink">
                        {isDragging
                          ? 'Lepaskan file CSV di sini'
                          : 'Klik untuk memilih file CSV atau seret ke sini'}
                      </span>
                      <span className="mt-1 text-xs text-ink-muted">
                        Hanya file .csv, ukuran maksimal 5 MB
                      </span>
                    </label>
                  </div>
                ) : (
                  <div
                    onDragEnter={handleDragEnter}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                      isDragging
                        ? 'border-brand bg-brand-soft/70'
                        : 'border-brand-border bg-brand-soft/40'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-brand-ink ring-1 ring-inset ring-brand-border">
                        <FileText className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink" title={file.name}>
                          {file.name}
                        </p>
                        <p className="text-xs text-ink-muted tabular-nums">
                          {formatFileSize(file.size)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={controlsDisabled}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Ganti
                      </button>
                      <button
                        type="button"
                        onClick={handleClearFile}
                        disabled={controlsDisabled}
                        aria-label="Hapus file terpilih"
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-status-down-border bg-surface px-3 py-1.5 text-xs font-semibold text-status-down transition-colors duration-150 hover:bg-status-down-bg disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Hapus
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <ErrorAlert message={error} trigger={errorTrigger} />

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
                        {result.errors.map((errItem, i) => (
                          <li key={`${errItem.row}-${i}`}>
                            <span className="font-mono font-semibold">Baris {errItem.row}:</span>{' '}
                            {errItem.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Tab 2: Template & Kolom */}
            <div
              id="csv-panel-template"
              role="tabpanel"
              aria-labelledby="csv-tab-template"
              hidden={activeTab !== 'template'}
              className={activeTab === 'template' ? 'space-y-3' : undefined}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-ink-muted">
                  Daftar header kolom yang dikenali sistem beserta contoh isiannya.
                </p>
                <button
                  type="button"
                  onClick={downloadCsvTemplate}
                  disabled={isServerOffline}
                  className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:bg-brand-border/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Unduh Template CSV
                </button>
              </div>

              <div className="max-h-72 overflow-auto rounded-xl border border-line bg-surface-elevated">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-line bg-surface-subtle text-[11px] font-semibold text-ink-muted">
                    <tr>
                      <th scope="col" className="px-3.5 py-2.5">
                        Kolom / Header
                      </th>
                      <th scope="col" className="px-3.5 py-2.5">
                        Status
                      </th>
                      <th scope="col" className="px-3.5 py-2.5">
                        Contoh Nilai
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {CSV_COLUMNS.map((col) => (
                      <tr key={col.header} className="align-top">
                        <td className="px-3.5 py-2.5">
                          <div className="font-mono font-semibold text-ink">{col.header}</div>
                          {col.aliases && (
                            <div className="mt-0.5 text-[11px] text-ink-muted">
                              Alias: {col.aliases}
                            </div>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          {col.required ? (
                            <span className="inline-flex items-center rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-ink">
                              Wajib
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-md border border-line bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                              Opsional
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-mono text-ink">{col.example}</div>
                          {col.note && (
                            <div className="mt-0.5 text-[11px] text-ink-muted">{col.note}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-[11px] text-ink-muted">
                Pemisah koma (,) atau titik koma (;) terdeteksi otomatis.
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-line bg-surface px-6 py-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="min-h-11 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
            >
              {result ? 'Tutup' : 'Batal'}
            </button>
            {activeTab === 'upload' && (
              <button
                type="submit"
                disabled={controlsDisabled || !file}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10"
              >
                {submitting ? (
                  <Loader2
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                Unggah &amp; Impor
              </button>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
