import { Download, FileText, Loader2, Plus, RefreshCw, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { downloadTicketsReportCsv, fetchTicketsReportJson } from '../features/reports/api';
import { exportTicketsReportPdf } from '../features/reports/exportExecutivePdf';
import { useServiceOPDsQuery } from '../features/services/queries';
import TicketsSummaryAndFilterBar from '../features/tickets/components/TicketsSummaryAndFilterBar';
import TicketsTable from '../features/tickets/components/TicketsTable';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import { canCreateTicket } from '../features/tickets/permissions';
import { useTicketsQuery } from '../features/tickets/queries';
import type {
  TicketCategory,
  TicketDetail,
  TicketPriority,
  TicketSource,
  TicketStatus,
} from '../features/tickets/types';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ApiError } from '../lib/api-client';

export default function TicketsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isOperator = user?.role === 'operator_opd';
  const [searchParams] = useSearchParams();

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
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [page, setPage] = useState(1);

  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const opdsQuery = useServiceOPDsQuery();
  const ticketsQuery = useTicketsQuery({
    status,
    priority,
    category,
    source,
    escalated_csirt: escalatedCSIRT,
    opd_name: isOperator ? '' : opdName,
    search: debouncedSearch,
    page,
    per_page: 15,
  });

  const items = ticketsQuery.data?.data ?? [];
  const meta = ticketsQuery.data?.meta ?? null;
  const opds = isOperator ? [] : (opdsQuery.data ?? []);

  async function handleExportCSV() {
    setExporting(true);
    setActionError(null);
    try {
      await downloadTicketsReportCsv({
        status,
        priority,
        category,
        source,
        escalated_csirt: escalatedCSIRT,
        opd_name: isOperator ? '' : opdName,
        search: debouncedSearch,
      });
      showToast('Ekspor CSV daftar tiket selesai.', 'success');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Gagal mengekspor laporan CSV tiket.');
    } finally {
      setExporting(false);
    }
  }

  async function handleExportPDF() {
    setExportingPdf(true);
    setActionError(null);
    try {
      const res = await fetchTicketsReportJson({
        status,
        priority,
        category,
        source,
        escalated_csirt: escalatedCSIRT,
        opd_name: isOperator ? '' : opdName,
        search: debouncedSearch,
      });
      const scopedOpd = res.meta?.scoped_opd ?? (isOperator ? user?.opd_name : null);
      const filterParts: string[] = [];
      if (status) filterParts.push(`Status: ${status}`);
      if (priority) filterParts.push(`Prioritas: ${priority}`);
      if (category) filterParts.push(`Kategori: ${category}`);
      if (source) filterParts.push(`Sumber: ${source}`);
      if (escalatedCSIRT) filterParts.push(`CSIRT: ${escalatedCSIRT === 'true' ? 'Ya' : 'Tidak'}`);
      if (!isOperator && opdName) filterParts.push(`OPD: ${opdName}`);
      if (debouncedSearch) filterParts.push(`Cari: "${debouncedSearch}"`);

      const filename = await exportTicketsReportPdf({
        tickets: res.data ?? [],
        ticketSummary: res.meta?.summary ?? meta?.summary ?? null,
        scopedOpd,
        filterSummary: filterParts.length > 0 ? filterParts.join(' | ') : 'Semua Status & Kategori',
        printedBy: user?.full_name ?? null,
      });
      showToast(`Ekspor PDF daftar tiket selesai (${filename}).`, 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Gagal mengekspor laporan PDF tiket.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setExportingPdf(false);
    }
  }

  function handleCreated(created: TicketDetail) {
    showToast({
      message: `Tiket ${created.ticket_code} berhasil dibuat.`,
      variant: 'success',
      action: { label: `Lihat ${created.ticket_code}`, to: `/tickets/${created.id}` },
    });
    setPage(1);
  }

  function handleResetFilters() {
    setStatus('');
    setPriority('');
    setCategory('');
    setSource('');
    setEscalatedCSIRT('');
    setOpdName('');
    setSearchInput('');
    setPage(1);
  }

  const queryError =
    ticketsQuery.error instanceof ApiError
      ? ticketsQuery.error.message
      : ticketsQuery.isError
        ? 'Gagal memuat daftar tiket.'
        : null;
  const error = actionError ?? queryError;
  const hasActiveFilter = Boolean(
    status || priority || category || source || escalatedCSIRT || opdName || debouncedSearch,
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">
            Tiket &amp; Eskalasi
          </h1>
          {isOperator && user?.opd_name && (
            <span className="inline-flex rounded-md bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-ink ring-1 ring-inset ring-brand-border">
              Cakupan OPD: {user.opd_name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              void ticketsQuery.refetch();
            }}
            disabled={ticketsQuery.isFetching}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            <RefreshCw
              className={`h-4 w-4 text-ink-muted ${ticketsQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={() => void handleExportPDF()}
            disabled={exportingPdf || exporting}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            {exportingPdf ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <FileText className="h-4 w-4 text-brand" aria-hidden="true" />
            )}
            Ekspor PDF
          </button>

          <button
            type="button"
            onClick={() => void handleExportCSV()}
            disabled={exporting || exportingPdf}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            )}
            Ekspor CSV
          </button>

          {canCreateTicket(user) && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover sm:min-h-10"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Buat Tiket Baru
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

      <TicketsSummaryAndFilterBar
        summary={meta?.summary}
        isOperator={isOperator}
        opds={opds}
        status={status}
        priority={priority}
        category={category}
        source={source}
        escalatedCSIRT={escalatedCSIRT}
        opdName={opdName}
        searchInput={searchInput}
        hasActiveFilter={hasActiveFilter}
        onStatusChange={(val) => {
          setStatus(val);
          setPage(1);
        }}
        onPriorityChange={(val) => {
          setPriority(val);
          setPage(1);
        }}
        onCategoryChange={(val) => {
          setCategory(val);
          setPage(1);
        }}
        onSourceChange={(val) => {
          setSource(val);
          setPage(1);
        }}
        onEscalatedCSIRTChange={(val) => {
          setEscalatedCSIRT(val);
          setPage(1);
        }}
        onOpdChange={(val) => {
          setOpdName(val);
          setPage(1);
        }}
        onSearchChange={setSearchInput}
        onResetFilters={handleResetFilters}
      />

      <TicketsTable
        items={items}
        meta={meta}
        page={page}
        loading={ticketsQuery.isPending}
        fetching={ticketsQuery.isFetching}
        hasActiveFilter={hasActiveFilter}
        onPageChange={setPage}
      />

      <CreateTicketModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
