import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Eye,
  Filter,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Ticket,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { fetchHygieneIssues, fetchHygieneSummary } from '../features/hygiene/api';
import {
  HYGIENE_ISSUE_LABELS,
  HYGIENE_ISSUE_ORDER,
  HYGIENE_SEVERITY_LABELS,
  type HygieneIssue,
  type HygieneIssueType,
  type HygieneSeverity,
  type HygieneSummary,
} from '../features/hygiene/types';
import { fetchServiceById, updateService } from '../features/services/api';
import ServiceFormModal from '../features/services/ServiceFormModal';
import type { PaginationMeta, ServiceItem, ServicePayload } from '../features/services/types';
import CreateTicketModal from '../features/tickets/CreateTicketModal';
import type { TicketDetail, TicketPrefill } from '../features/tickets/types';
import { ApiError } from '../lib/api-client';
import { formatObservationTime } from '../lib/format-date';

function scoreTone(score: number) {
  if (score >= 85) {
    return {
      text: 'text-status-up',
      bar: 'bg-status-up',
      badge: 'bg-status-up-bg text-status-up ring-status-up-border',
      label: 'Baik',
      level: 'good' as const,
    };
  }
  if (score >= 65) {
    return {
      text: 'text-status-warn',
      bar: 'bg-status-warn',
      badge: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
      label: 'Perlu Perbaikan',
      level: 'warn' as const,
    };
  }
  return {
    text: 'text-status-down',
    bar: 'bg-status-down',
    badge: 'bg-status-down-bg text-status-down ring-status-down-border',
    label: 'Kritis',
    level: 'critical' as const,
  };
}

const SEVERITY_BADGE: Record<HygieneSeverity, string> = {
  high: 'bg-status-down-bg text-status-down ring-status-down-border',
  medium: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  low: 'bg-surface-subtle text-ink-muted ring-line',
};

const ISSUE_TYPE_BADGE: Record<HygieneIssueType, string> = {
  dead_url: 'bg-status-down-bg text-status-down ring-status-down-border',
  missing_or_invalid_url: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
  duplicate_url: 'bg-status-error-bg text-status-error ring-status-error-border',
  duplicate_name: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  missing_pic: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  short_or_missing_description: 'bg-brand-soft text-brand-ink ring-brand-border',
  metadata_mismatch: 'bg-status-error-bg text-status-error ring-status-error-border',
};

