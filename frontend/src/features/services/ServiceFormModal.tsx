import { Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/api-client';
import type {
  ServiceAccessScope,
  ServiceCatalogSource,
  ServiceCategory,
  ServiceItem,
  ServiceLifecycleStatus,
  ServiceOwnership,
  ServicePayload,
} from './types';

interface ServiceFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialData?: ServiceItem | null;
  defaultOPD?: string;
  lockOPD?: boolean;
  onClose: () => void;
  onSubmit: (payload: ServicePayload) => Promise<void>;
}

const emptyForm = (defaultOPD = ''): ServicePayload => ({
  name: '',
  acronym: null,
  url: null,
  description: '',
  opd_name: defaultOPD,
  category: 'layanan_publik',
  ownership: 'lokal_pemkab',
  access_scope: 'publik',
  lifecycle_status: 'aktif',
  pic_name: null,
  pic_contact: null,
  release_year: null,
  catalog_source: 'pemdigi',
  monitoring_enabled: true,
});

export default function ServiceFormModal({
  open,
  mode,
  initialData,
  defaultOPD = '',
  lockOPD = false,
  onClose,
  onSubmit,
}: ServiceFormModalProps) {
  const [form, setForm] = useState<ServicePayload>(() => emptyForm(defaultOPD));
  const [yearInput, setYearInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (mode === 'edit' && initialData) {
      setForm({
        name: initialData.name,
        acronym: initialData.acronym,
        url: initialData.url,
        description: initialData.description,
        opd_name: initialData.opd_name,
        category: initialData.category,
        ownership: initialData.ownership,
        access_scope: initialData.access_scope,
        lifecycle_status: initialData.lifecycle_status,
        pic_name: initialData.pic_name,
        pic_contact: initialData.pic_contact,
        release_year: initialData.release_year,
        catalog_source: initialData.catalog_source,
        monitoring_enabled: initialData.monitoring_enabled,
      });
      setYearInput(initialData.release_year ? String(initialData.release_year) : '');
    } else {
      setForm(emptyForm(defaultOPD));
      setYearInput('');
    }
  }, [open, mode, initialData, defaultOPD]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!form.name.trim()) {
      setError('Nama layanan wajib diisi.');
      return;
    }
    if (!form.opd_name.trim()) {
      setError('Nama OPD wajib diisi.');
      return;
    }
    if (form.url && !/^https?:\/\/.+/i.test(form.url.trim())) {
      setError('URL harus diawali http:// atau https://.');
      return;
    }

    let parsedYear: number | null = null;
    if (yearInput.trim() !== '') {
      const n = Number(yearInput.trim());
      if (!Number.isInteger(n) || n < 1990 || n > 2100) {
        setError('Tahun rilis harus angka bulat antara 1990 dan 2100.');
        return;
      }
      parsedYear = n;
    }

    const payload: ServicePayload = {
      ...form,
      name: form.name.trim(),
      acronym: form.acronym?.trim() || null,
      url: form.url?.trim() || null,
      description: form.description.trim(),
      opd_name: form.opd_name.trim(),
      pic_name: form.pic_name?.trim() || null,
      pic_contact: form.pic_contact?.trim() || null,
      release_year: parsedYear,
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan data layanan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 id="service-modal-title" className="font-display text-base font-bold text-ink">
            {mode === 'create' ? 'Tambah Layanan Baru' : 'Edit Layanan'}
          </h2>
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

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-status-down-bg px-3.5 py-2.5 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
            >
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="svc-name" className="mb-1.5 block text-xs font-semibold text-ink">
                Nama Layanan <span className="text-status-down">*</span>
              </label>
              <input
                id="svc-name"
                type="text"
                required
                maxLength={160}
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              />
            </div>

            <div>
              <label htmlFor="svc-acronym" className="mb-1.5 block text-xs font-semibold text-ink">
                Akronim
              </label>
              <input
                id="svc-acronym"
                type="text"
                maxLength={40}
                value={form.acronym ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, acronym: e.target.value }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="svc-opd" className="mb-1.5 block text-xs font-semibold text-ink">
                Perangkat Daerah (OPD) <span className="text-status-down">*</span>
              </label>
              <input
                id="svc-opd"
                type="text"
                required
                maxLength={160}
                disabled={lockOPD}
                value={form.opd_name}
                onChange={(e) => setForm((prev) => ({ ...prev, opd_name: e.target.value }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand disabled:bg-surface-subtle disabled:text-ink-muted sm:min-h-10"
              />
            </div>

            <div>
              <label htmlFor="svc-url" className="mb-1.5 block text-xs font-semibold text-ink">
                URL Layanan
              </label>
              <input
                id="svc-url"
                type="url"
                maxLength={255}
                placeholder="https://layanan.bekasikab.go.id"
                value={form.url ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, url: e.target.value }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 font-mono text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="svc-desc" className="mb-1.5 block text-xs font-semibold text-ink">
              Deskripsi Fungsi
            </label>
            <textarea
              id="svc-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              className="w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="svc-category" className="mb-1.5 block text-xs font-semibold text-ink">
                Kategori
              </label>
              <select
                id="svc-category"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value as ServiceCategory }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                <option value="layanan_publik">Layanan Publik</option>
                <option value="administrasi_pemerintahan">Administrasi Pemerintahan</option>
              </select>
            </div>

            <div>
              <label htmlFor="svc-ownership" className="mb-1.5 block text-xs font-semibold text-ink">
                Kepemilikan
              </label>
              <select
                id="svc-ownership"
                value={form.ownership}
                onChange={(e) => setForm((prev) => ({ ...prev, ownership: e.target.value as ServiceOwnership }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                <option value="lokal_pemkab">Lokal Pemkab</option>
                <option value="aplikasi_pusat">Aplikasi Pusat</option>
                <option value="non_web">Non-Web</option>
              </select>
            </div>

            <div>
              <label htmlFor="svc-access" className="mb-1.5 block text-xs font-semibold text-ink">
                Lingkup Akses
              </label>
              <select
                id="svc-access"
                value={form.access_scope}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, access_scope: e.target.value as ServiceAccessScope }))
                }
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                <option value="publik">Publik</option>
                <option value="intranet">Intranet</option>
                <option value="desktop_mobile">Desktop/Mobile</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="svc-lifecycle" className="mb-1.5 block text-xs font-semibold text-ink">
                Status Siklus
              </label>
              <select
                id="svc-lifecycle"
                value={form.lifecycle_status}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, lifecycle_status: e.target.value as ServiceLifecycleStatus }))
                }
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                <option value="aktif">Aktif</option>
                <option value="perlu_evaluasi">Perlu Evaluasi</option>
                <option value="kaji_konsolidasi">Kaji Konsolidasi</option>
                <option value="diarsipkan">Diarsipkan</option>
              </select>
            </div>

            <div>
              <label htmlFor="svc-source" className="mb-1.5 block text-xs font-semibold text-ink">
                Sumber Katalog
              </label>
              <select
                id="svc-source"
                value={form.catalog_source}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, catalog_source: e.target.value as ServiceCatalogSource }))
                }
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                <option value="pemdigi">Pemdigi</option>
                <option value="inventaris_internal">Inventaris Internal</option>
              </select>
            </div>

            <div>
              <label htmlFor="svc-year" className="mb-1.5 block text-xs font-semibold text-ink">
                Tahun Rilis
              </label>
              <input
                id="svc-year"
                type="number"
                min={1990}
                max={2100}
                placeholder="YYYY"
                value={yearInput}
                onChange={(e) => setYearInput(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 font-mono text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="svc-pic" className="mb-1.5 block text-xs font-semibold text-ink">
                Nama PIC
              </label>
              <input
                id="svc-pic"
                type="text"
                maxLength={120}
                value={form.pic_name ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, pic_name: e.target.value }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              />
            </div>

            <div>
              <label htmlFor="svc-pic-contact" className="mb-1.5 block text-xs font-semibold text-ink">
                Kontak PIC
              </label>
              <input
                id="svc-pic-contact"
                type="text"
                maxLength={120}
                placeholder="Email atau nomor telepon"
                value={form.pic_contact ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, pic_contact: e.target.value }))}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              />
            </div>
          </div>

          <label className="inline-flex min-h-10 items-center gap-2.5 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={form.monitoring_enabled}
              onChange={(e) => setForm((prev) => ({ ...prev, monitoring_enabled: e.target.checked }))}
              className="h-4 w-4 rounded border-line-strong accent-brand"
            />
            Aktifkan pemantauan otomatis
          </label>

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
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-50 sm:min-h-10"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
              {mode === 'create' ? 'Simpan Layanan' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
