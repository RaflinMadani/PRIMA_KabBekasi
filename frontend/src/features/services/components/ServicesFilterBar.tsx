import { Search } from 'lucide-react';

interface ServicesFilterBarProps {
  searchInput: string;
  opd: string;
  opds: string[];
  category: string;
  healthStatus: string;
  lifecycleStatus: string;
  includeArchived: boolean;
  onSearchChange: (value: string) => void;
  onOpdChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onHealthStatusChange: (value: string) => void;
  onLifecycleStatusChange: (value: string) => void;
  onIncludeArchivedChange: (checked: boolean) => void;
}

export default function ServicesFilterBar({
  searchInput,
  opd,
  opds,
  category,
  healthStatus,
  lifecycleStatus,
  includeArchived,
  onSearchChange,
  onOpdChange,
  onCategoryChange,
  onHealthStatusChange,
  onLifecycleStatusChange,
  onIncludeArchivedChange,
}: ServicesFilterBarProps) {
  return (
    <section aria-label="Filter katalog layanan" className="rounded-xl border border-line bg-surface p-4">
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cari layanan"
            placeholder="Cari nama, akronim, URL, atau OPD..."
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
          />
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter OPD"
            value={opd}
            onChange={(e) => onOpdChange(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
          >
            <option value="">Semua OPD</option>
            {opds.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter Kategori"
            value={category}
            onChange={(e) => onCategoryChange(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
          >
            <option value="">Semua Kategori</option>
            <option value="layanan_publik">Layanan Publik</option>
            <option value="administrasi_pemerintahan">Administrasi Pemerintahan</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter Kesehatan"
            value={healthStatus}
            onChange={(e) => onHealthStatusChange(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
          >
            <option value="">Semua Kesehatan</option>
            <option value="up">UP</option>
            <option value="degraded">Lambat</option>
            <option value="down_or_error">DOWN / Error</option>
            <option value="down">DOWN</option>
            <option value="error">Error</option>
            <option value="ssl_critical">SSL Kritis (&lt; 30 Hari)</option>
            <option value="anomaly">Anomali Konten</option>
            <option value="unchecked">Belum Dicek</option>
          </select>
        </div>

        <div className="flex items-center gap-2 md:col-span-2">
          <select
            aria-label="Filter Status"
            value={lifecycleStatus}
            onChange={(e) => onLifecycleStatusChange(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
          >
            <option value="">Semua Status Aktif</option>
            <option value="aktif">Aktif</option>
            <option value="perlu_evaluasi">Perlu Evaluasi</option>
            <option value="kaji_konsolidasi">Kaji Konsolidasi</option>
            <option value="diarsipkan">Diarsipkan</option>
          </select>
        </div>
      </div>

      {!lifecycleStatus && (
        <label className="mt-3 inline-flex min-h-9 items-center gap-2 text-xs font-medium text-ink-muted">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => onIncludeArchivedChange(e.target.checked)}
            className="h-4 w-4 rounded border-line-strong accent-brand"
          />
          Tampilkan juga layanan yang sudah diarsipkan
        </label>
      )}
    </section>
  );
}
