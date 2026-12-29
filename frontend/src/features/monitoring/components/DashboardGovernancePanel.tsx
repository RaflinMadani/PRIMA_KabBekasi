import { ClipboardCheck, ShieldAlert, Ticket } from 'lucide-react';
import { Link } from 'react-router';
import type { HygieneSummary } from '../../hygiene/types';
import type { DashboardSummary } from '../types';

interface DashboardGovernancePanelProps {
  hygieneSummary: HygieneSummary | null;
  ticketSummary: DashboardSummary['ticket_summary'] | undefined;
}

export default function DashboardGovernancePanel({
  hygieneSummary,
  ticketSummary,
}: DashboardGovernancePanelProps) {
  const hygieneScoreTone = !hygieneSummary
    ? 'text-ink-muted'
    : hygieneSummary.hygiene_score >= 85
      ? 'text-status-up'
      : hygieneSummary.hygiene_score >= 65
        ? 'text-status-warn'
        : 'text-status-down';

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface lg:col-span-4 print:border-line-strong/40">
      <div className="border-b border-line px-5 py-3.5">
        <h2 className="font-display text-sm font-bold text-ink">Tata Kelola &amp; Insiden</h2>
      </div>

      <div className="flex flex-1 flex-col divide-y divide-line">
        <Link
          to="/hygiene"
          className="flex flex-1 items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-subtle/80 active:bg-surface-subtle"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
              <ClipboardCheck className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <span>Skor Kebersihan Data</span>
            </div>
            <p className="mt-1 truncate text-xs text-ink-muted">
              {hygieneSummary
                ? `${hygieneSummary.total_issues} temuan · ${hygieneSummary.clean_services}/${hygieneSummary.total_services} bersih`
                : 'Skala 0-100'}
            </p>
          </div>
          <p className={`shrink-0 font-display text-2xl font-extrabold tabular-nums ${hygieneScoreTone}`}>
            {hygieneSummary ? hygieneSummary.hygiene_score.toFixed(1) : '-'}
          </p>
        </Link>

        <Link
          to="/tickets?status=active"
          className="flex flex-1 items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-subtle/80 active:bg-surface-subtle"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
              <Ticket className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <span>Tiket Aktif</span>
            </div>
            <p className="mt-1 truncate text-xs text-ink-muted">
              {ticketSummary?.open ?? 0} terbuka · {ticketSummary?.in_progress ?? 0} diproses
            </p>
          </div>
          <p className="shrink-0 font-display text-2xl font-extrabold tabular-nums text-ink">
            {ticketSummary?.active_total ?? 0}
          </p>
        </Link>

        <Link
          to="/tickets?escalated_csirt=true"
          className="flex flex-1 items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-subtle/80 active:bg-surface-subtle"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
              <ShieldAlert className="h-4 w-4 shrink-0 text-status-anomaly" aria-hidden="true" />
              <span>Eskalasi CSIRT</span>
            </div>
            <p className="mt-1 truncate text-xs text-ink-muted">Tiket keamanan aktif</p>
          </div>
          <p
            className={`shrink-0 font-display text-2xl font-extrabold tabular-nums ${
              (ticketSummary?.escalated_csirt ?? 0) > 0 ? 'text-status-anomaly' : 'text-ink'
            }`}
          >
            {ticketSummary?.escalated_csirt ?? 0}
          </p>
        </Link>
      </div>
    </article>
  );
}
