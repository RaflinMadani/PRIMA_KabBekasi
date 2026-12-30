import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Eye,
  Filter,
  Loader2,
  Pencil,
  Search,
  Ticket,
  X,
} from 'lucide-react';
import type { RefObject } from 'react';
import { Link } from 'react-router';
import { toSafeExternalUrl } from '../../../lib/safe-url';
import type { PaginationMeta } from '../../services/types';
import {
  HYGIENE_ISSUE_LABELS,
  HYGIENE_ISSUE_ORDER,
  HYGIENE_SEVERITY_LABELS,
  type HygieneIssue,
  type HygieneIssueType,
} from '../types';
import { ISSUE_TYPE_BADGE, scoreTone, SEVERITY_BADGE } from './hygieneStyle';

interface HygieneIssuesSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  issues: HygieneIssue[];
  meta: PaginationMeta;
  page: number;
  issuesLoading: boolean;
  isOperator: boolean;
  scopedOpd: string | null | undefined;
  opdOptions: string[];
  searchInput: string;
  issueType: HygieneIssueType | '';
  opdName: string;
  hasActiveFilter: boolean;
  loadingEditId: number | null;
  canEditService: (opd: string) => boolean;
  canCreateTicket: (opd: string) => boolean;
  onSearchChange: (value: string) => void;
  onIssueTypeChange: (value: HygieneIssueType | '') => void;
  onOpdChange: (value: string) => void;
  onResetFilters: () => void;
  onOpenTicket: (issue: HygieneIssue) => void;
  onOpenQuickEdit: (serviceId: number) => void;
  onPageChange: (nextPage: number) => void;
}

export default function HygieneIssuesSection({
  sectionRef,
  issues,
  meta,
  page,
  issuesLoading,
  isOperator,
  scopedOpd,
  opdOptions,
  searchInput,
  issueType,
  opdName,
  hasActiveFilter,
  loadingEditId,
  canEditService,
  canCreateTicket,
  onSearchChange,
  onIssueTypeChange,
  onOpdChange,
  onResetFilters,
  onOpenTicket,
  onOpenQuickEdit,
  onPageChange,
}: HygieneIssuesSectionProps) {
  return (
    <section
      ref={sectionRef}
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
              onClick={onResetFilters}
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
              onChange={(e) => onSearchChange(e.target.value)}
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
                onChange={(e) => onIssueTypeChange(e.target.value as HygieneIssueType | '')}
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
              value={isOperator ? (scopedOpd ?? '') : opdName}
              disabled={isOperator}
              onChange={(e) => onOpdChange(e.target.value)}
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
                          {(() => {
                            const safeUrl = toSafeExternalUrl(issue.url);
                            return safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
                              >
                                <span className="truncate">{issue.url}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                              </a>
                            ) : (
                              <span className="inline-flex max-w-full truncate font-mono text-xs text-ink-muted">
                                {issue.url}
                              </span>
                            );
                          })()}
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
                      {canCreateTicket(issue.opd_name) && (
                        <button
                          type="button"
                          onClick={() => onOpenTicket(issue)}
                          title="Buat tiket tindak lanjut"
                          className="inline-flex min-h-10 items-center gap-1 rounded-md border border-status-warn-border bg-status-warn-bg px-2.5 py-1 text-xs font-semibold text-status-warn transition-colors duration-150 hover:opacity-90 sm:min-h-8"
                        >
                          <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                          Buat Tiket
                        </button>
                      )}
                      {canEditService(issue.opd_name) && (
                        <button
                          type="button"
                          disabled={loadingEditId === issue.service_id}
                          onClick={() => onOpenQuickEdit(issue.service_id)}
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
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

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
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={meta.total_pages === 0 || page >= meta.total_pages || issuesLoading}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
          >
            Berikutnya
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
