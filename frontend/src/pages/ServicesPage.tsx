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
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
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
  aktif: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  perlu_evaluasi: 'bg-amber-50 text-amber-700 ring-amber-200',
  kaji_konsolidasi: 'bg-violet-50 text-violet-700 ring-violet-200',
  diarsipkan: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export default function ServicesPage() {
  const { user } = useAuth();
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
  const [healthStatus, setHealthStatus] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [archivingId, setArchivingId] = useState<number | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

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

  function showNotice(msg: string) {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 4000);
  }

  async function handleFormSubmit(payload: ServicePayload) {
    if (formMode === 'create') {
      await createService(payload);
      showNotice('Layanan baru berhasil ditambahkan ke katalog.');
    } else if (editing) {
      await updateService(editing.id, payload);
      showNotice(`Layanan "${payload.name}" berhasil diperbarui.`);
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
      showNotice(`Layanan "${item.name}" berhasil diarsipkan.`);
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor katalog layanan CSV.');
    } finally {
      setExportingCsv(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Baris aksi utama */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">
            Total <span className="font-semibold text-slate-900">{meta.total}</span> layanan tercatat dalam katalog.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingCsv}
            onClick={() => void handleExportCSV()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {exportingCsv ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            Ekspor CSV
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setCsvOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Layanan
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"
        >
          {feedback}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {/* Filter & pencarian */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="Cari nama, akronim, URL, atau OPD..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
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
                setHealthStatus(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Semua Kesehatan</option>
              <option value="up">UP</option>
              <option value="degraded">Lambat</option>
              <option value="down">DOWN</option>
              <option value="anomaly">Anomali</option>
              <option value="error">Error</option>
              <option value="unchecked">Belum Dicek</option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center gap-2">
            <select
              aria-label="Filter Status"
              value={lifecycleStatus}
              onChange={(e) => {
                setLifecycleStatus(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Status Aktif (Non-Arsip)</option>
              <option value="aktif">Aktif</option>
              <option value="perlu_evaluasi">Perlu Evaluasi</option>
              <option value="kaji_konsolidasi">Kaji Konsolidasi</option>
              <option value="diarsipkan">Diarsipkan</option>
            </select>
          </div>
        </div>

        {!lifecycleStatus && (
          <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => {
                setIncludeArchived(e.target.checked);
                setPage(1);
              }}
              className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            Tampilkan juga layanan yang sudah diarsipkan
          </label>
        )}
      </section>

      {/* Tabel katalog */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Layanan</th>
                <th className="px-4 py-3">OPD</th>
                <th className="px-4 py-3">Kesehatan</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Kepemilikan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">PIC</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
                      Memuat data katalog...
                    </span>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    Belum ada layanan yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80">
                    <td className="max-w-xs px-4 py-3">
                      <p className="font-medium text-slate-900">
                        <Link
                          to={`/services/${item.id}`}
                          className="hover:text-sky-700 hover:underline"
                        >
                          {item.name}
                        </Link>
                        {item.acronym && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-normal text-slate-600">
                            {item.acronym}
                          </span>
                        )}
                      </p>
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-xs text-sky-600 hover:underline"
                        >
                          <span className="truncate">{item.url}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-xs italic text-slate-400">Tanpa URL</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{item.opd_name}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <HealthStatusBadge
                          status={item.last_health_status}
                          latencyMs={item.last_latency_ms}
                        />
                        {item.last_ssl_days_remaining !== null && item.last_ssl_days_remaining < 30 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-700">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            SSL {item.last_ssl_days_remaining < 0 ? 'kedaluwarsa' : `${item.last_ssl_days_remaining} hari`}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {CATEGORY_LABELS[item.category]}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {OWNERSHIP_LABELS[item.ownership]}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${LIFECYCLE_BADGE[item.lifecycle_status]}`}
                      >
                        {LIFECYCLE_LABELS[item.lifecycle_status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {item.pic_name ? (
                        <>
                          <p className="font-medium text-slate-700">{item.pic_name}</p>
                          {item.pic_contact && <p className="text-slate-400">{item.pic_contact}</p>}
                        </>
                      ) : (
                        <span className="italic text-amber-600">Kosong</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          to={`/services/${item.id}`}
                          title="Detail & riwayat monitoring"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                          <span className="sr-only">Detail</span>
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
                              className="rounded-md p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                              <span className="sr-only">Edit</span>
                            </button>
                            {item.lifecycle_status !== 'diarsipkan' && (
                              <button
                                type="button"
                                disabled={archivingId === item.id}
                                onClick={() => void handleArchive(item)}
                                title="Arsipkan layanan"
                                className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                              >
                                {archivingId === item.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Archive className="h-4 w-4" aria-hidden="true" />
                                )}
                                <span className="sr-only">Arsipkan</span>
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <p>
            Halaman <span className="font-semibold text-slate-800">{meta.page}</span> dari{' '}
            <span className="font-semibold text-slate-800">{Math.max(meta.total_pages, 1)}</span> ({meta.total} total)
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
        onImported={() => {
          showNotice('Data layanan hasil impor CSV berhasil dimuat.');
          void Promise.all([loadServices(), loadOPDs()]);
        }}
      />
    </div>
  );
}
