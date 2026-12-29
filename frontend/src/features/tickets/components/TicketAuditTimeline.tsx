import { ArrowRight, History, ShieldCheck } from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/format-date';
import { formatUserIdentity } from '../../auth/types';
import {
  TICKET_LOG_ACTION_LABELS,
  TICKET_STATUS_LABELS,
  type TicketLogAction,
  type TicketLogItem,
} from '../types';

const LOG_ICON_STYLE: Record<TicketLogAction, string> = {
  created: 'bg-brand-soft text-brand-ink ring-brand-border',
  status_changed: 'bg-status-up-bg text-status-up ring-status-up-border',
  escalated: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
  assigned: 'bg-status-error-bg text-status-error ring-status-error-border',
  priority_changed: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  commented: 'bg-surface-subtle text-ink-muted ring-line',
};

interface TicketAuditTimelineProps {
  logs: TicketLogItem[];
}

export default function TicketAuditTimeline({ logs }: TicketAuditTimelineProps) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
          <History className="h-4 w-4 text-brand" aria-hidden="true" />
          Riwayat Aktivitas (<span className="font-mono tabular-nums">{logs.length}</span>)
        </h2>
        <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-muted ring-1 ring-inset ring-line">
          <ShieldCheck className="h-3.5 w-3.5 text-status-up" aria-hidden="true" />
          Tercatat Permanen
        </span>
      </div>

      {logs.length === 0 ? (
        <p className="py-6 text-center text-xs text-ink-muted">Belum ada riwayat aktivitas.</p>
      ) : (
        <ol className="mt-5 space-y-5 border-l-2 border-line pl-5">
          {logs.map((entry) => (
            <li key={entry.id} className="relative">
              <span
                className={`absolute -left-[27px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-2 ${LOG_ICON_STYLE[entry.action]}`}
                aria-hidden="true"
              >
                <span className="h-2 w-2 rounded-full bg-current" />
              </span>

              <div className="rounded-xl border border-line bg-surface-subtle/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-ink">
                      {TICKET_LOG_ACTION_LABELS[entry.action]}
                    </span>
                    {entry.action === 'status_changed' && entry.from_status && entry.to_status && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink ring-1 ring-inset ring-line">
                        {TICKET_STATUS_LABELS[entry.from_status]}
                        <ArrowRight className="h-3 w-3 text-ink-muted" aria-hidden="true" />
                        {TICKET_STATUS_LABELS[entry.to_status]}
                      </span>
                    )}
                  </div>
                  <time className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {formatDateTimeWIB(entry.created_at)}
                  </time>
                </div>

                {entry.note && (
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">
                    {entry.note}
                  </p>
                )}

                <p className="mt-2 text-[11px] text-ink-muted">
                  Oleh{' '}
                  <span className="font-semibold text-ink">
                    {formatUserIdentity(entry.actor_name, entry.actor_role)}
                  </span>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
