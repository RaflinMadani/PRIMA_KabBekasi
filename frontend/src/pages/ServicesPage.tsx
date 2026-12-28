import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import HealthStatusBadge from '../features/monitoring/HealthStatusBadge';
import { downloadServicesReportCsv } from '../features/reports/api';
import {
  archiveService,
  createService,
  fetchServiceOPDs,
  fetchServices,
  updateService,
} from '../features/services/api';
import ImportCsvModal from '../features/services/ImportCsvModal';
import ServiceFormModal from '../features/services/ServiceFormModal';
import {
  CATEGORY_LABELS,
  LIFECYCLE_LABELS,
  OWNERSHIP_LABELS,
  type PaginationMeta,
  type ServiceItem,
  type ServiceLifecycleStatus,
  type ServicePayload,
} from '../features/services/types';
import { ApiError } from '../lib/api-client';

const LIFECYCLE_BADGE: Record<ServiceLifecycleStatus, string> = {
  aktif: 'bg-status-up-bg text-status-up ring-status-up-border',
  perlu_evaluasi: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  kaji_konsolidasi: 'bg-brand-soft text-brand-ink ring-brand-border',
  diarsipkan: 'bg-surface-subtle text-ink-muted ring-line',
};

const VALID_HEALTH_STATUS_FILTERS = new Set([
  'up',
  'degraded',
  'down',
  'down_or_error',
  'anomaly',
  'error',
  'skipped',
  'unchecked',
  'ssl_critical',
]);

function parseHealthStatusParam(raw: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return VALID_HEALTH_STATUS_FILTERS.has(trimmed) ? trimmed : '';
}

