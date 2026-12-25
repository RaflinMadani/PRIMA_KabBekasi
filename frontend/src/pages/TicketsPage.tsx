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
  XCircle,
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
import { formatDateTimeWIB } from '../lib/format-date';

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
      text: `Tiket ${created.ticket_code} berhasil dibuat.`,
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-lg font-bold tracking-tight text-ink">
            Tiket &amp; Eskalasi
          </h2>
          {isOperator && user?.opd_name && (
            <span className="inline-flex rounded-md bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-ink ring-1 ring-inset ring-brand-border">
              Cakupan OPD: {user.opd_name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTickets()}
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            <RefreshCw
              className={`h-4 w-4 text-ink-muted ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={() => void handleExportCSV()}
            disabled={exporting}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            )}
            Ekspor CSV
          </button>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover sm:min-h-10"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Buat Tiket Baru
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-status-up-bg px-4 py-3 text-sm font-medium text-status-up ring-1 ring-inset ring-status-up-border"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {notice.text}
          </span>
          {notice.ticketId && (
            <Link
              to={`/tickets/${notice.ticketId}`}
              className="inline-flex min-h-9 items-center rounded-md bg-status-up px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
            >
              Lihat {notice.ticketCode}
            </Link>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Ringkasan Status Tiket (strip terpadu dengan garis pemisah hairline) */}
      <section
        aria-label="Ringkasan status tiket"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-6"
      >
        <button
          type="button"
          aria-pressed={!status && !escalatedCSIRT}
          onClick={handleResetFilters}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            !status && !escalatedCSIRT
              ? 'bg-brand-soft/75'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Total Tiket</span>
            <Ticket className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink">
            {summary?.total ?? 0}
          </p>
          <p className="mt-1 text-xs tabular-nums text-ink-muted">{summary?.active ?? 0} aktif</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'open'}
          onClick={() => {
            setStatus((cur) => (cur === 'open' ? '' : 'open'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'open' ? 'bg-brand-soft' : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Open</span>
            <Inbox className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-brand-ink">
            {summary?.open ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Menunggu respon</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'in_progress'}
          onClick={() => {
            setStatus((cur) => (cur === 'in_progress' ? '' : 'in_progress'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'in_progress'
              ? 'bg-status-warn-bg'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">In Progress</span>
            <Clock className="h-4 w-4 shrink-0 text-status-warn" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-warn">
            {summary?.in_progress ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Sedang ditangani</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'resolved'}
          onClick={() => {
            setStatus((cur) => (cur === 'resolved' ? '' : 'resolved'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'resolved' ? 'bg-status-up-bg' : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Resolved</span>
            <CheckCircle2 className="h-4 w-4 shrink-0 text-status-up" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-up">
            {summary?.resolved ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Menunggu verifikasi</p>
        </button>

        <button
          type="button"
          aria-pressed={status === 'closed'}
          onClick={() => {
            setStatus((cur) => (cur === 'closed' ? '' : 'closed'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            status === 'closed' ? 'bg-surface-subtle' : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">Closed</span>
            <FolderClosed className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink">
            {summary?.closed ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Selesai &amp; ditutup</p>
        </button>

        <button
          type="button"
          aria-pressed={escalatedCSIRT === 'true'}
          onClick={() => {
            setEscalatedCSIRT((cur) => (cur === 'true' ? '' : 'true'));
            setPage(1);
          }}
          className={`flex flex-col justify-between p-4 text-left transition-colors duration-150 ${
            escalatedCSIRT === 'true'
              ? 'bg-status-anomaly-bg'
              : 'bg-surface hover:bg-surface-subtle/75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-muted">CSIRT Aktif</span>
            <ShieldAlert className="h-4 w-4 shrink-0 text-status-anomaly" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-status-anomaly">
            {summary?.escalated_csirt_active ?? 0}
          </p>
          <p className="mt-1 text-xs tabular-nums text-ink-muted">
            Total CSIRT: {summary?.escalated_csirt_total ?? 0}
          </p>
        </button>
      </section>

      {/* Bar Filter & Pencarian */}
      <section aria-label="Filter daftar tiket" className="rounded-xl border border-line bg-surface p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari tiket"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari kode tiket, judul, layanan, atau OPD..."
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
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
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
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
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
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
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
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
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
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
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            >
              <option value="">Semua Sumber Temuan</option>
              <option value="health_check">Pemantauan Layanan</option>
              <option value="data_hygiene">Audit Kebersihan Data</option>
              <option value="similarity">Kemiripan Layanan</option>
              <option value="manual">Manual</option>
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
          )}

          <div className={`flex items-center justify-end ${isOperator ? 'md:col-span-8' : 'md:col-span-3'}`}>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle sm:min-h-10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filter
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Tabel Tiket */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Kode &amp; Sumber</th>
                <th scope="col" className="px-4 py-3">Judul &amp; Layanan</th>
                <th scope="col" className="px-4 py-3">Kategori &amp; Prioritas</th>
                <th scope="col" className="px-4 py-3">Status &amp; Eskalasi</th>
                <th scope="col" className="px-4 py-3">Penanggung Jawab</th>
                <th scope="col" className="px-4 py-3">Dibuat</th>
                <th scope="col" className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-2">
                      <Loader2
                        className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      Memuat daftar tiket...
                    </span>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-ink-muted">
                    {hasActiveFilter
                      ? 'Tidak ada tiket yang cocok dengan filter saat ini. Reset filter untuk melihat seluruh tiket.'
                      : 'Belum ada tiket tercatat. Klik "Buat Tiket Baru" untuk membuka tindak lanjut pertama.'}
                  </td>
                </tr>
              ) : (
                items.map((ticket) => (
                  <tr
                    key={ticket.id}
                    className="transition-colors duration-150 hover:bg-surface-subtle/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="font-mono text-xs font-bold text-brand-ink hover:text-brand-hover hover:underline"
                      >
                        {ticket.ticket_code}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {TICKET_SOURCE_LABELS[ticket.source]}
                      </p>
                    </td>
                    <td className="max-w-sm px-4 py-3.5">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="font-semibold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                      >
                        {ticket.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        <Link
                          to={`/services/${ticket.service_id}`}
                          className="font-medium text-ink hover:text-brand-ink hover:underline"
                        >
                          {ticket.service_name}
                        </Link>
                        <span className="mx-1 text-line-strong">·</span>
                        <span>{ticket.opd_name}</span>
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex flex-col items-start gap-1.5">
                        <TicketCategoryBadge category={ticket.category} />
                        <TicketPriorityBadge priority={ticket.priority} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex flex-col items-start gap-1.5">
                        <TicketStatusBadge status={ticket.status} />
                        <EscalationBadge target={ticket.escalation_target} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-ink">
                      {ticket.assignee_name ? (
                        <span className="font-semibold text-ink">{ticket.assignee_name}</span>
                      ) : (
                        <span className="italic text-ink-muted">Belum ditugaskan</span>
                      )}
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        Pelapor: {ticket.reporter_name}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs tabular-nums text-ink-muted">
                      {formatDateTimeWIB(ticket.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="inline-flex min-h-10 items-center gap-1 rounded-md border border-line-strong bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink sm:min-h-8"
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/60 px-4 py-3 text-xs text-ink-muted">
          <p className="tabular-nums">
            Halaman <span className="font-mono font-semibold text-ink">{meta?.page ?? 1}</span> dari{' '}
            <span className="font-mono font-semibold text-ink">
              {Math.max(meta?.total_pages ?? 1, 1)}
            </span>{' '}
            (<span className="font-mono">{meta?.total ?? 0}</span> tiket)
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
              disabled={!meta || meta.total_pages === 0 || page >= meta.total_pages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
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
