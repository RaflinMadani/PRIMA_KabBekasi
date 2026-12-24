import { HEALTH_STATUS_LABELS, type HealthCheckStatus } from './types';

interface HealthStatusBadgeProps {
  status: string | null | undefined;
  latencyMs?: number | null;
  showLatency?: boolean;
}

const BADGE_STYLES: Record<HealthCheckStatus, { pill: string; dot: string }> = {
  up: {
    pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    dot: 'bg-emerald-500',
  },
  degraded: {
    pill: 'bg-amber-50 text-amber-800 ring-amber-200',
    dot: 'bg-amber-500',
  },
  down: {
    pill: 'bg-red-50 text-red-700 ring-red-200',
    dot: 'bg-red-500',
  },
  anomaly: {
    pill: 'bg-rose-100 text-rose-800 ring-rose-300',
    dot: 'bg-rose-600',
  },
  error: {
    pill: 'bg-orange-50 text-orange-800 ring-orange-200',
    dot: 'bg-orange-500',
  },
  skipped: {
    pill: 'bg-slate-100 text-slate-600 ring-slate-200',
    dot: 'bg-slate-400',
  },
};

function isKnownStatus(value: string | null | undefined): value is HealthCheckStatus {
  return value !== null && value !== undefined && value in BADGE_STYLES;
}

export default function HealthStatusBadge({
  status,
  latencyMs = null,
  showLatency = true,
}: HealthStatusBadgeProps) {
  if (!isKnownStatus(status)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500 ring-1 ring-slate-200">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" aria-hidden="true" />
        Belum Dicek
      </span>
    );
  }

  const style = BADGE_STYLES[status];
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${style.pill}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
        {HEALTH_STATUS_LABELS[status]}
      </span>
      {showLatency && latencyMs !== null && (
        <span className="font-mono text-[11px] text-slate-500">{latencyMs} ms</span>
      )}
    </span>
  );
}
