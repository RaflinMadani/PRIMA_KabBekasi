import { ExternalLink, Globe, Info, Loader2, SlidersHorizontal, UserCheck } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTimeWIB } from '../../../lib/format-date';
import { toSafeExternalUrl } from '../../../lib/safe-url';
import { formatUserIdentity } from '../../auth/types';
import {
  ESCALATION_TARGET_LABELS,
  TICKET_PRIORITY_LABELS,
  type AssigneeOption,
  type TicketDetail,
  type TicketPriority,
} from '../types';

interface TicketDetailSidebarProps {
  ticket: TicketDetail;
  canEditMeta: boolean;
  assignees: AssigneeOption[];
  editPriority: TicketPriority;
  editAssigneeId: string;
  metaBusy: boolean;
  onEditPriorityChange: (value: TicketPriority) => void;
  onEditAssigneeChange: (value: string) => void;
  onUpdateMeta: (e: React.FormEvent) => void;
}

export default function TicketDetailSidebar({
  ticket,
  canEditMeta,
  assignees,
  editPriority,
  editAssigneeId,
  metaBusy,
  onEditPriorityChange,
  onEditAssigneeChange,
  onUpdateMeta,
}: TicketDetailSidebarProps) {
  return (
    <div className="space-y-5 lg:col-span-4">
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
          <Globe className="h-4 w-4 text-brand" aria-hidden="true" />
          Layanan Terdampak
        </h2>
        <div className="mt-3 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              to={`/services/${ticket.service_id}`}
              className="font-display text-sm font-bold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
            >
              {ticket.service_name}
            </Link>
            {ticket.service_acronym && (
              <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                {ticket.service_acronym}
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted">{ticket.opd_name}</p>
          {ticket.service_url ? (
            <div className="min-w-0">
              {(() => {
                const safeUrl = toSafeExternalUrl(ticket.service_url);
                return safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
                  >
                    <span className="truncate">{ticket.service_url}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="inline-flex max-w-full truncate font-mono text-xs text-ink-muted">
                    {ticket.service_url}
                  </span>
                );
              })()}
            </div>
          ) : (
            <p className="text-xs italic text-ink-muted">Tanpa URL publik</p>
          )}
          <div className="border-t border-line pt-2.5 text-xs text-ink-muted">
            <span>PIC Layanan: </span>
            {ticket.service_pic_name ? (
              <span className="font-semibold text-ink">
                {ticket.service_pic_name}
                {ticket.service_pic_contact ? ` (${ticket.service_pic_contact})` : ''}
              </span>
            ) : (
              <span className="font-medium text-status-warn">Belum terisi</span>
            )}
          </div>
        </div>
      </section>

      {canEditMeta && (
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
            <SlidersHorizontal className="h-4 w-4 text-brand" aria-hidden="true" />
            Prioritas &amp; Penugasan
          </h2>
          <form onSubmit={onUpdateMeta} className="mt-3 space-y-3">
            <div>
              <label htmlFor="detail-priority" className="block text-xs font-semibold text-ink">
                Prioritas
              </label>
              <select
                id="detail-priority"
                value={editPriority}
                onChange={(e) => onEditPriorityChange(e.target.value as TicketPriority)}
                className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-1.5 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                {(['low', 'medium', 'high', 'critical'] as TicketPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {TICKET_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="detail-assignee" className="block text-xs font-semibold text-ink">
                Penanggung Jawab
              </label>
              <select
                id="detail-assignee"
                value={editAssigneeId}
                onChange={(e) => onEditAssigneeChange(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-1.5 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                <option value="">Belum Ditugaskan</option>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {formatUserIdentity(u.full_name, u.role)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={
                metaBusy ||
                (editPriority === ticket.priority &&
                  editAssigneeId === (ticket.assignee_id ? String(ticket.assignee_id) : ''))
              }
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:border-brand disabled:opacity-50 sm:min-h-9"
            >
              {metaBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Simpan Perubahan
            </button>
          </form>
        </section>
      )}

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
          <Info className="h-4 w-4 text-brand" aria-hidden="true" />
          Ringkasan Tiket
        </h2>
        <dl className="mt-3 divide-y divide-line text-xs">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Pelapor</dt>
            <dd className="font-semibold text-ink">{ticket.reporter_name}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Penanggung Jawab</dt>
            <dd className="font-semibold text-ink">
              {ticket.assignee_name ?? (
                <span className="font-normal italic text-ink-muted">Belum ditugaskan</span>
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Target Eskalasi</dt>
            <dd className="font-semibold text-ink">
              {ESCALATION_TARGET_LABELS[ticket.escalation_target]}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Dibuat</dt>
            <dd className="text-right font-mono tabular-nums text-ink">
              {formatDateTimeWIB(ticket.created_at)}
            </dd>
          </div>
          {ticket.escalated_at && (
            <div className="flex items-center justify-between py-2.5">
              <dt className="font-medium text-status-anomaly">Eskalasi CSIRT</dt>
              <dd className="text-right font-mono font-semibold tabular-nums text-status-anomaly">
                {formatDateTimeWIB(ticket.escalated_at)}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Diselesaikan</dt>
            <dd className="text-right font-mono tabular-nums text-ink">
              {formatDateTimeWIB(ticket.resolved_at)}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Ditutup</dt>
            <dd className="text-right font-mono tabular-nums text-ink">
              {formatDateTimeWIB(ticket.closed_at)}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
