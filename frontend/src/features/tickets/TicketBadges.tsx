import { ShieldAlert } from 'lucide-react';
import {
  ESCALATION_TARGET_LABELS,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  type TicketCategory,
  type TicketEscalationTarget,
  type TicketPriority,
  type TicketStatus,
} from './types';

const STATUS_STYLE: Record<TicketStatus, string> = {
  open: 'bg-brand-soft text-brand-ink ring-brand-border',
  in_progress: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  resolved: 'bg-status-up-bg text-status-up ring-status-up-border',
  closed: 'bg-surface-subtle text-ink-muted ring-line',
};

const PRIORITY_STYLE: Record<TicketPriority, string> = {
  low: 'bg-surface-subtle text-ink-muted ring-line',
  medium: 'bg-brand-soft text-brand-ink ring-brand-border',
  high: 'bg-status-error-bg text-status-error ring-status-error-border',
  critical: 'bg-status-down-bg text-status-down ring-status-down-border',
};

const CATEGORY_STYLE: Record<TicketCategory, string> = {
  downtime: 'bg-status-down-bg text-status-down ring-status-down-border',
  ssl: 'bg-status-error-bg text-status-error ring-status-error-border',
  content_anomaly: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
  data_hygiene: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  rationalization: 'bg-brand-soft text-brand-ink ring-brand-border',
  other: 'bg-surface-subtle text-ink-muted ring-line',
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_STYLE[status]}`}
    >
      {TICKET_STATUS_LABELS[status]}
    </span>
  );
}

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${PRIORITY_STYLE[priority]}`}
    >
      {TICKET_PRIORITY_LABELS[priority]}
    </span>
  );
}

export function TicketCategoryBadge({ category }: { category: TicketCategory }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${CATEGORY_STYLE[category]}`}
    >
      {TICKET_CATEGORY_LABELS[category]}
    </span>
  );
}

export function EscalationBadge({ target }: { target: TicketEscalationTarget }) {
  if (target === 'bekasikab_csirt') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-status-anomaly px-2 py-0.5 text-[11px] font-semibold text-white">
        <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
        BEKASIKAB-CSIRT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-line">
      {ESCALATION_TARGET_LABELS[target]}
    </span>
  );
}