export default function DataHygienePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin_kominfo';
  const isOperator = user?.role === 'operator_opd';

  const [summary, setSummary] = useState<HygieneSummary | null>(null);
  const [issues, setIssues] = useState<HygieneIssue[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, per_page: 15, total: 0, total_pages: 0 });

  const [issueType, setIssueType] = useState<HygieneIssueType | ''>('');
  const [opdName, setOpdName] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [summaryLoading, setSummaryLoading] = useState(true);
  const [issuesLoading, setIssuesLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal edit layanan langsung dari daftar temuan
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
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadSummary = useCallback(async (signal?: AbortSignal): Promise<boolean> => {
    setSummaryLoading(true);
    try {
      const res = await fetchHygieneSummary(signal);
      setSummary(res.data);
      return true;
    } catch (err) {
      if (signal?.aborted) return false;
      setError(err instanceof ApiError ? err.message : 'Gagal memuat ringkasan Data Hygiene.');
      return false;
    } finally {
      if (!signal?.aborted) setSummaryLoading(false);
    }
  }, []);

  const loadIssues = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      setIssuesLoading(true);
      setError(null);
      try {
        const res = await fetchHygieneIssues(
          {
            issue_type: issueType,
            opd_name: isOperator ? '' : opdName,
            search,
            page,
            per_page: 15,
          },
          signal,
        );
        setIssues(res.data);
        if (res.meta) setMeta(res.meta);
        return true;
      } catch (err) {
        if (signal?.aborted) return false;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat daftar temuan Data Hygiene.');
        return false;
      } finally {
        if (!signal?.aborted) setIssuesLoading(false);
      }
    },
    [issueType, opdName, search, page, isOperator],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadSummary(controller.signal);
    return () => controller.abort();
  }, [loadSummary]);

  useEffect(() => {
    const controller = new AbortController();
    void loadIssues(controller.signal);
    return () => controller.abort();
  }, [loadIssues]);

  function canEditService(opd: string) {
    if (isAdmin) return true;
    if (isOperator && user?.opd_name) {
      return user.opd_name.trim().toLowerCase() === opd.trim().toLowerCase();
    }
    return false;
  }

  async function handleOpenQuickEdit(serviceId: number) {
    setLoadingEditId(serviceId);
    setError(null);
    try {
      const res = await fetchServiceById(serviceId);
      setEditingService(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat detail layanan untuk diedit.');
    } finally {
      setLoadingEditId(null);
    }
  }

  async function handleReaudit() {
    const [summaryOk, issuesOk] = await Promise.all([loadSummary(), loadIssues()]);
    if (summaryOk && issuesOk) {
      showToast('Audit kebersihan data selesai.', 'success');
    }
  }

  async function handleEditSubmit(payload: ServicePayload) {
    if (!editingService) return;
    await updateService(editingService.id, payload);
    showToast(`Layanan "${payload.name}" berhasil diperbarui.`, 'success');
    await Promise.all([loadSummary(), loadIssues()]);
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
    setSearch('');
    setPage(1);
  }

  const score = summary?.hygiene_score ?? 0;
  const tone = scoreTone(score);
  const hasActiveFilter = Boolean(issueType || opdName || search);
  const opdOptions = summary?.opd_rankings.map((r) => r.opd_name) ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header aksi */}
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
          disabled={summaryLoading || issuesLoading}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
        >
          <RefreshCw
            className={`h-4 w-4 text-ink-muted ${summaryLoading || issuesLoading ? 'animate-spin motion-reduce:animate-none' : ''}`}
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

      {/* Kartu Skor Data Hygiene & Ringkasan Kategori */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-line bg-surface p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
                Skor Kebersihan Data
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={`font-display text-4xl font-extrabold tabular-nums ${tone.text}`}>
                  {summaryLoading && !summary ? '-' : score.toFixed(1)}
                </span>
                <span className="font-mono text-sm font-medium text-ink-muted">/ 100</span>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone.badge}`}
            >
              {tone.level === 'good' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : tone.level === 'warn' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              {tone.label}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={Math.round(score)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Skor kebersihan data katalog"
            className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>

          <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line text-center">
            <div className="bg-surface px-2 py-3">
              <p className="text-xs text-ink-muted">Layanan Aktif</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-ink">
                {summary?.total_services ?? 0}
              </p>
            </div>
            <div className="bg-surface px-2 py-3">
              <p className="text-xs text-ink-muted">Bersih</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-status-up">
                {summary?.clean_services ?? 0}
              </p>
            </div>
            <div className="bg-surface px-2 py-3">
              <p className="text-xs text-ink-muted">Total Temuan</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-status-warn">
                {summary?.total_issues ?? 0}
              </p>
            </div>
          </div>
        </div>

        {/* Ringkasan jumlah temuan per kategori isu */}
        <div className="rounded-xl border border-line bg-surface p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-ink">Temuan per Kategori Isu</h2>
            <span className="text-xs text-ink-muted">Pilih kategori untuk memfilter daftar isu</span>
          </div>

          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {HYGIENE_ISSUE_ORDER.map((type) => {
              const count = summary?.issue_counts[type] ?? 0;
              const active = issueType === type;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const next = issueType === type ? '' : type;
                    setIssueType(next);
                    setPage(1);
                    if (next !== '') {
                      scrollToFindings();
                    }
                  }}
                  className={`flex min-h-12 items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors duration-150 ${
                    active
                      ? 'border-brand bg-brand-soft ring-1 ring-inset ring-brand-border'
                      : 'border-line bg-surface-subtle/60 hover:border-line-strong hover:bg-surface-subtle'
                  }`}
                >
                  <span className="min-w-0 truncate pr-2 text-xs font-semibold text-ink">
                    {HYGIENE_ISSUE_LABELS[type]}
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ring-1 ring-inset ${
                      count > 0
                        ? ISSUE_TYPE_BADGE[type]
                        : 'bg-surface text-ink-muted ring-line'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Tabel Peringkat Skor Kebersihan per OPD */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-brand" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-ink">
              Peringkat Skor Kebersihan per OPD
            </h2>
            <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink-muted">
              {summary?.opd_rankings.length ?? 0} OPD
            </span>
          </div>
          {!isOperator && (
            <span className="text-xs text-ink-muted">
              Pilih nama OPD untuk memfilter daftar temuan di bawah
            </span>
          )}
        </div>

        <div className="max-h-80 overflow-auto">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="sticky top-0 bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3 text-center">Peringkat</th>
                <th scope="col" className="px-4 py-3">Perangkat Daerah (OPD)</th>
                <th scope="col" className="px-4 py-3 text-center">Layanan</th>
                <th scope="col" className="px-4 py-3 text-center">Bersih</th>
                <th scope="col" className="px-4 py-3 text-center">Terdampak</th>
                <th scope="col" className="px-4 py-3 text-center">Temuan</th>
                <th scope="col" className="px-4 py-3">Skor Kebersihan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {summaryLoading && !summary ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-2">
                      <Loader2
                        className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      Menghitung skor kebersihan per OPD...
                    </span>
                  </td>
                </tr>
              ) : !summary || summary.opd_rankings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-muted">
                    Belum ada layanan aktif untuk diaudit.
                  </td>
                </tr>
              ) : (
                summary.opd_rankings.map((row) => {
                  const rowTone = scoreTone(row.hygiene_score);
                  const selected = !isOperator && opdName === row.opd_name;
                  const toggleOPD = () => {
                    if (isOperator) return;
                    const next = opdName === row.opd_name ? '' : row.opd_name;
                    setOpdName(next);
                    setPage(1);
                    if (next !== '') {
                      scrollToFindings();
                    }
                  };
                  return (
                    <tr
                      key={row.opd_name}
                      className={`transition-colors duration-150 ${
                        selected ? 'bg-brand-soft/80' : 'hover:bg-surface-subtle/60'
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono text-xs font-semibold tabular-nums text-ink-muted">
                        {row.rank}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-ink">
                        {isOperator ? (
                          row.opd_name
                        ) : (
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={toggleOPD}
                            className="text-left font-medium text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                          >
                            {row.opd_name}
                          </button>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono tabular-nums text-ink">
                        {row.total_services}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono tabular-nums text-status-up">
                        {row.clean_services}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono tabular-nums text-ink">
                        {row.affected_services}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ring-1 ring-inset ${
                            row.issue_count > 0
                              ? 'bg-status-warn-bg text-status-warn ring-status-warn-border'
                              : 'bg-status-up-bg text-status-up ring-status-up-border'
                          }`}
                        >
                          {row.issue_count}
                        </span>
                      </td>
                      <td className="w-48 px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                            <div
                              className={`h-full rounded-full ${rowTone.bar}`}
                              style={{ width: `${Math.min(100, Math.max(0, row.hygiene_score))}%` }}
                            />
                          </div>
                          <span
                            className={`w-11 text-right font-mono text-xs font-bold tabular-nums ${rowTone.text}`}
                          >
                            {row.hygiene_score.toFixed(1)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Filter & Daftar Isu Data Hygiene */}
      <section
        ref={findingsSectionRef}
        className="scroll-mt-4 overflow-hidden rounded-xl border border-line bg-surface shadow-xs"
      >
        <div className="border-b border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-status-warn" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-ink">Daftar Temuan</h2>
              <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink-muted">
                {meta.total} temuan
              </span>
            </div>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filter
              </button>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari temuan kebersihan data"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari nama layanan, URL, OPD, atau detail temuan..."
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              />
            </div>

            <div className="md:col-span-4">
              <div className="relative">
                <Filter
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <select
                  aria-label="Filter Jenis Isu"
                  value={issueType}
                  onChange={(e) => {
                    setIssueType(e.target.value as HygieneIssueType | '');
                    setPage(1);
                  }}
                  className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2 pl-8 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
                >
                  <option value="">Semua Jenis Isu</option>
                  {HYGIENE_ISSUE_ORDER.map((type) => (
                    <option key={type} value={type}>
                      {HYGIENE_ISSUE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="Filter OPD"
                value={isOperator ? (summary?.scoped_opd ?? '') : opdName}
                disabled={isOperator}
                onChange={(e) => {
                  setOpdName(e.target.value);
                  setPage(1);
                }}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand disabled:bg-surface-subtle disabled:text-ink-muted sm:min-h-10"
              >
                {!isOperator && <option value="">Semua OPD</option>}
                {opdOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Layanan Terdampak</th>
                <th scope="col" className="px-4 py-3">OPD</th>
                <th scope="col" className="px-4 py-3">Jenis Isu &amp; Keparahan</th>
                <th scope="col" className="px-4 py-3">Detail Temuan</th>
                <th scope="col" className="px-4 py-3 text-center">Skor</th>
                <th scope="col" className="px-4 py-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {issuesLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-2">
                      <Loader2
                        className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      Memuat daftar temuan...
                    </span>
                  </td>
                </tr>
              ) : issues.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-2 font-medium text-status-up">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {hasActiveFilter
                        ? 'Tidak ada temuan yang cocok dengan filter saat ini.'
                        : 'Seluruh layanan pada cakupan ini lolos audit kebersihan data.'}
                    </span>
                  </td>
                </tr>
              ) : (
                issues.map((issue) => (
                  <tr
                    key={issue.id}
                    className="transition-colors duration-150 hover:bg-surface-subtle/60"
                  >
                    <td className="max-w-xs px-4 py-3.5">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/services/${issue.service_id}`}
                            className="font-semibold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                          >
                            {issue.service_name}
                          </Link>
                          {issue.acronym && (
                            <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                              {issue.acronym}
                            </span>
                          )}
                        </div>
                        {issue.url ? (
                          <div className="min-w-0">
                            <a
                              href={issue.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
                            >
                              <span className="truncate">{issue.url}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          </div>
                        ) : (
                          <p className="text-xs italic text-ink-muted">Tanpa URL</p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink">{issue.opd_name}</td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex flex-col items-start gap-1.5">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${ISSUE_TYPE_BADGE[issue.issue_type]}`}
                        >
                          {HYGIENE_ISSUE_LABELS[issue.issue_type]}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${SEVERITY_BADGE[issue.severity]}`}
                        >
                          {issue.severity === 'high' ? (
                            <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          Prioritas {HYGIENE_SEVERITY_LABELS[issue.severity]}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-md px-4 py-3.5 text-xs leading-relaxed text-ink-muted">
                      <p className="font-semibold text-ink">{issue.title}</p>
                      <p className="mt-0.5">{issue.detail}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ring-1 ring-inset ${
                          scoreTone(issue.service_score).badge
                        }`}
                      >
                        {issue.service_score}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-center">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <Link
                          to={`/services/${issue.service_id}`}
                          title="Lihat detail layanan"
                          className="inline-flex min-h-10 items-center gap-1 rounded-md border border-line-strong bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink sm:min-h-8"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Detail
                        </Link>
                        {canEditService(issue.opd_name) && (
                          <>
                            <button
                              type="button"
                              onClick={() => openTicketForHygieneIssue(issue)}
                              title="Buat tiket tindak lanjut"
                              className="inline-flex min-h-10 items-center gap-1 rounded-md border border-status-warn-border bg-status-warn-bg px-2.5 py-1 text-xs font-semibold text-status-warn transition-colors duration-150 hover:opacity-90 sm:min-h-8"
                            >
                              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                              Buat Tiket
                            </button>
                            <button
                              type="button"
                              disabled={loadingEditId === issue.service_id}
                              onClick={() => void handleOpenQuickEdit(issue.service_id)}
                              title="Perbaiki data layanan"
                              className="inline-flex min-h-10 items-center gap-1 rounded-md border border-brand-border bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:border-brand disabled:opacity-50 sm:min-h-8"
                            >
                              {loadingEditId === issue.service_id ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              Perbaiki
                            </button>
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
            <span className="font-mono">{meta.total}</span> temuan)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || issuesLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={meta.total_pages === 0 || page >= meta.total_pages || issuesLoading}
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
