import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw, XCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import HygieneIssuesSection from '../features/hygiene/components/HygieneIssuesSection';
import HygieneOpdRankingsTable from '../features/hygiene/components/HygieneOpdRankingsTable';
import HygieneSummaryCards from '../features/hygiene/components/HygieneSummaryCards';
import { useHygieneIssuesQuery, useHygieneSummaryQuery } from '../features/hygiene/queries';
import {
  HYGIENE_ISSUE_LABELS,
  type HygieneIssue,
  type HygieneIssueType,
} from '../features/hygiene/types';
import { fetchServiceById } from '../features/services/api';
import { useUpdateServiceMutation } from '../features/services/queries';
import ServiceFormModal from '../features/services/ServiceFormModal';
import type { ServiceItem, ServicePayload } from '../features/services/types';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import { canCreateTicket, canEditServiceByRole } from '../features/tickets/permissions';
import type { TicketDetail, TicketPrefill } from '../features/tickets/types';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ApiError } from '../lib/api-client';
import { formatObservationTime } from '../lib/format-date';
import { queryKeys } from '../lib/query-keys';

export default function DataHygienePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const isOperator = user?.role === 'operator_opd';

  const [issueType, setIssueType] = useState<HygieneIssueType | ''>('');
  const [opdName, setOpdName] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [page, setPage] = useState(1);

  const [actionError, setActionError] = useState<string | null>(null);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<number | null>(null);
  const [ticketPrefill, setTicketPrefill] = useState<TicketPrefill | null>(null);
  const findingsSectionRef = useRef<HTMLElement>(null);

  const scrollToFindings = useCallback(() => {
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
    findingsSectionRef.current?.scrollIntoView({ behavior, block: 'start' });
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const summaryQuery = useHygieneSummaryQuery();
  const issuesQuery = useHygieneIssuesQuery({
    issue_type: issueType,
    opd_name: isOperator ? '' : opdName,
    search: debouncedSearch,
    page,
    per_page: 15,
  });
  const updateServiceMutation = useUpdateServiceMutation();

  const summary = summaryQuery.data ?? null;
  const issues = issuesQuery.data?.data ?? [];
  const meta = issuesQuery.data?.meta ?? { page: 1, per_page: 15, total: 0, total_pages: 0 };

  function canEditService(opd: string) {
    return canEditServiceByRole(user, opd);
  }

  function canCreateHygieneTicket(opd: string) {
    return canCreateTicket(user, { opdName: opd, category: 'data_hygiene' });
  }

  async function handleOpenQuickEdit(serviceId: number) {
    setLoadingEditId(serviceId);
    setActionError(null);
    try {
      const res = await fetchServiceById(serviceId);
      setEditingService(res.data);
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Gagal memuat detail layanan untuk diedit.',
      );
    } finally {
      setLoadingEditId(null);
    }
  }

  async function handleReaudit() {
    setActionError(null);
    const [summaryRes, issuesRes] = await Promise.all([
      summaryQuery.refetch(),
      issuesQuery.refetch(),
    ]);
    if (!summaryRes.isError && !issuesRes.isError) {
      showToast('Audit kebersihan data selesai.', 'success');
    }
  }

  async function handleEditSubmit(payload: ServicePayload) {
    if (!editingService) return;
    await updateServiceMutation.mutateAsync({ id: editingService.id, payload });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.tickets.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    ]);
    showToast(`Layanan "${payload.name}" berhasil diperbarui.`, 'success');
  }

  function openTicketForHygieneIssue(issue: HygieneIssue) {
    setTicketPrefill({
      service_id: issue.service_id,
      service_label: issue.service_name,
      service_opd: issue.opd_name,
      hygiene_issue_type: issue.issue_type,
      source: 'data_hygiene',
      category: 'data_hygiene',
      priority: issue.severity,
      title: `[Data Hygiene] ${HYGIENE_ISSUE_LABELS[issue.issue_type]}: ${issue.service_name}`,
      description: [
        `Temuan Audit Data Hygiene: ${issue.title}`,
        `Detail: ${issue.detail}`,
        `Layanan: ${issue.service_name} (${issue.opd_name})`,
        issue.url ? `URL: ${issue.url}` : 'URL: kosong',
        `Skor kebersihan layanan saat ini: ${issue.service_score}/100`,
      ].join('\n'),
    });
  }

  function handleTicketCreated(created: TicketDetail) {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.tickets.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    ]);
    showToast({
      message: `Tiket ${created.ticket_code} berhasil dibuat dari temuan Data Hygiene.`,
      variant: 'success',
      action: { label: `Buka ${created.ticket_code}`, to: `/tickets/${created.id}` },
    });
  }

  function handleResetFilters() {
    setIssueType('');
    setOpdName('');
    setSearchInput('');
    setPage(1);
  }

  const summaryLoading = summaryQuery.isPending || summaryQuery.isFetching;
  const issuesLoading = issuesQuery.isPending;
  const queryError =
    summaryQuery.error instanceof ApiError
      ? summaryQuery.error.message
      : issuesQuery.error instanceof ApiError
        ? issuesQuery.error.message
        : summaryQuery.isError
          ? 'Gagal memuat ringkasan Data Hygiene.'
          : issuesQuery.isError
            ? 'Gagal memuat daftar temuan Data Hygiene.'
            : null;
  const error = actionError ?? queryError;
  const hasActiveFilter = Boolean(issueType || opdName || debouncedSearch);
  const opdOptions = summary?.opd_rankings.map((r) => r.opd_name) ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">
            Audit Kebersihan Data
          </h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-ink-muted">
            <span>{formatObservationTime(summary?.audited_at)}</span>
            {summary?.scoped_opd && (
              <span className="inline-flex items-center rounded-md bg-brand-soft px-2 py-0.5 font-sans font-semibold text-brand-ink ring-1 ring-inset ring-brand-border">
                Cakupan OPD: {summary.scoped_opd}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleReaudit()}
          disabled={summaryLoading || issuesQuery.isFetching}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
        >
          <RefreshCw
            className={`h-4 w-4 text-ink-muted ${summaryLoading || issuesQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          Audit Ulang
        </button>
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

      <HygieneSummaryCards
        summary={summary}
        summaryLoading={summaryLoading}
        issueType={issueType}
        onSelectIssueType={(next) => {
          setIssueType(next);
          setPage(1);
          if (next !== '') scrollToFindings();
        }}
      />

      <HygieneOpdRankingsTable
        summary={summary}
        summaryLoading={summaryLoading}
        isOperator={isOperator}
        selectedOpdName={opdName}
        onToggleOpd={(name) => {
          const next = opdName === name ? '' : name;
          setOpdName(next);
          setPage(1);
          if (next !== '') scrollToFindings();
        }}
      />

      <HygieneIssuesSection
        sectionRef={findingsSectionRef}
        issues={issues}
        meta={meta}
        page={page}
        issuesLoading={issuesLoading}
        isOperator={isOperator}
        scopedOpd={summary?.scoped_opd}
        opdOptions={opdOptions}
        searchInput={searchInput}
        issueType={issueType}
        opdName={opdName}
        hasActiveFilter={hasActiveFilter}
        loadingEditId={loadingEditId}
        canEditService={canEditService}
        canCreateTicket={canCreateHygieneTicket}
        onSearchChange={setSearchInput}
        onIssueTypeChange={(next) => {
          setIssueType(next);
          setPage(1);
        }}
        onOpdChange={(next) => {
          setOpdName(next);
          setPage(1);
        }}
        onResetFilters={handleResetFilters}
        onOpenTicket={openTicketForHygieneIssue}
        onOpenQuickEdit={(id) => void handleOpenQuickEdit(id)}
        onPageChange={setPage}
      />

      <ServiceFormModal
        open={editingService !== null}
        mode="edit"
        initialData={editingService}
        defaultOPD={isOperator ? (user?.opd_name ?? '') : ''}
        lockOPD={isOperator}
        onClose={() => setEditingService(null)}
        onSubmit={handleEditSubmit}
      />

      <CreateTicketModal
        open={ticketPrefill !== null}
        prefill={ticketPrefill}
        onClose={() => setTicketPrefill(null)}
        onCreated={handleTicketCreated}
      />
    </div>
  );
}
