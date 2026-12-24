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
  open: 'bg-sky-50 text-sky-700 ring-sky-200',
  in_progress: 'bg-amber-50 text-amber-800 ring-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  closed: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const PRIORITY_STYLE: Record<TicketPriority, string> = {
  low: 'bg-slate-100 text-slate-600 ring-slate-200',
  medium: 'bg-sky-50 text-sky-700 ring-sky-200',
  high: 'bg-orange-50 text-orange-700 ring-orange-200',
  critical: 'bg-red-100 text-red-800 ring-red-200',
};

const CATEGORY_STYLE: Record<TicketCategory, string> = {
  downtime: 'bg-red-50 text-red-700 ring-red-200',
  ssl: 'bg-orange-50 text-orange-700 ring-orange-200',
  content_anomaly: 'bg-rose-100 text-rose-800 ring-rose-300',
  data_hygiene: 'bg-amber-50 text-amber-800 ring-amber-200',
  rationalization: 'bg-violet-50 text-violet-700 ring-violet-200',
  other: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STATUS_STYLE[status]}`}
    >
      {TICKET_STATUS_LABELS[status]}
    </span>
  );
}

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${PRIORITY_STYLE[priority]}`}
    >
      {TICKET_PRIORITY_LABELS[priority]}
    </span>
  );
}

export function TicketCategoryBadge({ category }: { category: TicketCategory }) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ${CATEGORY_STYLE[category]}`}
    >
      {TICKET_CATEGORY_LABELS[category]}
    </span>
  );
}

export function EscalationBadge({ target }: { target: TicketEscalationTarget }) {
  if (target === 'bekasikab_csirt') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs">
        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
        BEKASIKAB-CSIRT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
      {ESCALATION_TARGET_LABELS[target]}
    </span>
  );
}
