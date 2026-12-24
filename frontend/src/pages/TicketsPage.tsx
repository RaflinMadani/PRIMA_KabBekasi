import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FolderClosed,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../features/auth/AuthContext';
import { downloadTicketsReportCsv } from '../features/reports/api';
import { fetchServiceOPDs } from '../features/services/api';
import { fetchTickets } from '../features/tickets/api';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import {
  EscalationBadge,
  TicketCategoryBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
} from '../features/tickets/TicketBadges';
import {
  TICKET_SOURCE_LABELS,
  type TicketCategory,
  type TicketDetail,
  type TicketItem,
  type TicketListMeta,
  type TicketPriority,
  type TicketSource,
  type TicketStatus,
} from '../features/tickets/types';
import { ApiError } from '../lib/api-client';

function formatTime(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function TicketsPage() {
  const { user } = useAuth();
  const isOperator = user?.role === 'operator_opd';
  const [searchParams] = useSearchParams();

  const [items, setItems] = useState<TicketItem[]>([]);
  const [meta, setMeta] = useState<TicketListMeta | null>(null);
  const [opds, setOpds] = useState<string[]>([]);

  const [status, setStatus] = useState<TicketStatus | 'active' | ''>(
    (searchParams.get('status') as TicketStatus | 'active' | null) ?? '',
  );
  const [priority, setPriority] = useState<TicketPriority | ''>('');
  const [category, setCategory] = useState<TicketCategory | ''>('');
  const [source, setSource] = useState<TicketSource | ''>('');
  const [escalatedCSIRT, setEscalatedCSIRT] = useState<'' | 'true' | 'false'>(
    searchParams.get('escalated_csirt') === 'true' ? 'true' : '',
  );
  const [opdName, setOpdName] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; ticketId?: number; ticketCode?: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (isOperator) return;
    const controller = new AbortController();
    fetchServiceOPDs(controller.signal)
      .then((res) => setOpds(res.data))
      .catch(() => {
        // daftar OPD pelengkap filter
      });
    return () => controller.abort();
  }, [isOperator]);

  const loadTickets = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTickets(
          {
            status,
            priority,
            category,
            source,
            escalated_csirt: escalatedCSIRT,
            opd_name: isOperator ? '' : opdName,
            search,
            page,
            per_page: 15,
          },
          signal,
        );
        setItems(res.data);
        if (res.meta) setMeta(res.meta);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat daftar tiket.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [status, priority, category, source, escalatedCSIRT, opdName, search, page, isOperator],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadTickets(controller.signal);
    return () => controller.abort();
  }, [loadTickets]);

  async function handleExportCSV() {
    setExporting(true);
    setError(null);
    try {
      await downloadTicketsReportCsv({
        status,
        priority,
        category,
        source,
        escalated_csirt: escalatedCSIRT,
        opd_name: isOperator ? '' : opdName,
        search,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor laporan CSV tiket.');
    } finally {
      setExporting(false);
    }
  }

  function handleCreated(created: TicketDetail) {
    setNotice({
      text: `Tiket ${created.ticket_code} berhasil dibuat dan tercatat di Audit Trail.`,
      ticketId: created.id,
      ticketCode: created.ticket_code,
    });
    setPage(1);
    void loadTickets();
  }

  function handleResetFilters() {
    setStatus('');
    setPriority('');
    setCategory('');
    setSource('');
    setEscalatedCSIRT('');
    setOpdName('');
    setSearchInput('');
    setSearch('');
    setPage(1);
  }

  const summary = meta?.summary;
  const hasActiveFilter = Boolean(status || priority || category || source || escalatedCSIRT || opdName || search);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Aksi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Manajemen Tiket Insiden &amp; Eskalasi BEKASIKAB-CSIRT
          </h2>
          <p className="text-xs text-slate-500">
            Alur terkendali Open &rarr; In Progress &rarr; Resolved &rarr; Closed dengan Audit Trail append-only.
            {isOperator && user?.opd_name && (
              <span className="ml-2 inline-flex rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700 ring-1 ring-sky-200">
                Cakupan OPD: {user.opd_name}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTickets()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={() => void handleExportCSV()}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            Ekspor CSV
          </button>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Buat Tiket Baru
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"
        >
          <span>{notice.text}</span>
          {notice.ticketId && (
            <Link
              to={`/tickets/${notice.ticketId}`}
              className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Lihat {notice.ticketCode}
            </Link>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {/* Kartu Ringkasan Status Tiket */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <button
          type="button"
          onClick={handleResetFilters}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            !status && !escalatedCSIRT ? 'border-sky-400 ring-1 ring-sky-200' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Tiket</p>
            <Ticket className="h-4 w-4 text-slate-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{summary?.total ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">{summary?.active ?? 0} aktif</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatus((cur) => (cur === 'open' ? '' : 'open'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            status === 'open' ? 'border-sky-500 bg-sky-50/40 ring-1 ring-sky-200' : 'border-sky-200 hover:border-sky-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Open</p>
            <Inbox className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-sky-700">{summary?.open ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">Menunggu respon</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatus((cur) => (cur === 'in_progress' ? '' : 'in_progress'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            status === 'in_progress'
              ? 'border-amber-500 bg-amber-50/40 ring-1 ring-amber-200'
              : 'border-amber-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">In Progress</p>
            <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-amber-700">{summary?.in_progress ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">Sedang ditangani</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatus((cur) => (cur === 'resolved' ? '' : 'resolved'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            status === 'resolved'
              ? 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-200'
              : 'border-emerald-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Resolved</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">{summary?.resolved ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">Menunggu verifikasi</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatus((cur) => (cur === 'closed' ? '' : 'closed'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            status === 'closed'
              ? 'border-slate-500 bg-slate-50 ring-1 ring-slate-200'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Closed</p>
            <FolderClosed className="h-4 w-4 text-slate-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-700">{summary?.closed ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">Selesai &amp; ditutup</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setEscalatedCSIRT((cur) => (cur === 'true' ? '' : 'true'));
            setPage(1);
          }}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition ${
            escalatedCSIRT === 'true'
              ? 'border-rose-500 bg-rose-50/40 ring-1 ring-rose-200'
              : 'border-rose-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">CSIRT Aktif</p>
            <ShieldAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-rose-700">
            {summary?.escalated_csirt_active ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Total CSIRT: {summary?.escalated_csirt_total ?? 0}</p>
        </button>
      </section>

      {/* Bar Filter & Pencarian */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari kode tiket, judul, layanan, atau OPD..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Status Tiket"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as TicketStatus | 'active' | '');
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Semua Status</option>
              <option value="active">Aktif (Open + In Progress)</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Prioritas"
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value as TicketPriority | '');
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Semua Prioritas</option>
              <option value="critical">Kritis</option>
              <option value="high">Tinggi</option>
              <option value="medium">Sedang</option>
              <option value="low">Rendah</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Kategori"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as TicketCategory | '');
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Semua Kategori</option>
              <option value="downtime">Downtime</option>
              <option value="ssl">Sertifikat SSL</option>
              <option value="content_anomaly">Anomali Konten</option>
              <option value="data_hygiene">Data Hygiene</option>
              <option value="rationalization">Rasionalisasi</option>
              <option value="other">Lainnya</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter Eskalasi CSIRT"
              value={escalatedCSIRT}
              onChange={(e) => {
                setEscalatedCSIRT(e.target.value as '' | 'true' | 'false');
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Semua Eskalasi</option>
              <option value="true">Eskalasi CSIRT</option>
              <option value="false">Non-CSIRT</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filter Sumber Temuan"
              value={source}
              onChange={(e) => {
                setSource(e.target.value as TicketSource | '');
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            >
              <option value="">Semua Sumber Temuan</option>
              <option value="health_check">Pilar 1 · Health Check</option>
              <option value="data_hygiene">Pilar 2 · Data Hygiene</option>
              <option value="similarity">Pilar 3 · Kemiripan Fungsi</option>
              <option value="manual">Input Manual</option>
            </select>
          </div>

          {!isOperator && (
            <div className="md:col-span-5">
              <select
                aria-label="Filter OPD"
                value={opdName}
                onChange={(e) => {
                  setOpdName(e.target.value);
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
          )}

          <div className={`flex items-center justify-end ${isOperator ? 'md:col-span-8' : 'md:col-span-3'}`}>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filter
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Tabel Tiket */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Kode &amp; Sumber</th>
                <th className="px-4 py-3">Judul &amp; Layanan</th>
                <th className="px-4 py-3">Kategori &amp; Prioritas</th>
                <th className="px-4 py-3">Status &amp; Eskalasi</th>
                <th className="px-4 py-3">Penanggung Jawab</th>
                <th className="px-4 py-3">Dibuat</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
                      Memuat daftar tiket...
                    </span>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                    {hasActiveFilter
                      ? 'Tidak ada tiket yang cocok dengan filter saat ini.'
                      : 'Belum ada tiket tercatat. Klik "Buat Tiket Baru" atau buat langsung dari temuan di Pilar 1–3.'}
                  </td>
                </tr>
              ) : (
                items.map((ticket) => (
                  <tr key={ticket.id} className="hover:bg-slate-50/80">
                    <td className="whitespace-nowrap px-4 py-3">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="font-mono text-xs font-bold text-sky-700 hover:underline"
                      >
                        {ticket.ticket_code}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {TICKET_SOURCE_LABELS[ticket.source]}
                      </p>
                    </td>
                    <td className="max-w-sm px-4 py-3">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="font-medium text-slate-900 hover:text-sky-700 hover:underline"
                      >
                        {ticket.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-600">
                        <Link to={`/services/${ticket.service_id}`} className="hover:underline">
                          {ticket.service_name}
                        </Link>
                        <span className="mx-1 text-slate-300">·</span>
                        <span className="text-slate-500">{ticket.opd_name}</span>
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <TicketCategoryBadge category={ticket.category} />
                        <TicketPriorityBadge priority={ticket.priority} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <TicketStatusBadge status={ticket.status} />
                        <EscalationBadge target={ticket.escalation_target} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                      {ticket.assignee_name ? (
                        <span className="font-medium text-slate-800">{ticket.assignee_name}</span>
                      ) : (
                        <span className="italic text-slate-400">Belum ditugaskan</span>
                      )}
                      <p className="mt-0.5 text-[11px] text-slate-400">Pelapor: {ticket.reporter_name}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatTime(ticket.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Detail
                      </Link>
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
            Halaman <span className="font-semibold text-slate-800">{meta?.page ?? 1}</span> dari{' '}
            <span className="font-semibold text-slate-800">{Math.max(meta?.total_pages ?? 1, 1)}</span> (
            {meta?.total ?? 0} tiket)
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
              disabled={!meta || meta.total_pages === 0 || page >= meta.total_pages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      <CreateTicketModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
