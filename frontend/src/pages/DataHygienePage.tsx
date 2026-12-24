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
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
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

function formatTime(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function scoreTone(score: number) {
  if (score >= 85) {
    return {
      text: 'text-emerald-700',
      bar: 'bg-emerald-500',
      badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
      label: 'Baik',
    };
  }
  if (score >= 65) {
    return {
      text: 'text-amber-700',
      bar: 'bg-amber-500',
      badge: 'bg-amber-50 text-amber-700 ring-amber-200',
      label: 'Perlu Perbaikan',
    };
  }
  return {
    text: 'text-red-700',
    bar: 'bg-red-500',
    badge: 'bg-red-50 text-red-700 ring-red-200',
    label: 'Kritis',
  };
}

const SEVERITY_BADGE: Record<HygieneSeverity, string> = {
  high: 'bg-red-50 text-red-700 ring-red-200',
  medium: 'bg-amber-50 text-amber-700 ring-amber-200',
  low: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const ISSUE_TYPE_BADGE: Record<HygieneIssueType, string> = {
  dead_url: 'bg-red-100 text-red-800',
  missing_or_invalid_url: 'bg-rose-100 text-rose-800',
  duplicate_url: 'bg-orange-100 text-orange-800',
  duplicate_name: 'bg-amber-100 text-amber-800',
  missing_pic: 'bg-yellow-100 text-yellow-800',
  short_or_missing_description: 'bg-sky-100 text-sky-800',
  metadata_mismatch: 'bg-violet-100 text-violet-800',
};

export default function DataHygienePage() {
  const { user } = useAuth();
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
  const [notice, setNotice] = useState<string | null>(null);

  // Modal edit layanan langsung dari daftar temuan
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<number | null>(null);
  const [ticketPrefill, setTicketPrefill] = useState<TicketPrefill | null>(null);
  const [createdTicketNotice, setCreatedTicketNotice] = useState<{ id: number; code: string } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadSummary = useCallback(async (signal?: AbortSignal) => {
    setSummaryLoading(true);
    try {
      const res = await fetchHygieneSummary(signal);
      setSummary(res.data);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof ApiError ? err.message : 'Gagal memuat ringkasan Data Hygiene.');
    } finally {
      if (!signal?.aborted) setSummaryLoading(false);
    }
  }, []);

  const loadIssues = useCallback(
    async (signal?: AbortSignal) => {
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
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat daftar temuan Data Hygiene.');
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

  async function handleEditSubmit(payload: ServicePayload) {
    if (!editingService) return;
    await updateService(editingService.id, payload);
    setNotice(`Layanan "${payload.name}" berhasil diperbarui. Audit Data Hygiene telah dihitung ulang.`);
    window.setTimeout(() => setNotice(null), 5000);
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
      title: `[Data Hygiene] ${HYGIENE_ISSUE_LABELS[issue.issue_type]} — ${issue.service_name}`,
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
    setCreatedTicketNotice({ id: created.id, code: created.ticket_code });
    setNotice(`Tiket ${created.ticket_code} berhasil dibuat dari temuan Data Hygiene.`);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Audit Kebersihan Katalog Layanan Digital</h2>
          <p className="text-xs text-slate-500">
            Audit deterministik terhadap katalog aktif &amp; hasil health check terakhir · Diperbarui:{' '}
            <span className="font-medium text-slate-700">{formatTime(summary?.audited_at)}</span>
            {summary?.scoped_opd && (
              <span className="ml-2 inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700 ring-1 ring-sky-200">
                Cakupan OPD: {summary.scoped_opd}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadSummary();
            void loadIssues();
          }}
          disabled={summaryLoading || issuesLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 ${summaryLoading || issuesLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Audit Ulang
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"
        >
          <span>{notice}</span>
          {createdTicketNotice && (
            <Link
              to={`/tickets/${createdTicketNotice.id}`}
              className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Buka {createdTicketNotice.code}
            </Link>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {/* Kartu Skor Data Hygiene & Ringkasan Utama */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Data Hygiene Score
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={`text-4xl font-extrabold tabular-nums ${tone.text}`}>
                  {summaryLoading && !summary ? '—' : score.toFixed(1)}
                </span>
                <span className="text-sm font-medium text-slate-400">/ 100</span>
              </div>
            </div>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${tone.badge}`}>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {tone.label}
            </span>
          </div>

          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-center">
            <div>
              <p className="text-xs text-slate-500">Layanan Aktif</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                {summary?.total_services ?? 0}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Bersih</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700">
                {summary?.clean_services ?? 0}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Total Temuan</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-amber-700">
                {summary?.total_issues ?? 0}
              </p>
            </div>
          </div>
        </div>

        {/* Ringkasan jumlah temuan per kategori isu */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Temuan per Kategori Isu</h3>
            <span className="text-xs text-slate-400">Klik kategori untuk memfilter daftar isu</span>
          </div>

          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {HYGIENE_ISSUE_ORDER.map((type) => {
              const count = summary?.issue_counts[type] ?? 0;
              const active = issueType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setIssueType((cur) => (cur === type ? '' : type));
                    setPage(1);
                  }}
                  className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-200'
                      : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-xs font-semibold text-slate-800">
                      {HYGIENE_ISSUE_LABELS[type]}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">{type}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                      count > 0 ? ISSUE_TYPE_BADGE[type] : 'bg-slate-100 text-slate-400'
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
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-sky-600" aria-hidden="true" />
            <h3 className="font-semibold text-slate-900">Peringkat Skor Kebersihan per OPD</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              {summary?.opd_rankings.length ?? 0} OPD
            </span>
          </div>
          {!isOperator && (
            <span className="text-xs text-slate-400">Klik baris OPD untuk memfilter daftar isu di bawah</span>
          )}
        </div>

        <div className="max-h-80 overflow-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 text-center">Peringkat</th>
                <th className="px-4 py-3">Perangkat Daerah (OPD)</th>
                <th className="px-4 py-3 text-right">Layanan</th>
                <th className="px-4 py-3 text-right">Bersih</th>
                <th className="px-4 py-3 text-right">Terdampak</th>
                <th className="px-4 py-3 text-right">Temuan</th>
                <th className="px-4 py-3">Skor Kebersihan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaryLoading && !summary ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
                      Menghitung skor kebersihan per OPD...
                    </span>
                  </td>
                </tr>
              ) : !summary || summary.opd_rankings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Belum ada layanan aktif untuk diaudit.
                  </td>
                </tr>
              ) : (
                summary.opd_rankings.map((row) => {
                  const rowTone = scoreTone(row.hygiene_score);
                  const selected = !isOperator && opdName === row.opd_name;
                  return (
                    <tr
                      key={row.opd_name}
                      onClick={() => {
                        if (isOperator) return;
                        setOpdName((cur) => (cur === row.opd_name ? '' : row.opd_name));
                        setPage(1);
                      }}
                      className={`${
                        isOperator ? '' : 'cursor-pointer'
                      } transition ${selected ? 'bg-sky-50/80' : 'hover:bg-slate-50/80'}`}
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono text-xs font-semibold text-slate-500">
                        #{row.rank}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{row.opd_name}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-slate-700">
                        {row.total_services}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-emerald-700">
                        {row.clean_services}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-slate-700">
                        {row.affected_services}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            row.issue_count > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {row.issue_count}
                        </span>
                      </td>
                      <td className="w-48 px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${rowTone.bar}`}
                              style={{ width: `${Math.min(100, Math.max(0, row.hygiene_score))}%` }}
                            />
                          </div>
                          <span className={`w-11 text-right font-mono text-xs font-bold tabular-nums ${rowTone.text}`}>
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
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <h3 className="font-semibold text-slate-900">Daftar Temuan Data Hygiene</h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                {meta.total} temuan
              </span>
            </div>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filter
              </button>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari nama layanan, URL, OPD, atau detail temuan..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
              />
            </div>

            <div className="md:col-span-4">
              <div className="relative">
                <Filter
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <select
                  aria-label="Filter Jenis Isu"
                  value={issueType}
                  onChange={(e) => {
                    setIssueType(e.target.value as HygieneIssueType | '');
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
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
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 disabled:bg-slate-100 disabled:text-slate-500"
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
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Layanan Terdampak</th>
                <th className="px-4 py-3">OPD</th>
                <th className="px-4 py-3">Jenis Isu &amp; Keparahan</th>
                <th className="px-4 py-3">Detail Temuan</th>
                <th className="px-4 py-3 text-center">Skor</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {issuesLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
                      Memuat daftar temuan...
                    </span>
                  </td>
                </tr>
              ) : issues.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2 text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {hasActiveFilter
                        ? 'Tidak ada temuan yang cocok dengan filter saat ini.'
                        : 'Seluruh layanan pada cakupan ini lolos audit Data Hygiene!'}
                    </span>
                  </td>
                </tr>
              ) : (
                issues.map((issue) => (
                  <tr key={issue.id} className="hover:bg-slate-50/80">
                    <td className="max-w-xs px-4 py-3">
                      <Link
                        to={`/services/${issue.service_id}`}
                        className="font-medium text-slate-900 hover:text-sky-700 hover:underline"
                      >
                        {issue.service_name}
                      </Link>
                      {issue.acronym && (
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                          {issue.acronym}
                        </span>
                      )}
                      {issue.url ? (
                        <a
                          href={issue.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-xs text-sky-600 hover:underline"
                        >
                          <span className="truncate">{issue.url}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <p className="mt-0.5 text-xs italic text-slate-400">Tanpa URL</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{issue.opd_name}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${ISSUE_TYPE_BADGE[issue.issue_type]}`}
                        >
                          {HYGIENE_ISSUE_LABELS[issue.issue_type]}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${SEVERITY_BADGE[issue.severity]}`}
                        >
                          {issue.severity === 'high' ? (
                            <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )}
                          Prioritas {HYGIENE_SEVERITY_LABELS[issue.severity]}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-md px-4 py-3 text-xs leading-relaxed text-slate-600">
                      <p className="font-medium text-slate-800">{issue.title}</p>
                      <p className="mt-0.5">{issue.detail}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-center">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ring-1 ${
                          scoreTone(issue.service_score).badge
                        }`}
                      >
                        {issue.service_score}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          to={`/services/${issue.service_id}`}
                          title="Lihat detail layanan"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Detail
                        </Link>
                        {canEditService(issue.opd_name) && (
                          <>
                            <button
                              type="button"
                              onClick={() => openTicketForHygieneIssue(issue)}
                              title="Buat tiket tindak lanjut Data Hygiene"
                              className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                            >
                              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                              Buat Tiket
                            </button>
                            <button
                              type="button"
                              disabled={loadingEditId === issue.service_id}
                              onClick={() => void handleOpenQuickEdit(issue.service_id)}
                              title="Perbaiki data layanan"
                              className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                            >
                              {loadingEditId === issue.service_id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <p>
            Halaman <span className="font-semibold text-slate-800">{meta.page}</span> dari{' '}
            <span className="font-semibold text-slate-800">{Math.max(meta.total_pages, 1)}</span> ({meta.total}{' '}
            temuan)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || issuesLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={meta.total_pages === 0 || page >= meta.total_pages || issuesLoading}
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