export default function ServicesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdmin = user?.role === 'admin_kominfo';
  const isOperator = user?.role === 'operator_opd';
  const canCreate = isAdmin || isOperator;

  const [items, setItems] = useState<ServiceItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, per_page: 20, total: 0, total_pages: 0 });
  const [opds, setOpds] = useState<string[]>([]);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [opd, setOpd] = useState('');
  const [lifecycleStatus, setLifecycleStatus] = useState('');
  const [healthStatus, setHealthStatus] = useState(() =>
    parseHealthStatusParam(searchParams.get('health_status')),
  );
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [archivingId, setArchivingId] = useState<number | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  const healthStatusFromUrl = parseHealthStatusParam(searchParams.get('health_status'));

  useEffect(() => {
    setHealthStatus((prev) => {
      if (prev === healthStatusFromUrl) return prev;
      setPage(1);
      return healthStatusFromUrl;
    });
  }, [healthStatusFromUrl]);

  // Debounce pencarian agar tidak spam request saat mengetik.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadOPDs = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetchServiceOPDs(signal);
      setOpds(res.data);
    } catch {
      // daftar OPD bersifat pelengkap filter
    }
  }, []);

  const loadServices = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchServices(
          {
            page,
            per_page: 15,
            search,
            category,
            opd,
            lifecycle_status: lifecycleStatus,
            health_status: healthStatus,
            include_archived: includeArchived,
          },
          signal,
        );
        setItems(res.data);
        if (res.meta) setMeta(res.meta);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat katalog layanan.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [page, search, category, opd, lifecycleStatus, healthStatus, includeArchived],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadServices(controller.signal);
    return () => controller.abort();
  }, [loadServices]);

  useEffect(() => {
    const controller = new AbortController();
    void loadOPDs(controller.signal);
    return () => controller.abort();
  }, [loadOPDs]);

  function canMutate(item: ServiceItem) {
    if (isAdmin) return true;
    if (isOperator && user?.opd_name) {
      return user.opd_name.trim().toLowerCase() === item.opd_name.trim().toLowerCase();
    }
    return false;
  }

  async function handleFormSubmit(payload: ServicePayload) {
    if (formMode === 'create') {
      await createService(payload);
      showToast('Layanan baru berhasil ditambahkan ke katalog.', 'success');
    } else if (editing) {
      await updateService(editing.id, payload);
      showToast(`Layanan "${payload.name}" berhasil diperbarui.`, 'success');
    }
    await Promise.all([loadServices(), loadOPDs()]);
  }

  async function handleArchive(item: ServiceItem) {
    if (!window.confirm(`Arsipkan layanan "${item.name}"? Status akan diubah menjadi Diarsipkan.`)) {
      return;
    }
    setArchivingId(item.id);
    setError(null);
    try {
      await archiveService(item.id);
      showToast(`Layanan "${item.name}" berhasil diarsipkan.`, 'success');
      await loadServices();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengarsipkan layanan.');
    } finally {
      setArchivingId(null);
    }
  }

  async function handleExportCSV() {
    setExportingCsv(true);
    setError(null);
    try {
      await downloadServicesReportCsv({
        search,
        category,
        opd,
        lifecycle_status: lifecycleStatus,
        health_status: healthStatus,
        include_archived: includeArchived,
      });
      showToast('Ekspor CSV katalog layanan selesai.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor katalog layanan CSV.');
    } finally {
      setExportingCsv(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Baris aksi utama */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">
            Katalog Layanan
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Total{' '}
            <span className="font-mono font-semibold tabular-nums text-ink">{meta.total}</span>{' '}
            layanan tercatat dalam katalog.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingCsv}
            onClick={() => void handleExportCSV()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            {exportingCsv ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            )}
            Ekspor CSV
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setCsvOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line sm:min-h-10"
            >
              <Upload className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Import CSV
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setFormMode('create');
                setEditing(null);
                setFormOpen(true);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover sm:min-h-10"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Layanan
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter & pencarian */}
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
              onChange={(e) => setSearchInput(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter OPD"
              value={opd}
              onChange={(e) => {
                setOpd(e.target.value);
                setPage(1);
              }}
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
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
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
              onChange={(e) => {
                const next = parseHealthStatusParam(e.target.value);
                setHealthStatus(next);
                setPage(1);
                setSearchParams(
                  (prev) => {
                    const updated = new URLSearchParams(prev);
                    if (next) {
                      updated.set('health_status', next);
                    } else {
                      updated.delete('health_status');
                    }
                    return updated;
                  },
                  { replace: true },
                );
              }}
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
              onChange={(e) => {
                setLifecycleStatus(e.target.value);
                setPage(1);
              }}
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
              onChange={(e) => {
                setIncludeArchived(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-line-strong accent-brand"
            />
            Tampilkan juga layanan yang sudah diarsipkan
          </label>
        )}
      </section>

      {/* Tabel katalog */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Layanan</th>
                <th scope="col" className="px-4 py-3">OPD</th>
                <th scope="col" className="px-4 py-3">Kesehatan</th>
                <th scope="col" className="px-4 py-3">Kategori</th>
                <th scope="col" className="px-4 py-3">Kepemilikan</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">PIC</th>
                <th scope="col" className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-2">
                      <Loader2
                        className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      Memuat data katalog layanan...
                    </span>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-ink-muted">
                    <div className="mx-auto max-w-md space-y-1">
                      <p className="font-medium text-ink">
                        Tidak ada layanan yang cocok dengan filter saat ini.
                      </p>
                      <p className="text-xs text-ink-muted">
                        Ubah kata kunci pencarian atau longgarkan filter OPD dan status untuk melihat
                        daftar layanan lain.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    className="transition-colors duration-150 hover:bg-surface-subtle/60"
                  >
                    <td className="max-w-xs px-4 py-3.5">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/services/${item.id}`}
                            className="font-semibold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                          >
                            {item.name}
                          </Link>
                          {item.acronym && (
                            <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                              {item.acronym}
                            </span>
                          )}
                        </div>
                        {item.url ? (
                          <div className="min-w-0">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
                            >
                              <span className="truncate">{item.url}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          </div>
                        ) : (
                          <p className="text-xs italic text-ink-muted">Tanpa URL</p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-ink">{item.opd_name}</td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex flex-col gap-1">
                        <HealthStatusBadge
                          status={item.last_health_status}
                          latencyMs={item.last_latency_ms}
                        />
                        {item.last_ssl_days_remaining !== null && item.last_ssl_days_remaining < 30 && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-status-error">
                            <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                            SSL{' '}
                            {item.last_ssl_days_remaining < 0
                              ? 'kedaluwarsa'
                              : `${item.last_ssl_days_remaining} hari`}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-ink-muted">
                      {CATEGORY_LABELS[item.category]}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-ink-muted">
                      {OWNERSHIP_LABELS[item.ownership]}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${LIFECYCLE_BADGE[item.lifecycle_status]}`}
                      >
                        {LIFECYCLE_LABELS[item.lifecycle_status]}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink-muted">
                      {item.pic_name ? (
                        <>
                          <p className="font-semibold text-ink">{item.pic_name}</p>
                          {item.pic_contact && <p className="text-ink-muted">{item.pic_contact}</p>}
                        </>
                      ) : (
                        <span className="font-medium text-status-warn">Kosong</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          to={`/services/${item.id}`}
                          title="Detail & riwayat monitoring"
                          aria-label={`Detail ${item.name}`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand-ink sm:min-h-9 sm:min-w-9"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Link>
                        {canMutate(item) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setFormMode('edit');
                                setEditing(item);
                                setFormOpen(true);
                              }}
                              title="Edit layanan"
                              aria-label={`Edit ${item.name}`}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand-ink sm:min-h-9 sm:min-w-9"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            {item.lifecycle_status !== 'diarsipkan' && (
                              <button
                                type="button"
                                disabled={archivingId === item.id}
                                onClick={() => void handleArchive(item)}
                                title="Arsipkan layanan"
                                aria-label={`Arsipkan ${item.name}`}
                                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-status-down-bg hover:text-status-down disabled:opacity-50 sm:min-h-9 sm:min-w-9"
                              >
                                {archivingId === item.id ? (
                                  <Loader2
                                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Archive className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/60 px-4 py-3 text-xs text-ink-muted">
          <p className="tabular-nums">
            Halaman <span className="font-mono font-semibold text-ink">{meta.page}</span> dari{' '}
            <span className="font-mono font-semibold text-ink">{Math.max(meta.total_pages, 1)}</span> (
            <span className="font-mono">{meta.total}</span> total)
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
      </section>

      <ServiceFormModal
        open={formOpen}
        mode={formMode}
        initialData={editing}
        defaultOPD={isOperator ? (user?.opd_name ?? '') : ''}
        lockOPD={isOperator}
        onClose={() => setFormOpen(false)}
        onSubmit={handleFormSubmit}
      />

      <ImportCsvModal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        onImported={(importedCount) => {
          showToast(`Impor CSV selesai: ${importedCount} layanan berhasil dimuat.`, 'success');
          void Promise.all([loadServices(), loadOPDs()]);
        }}
      />
    </div>
  );
}
