import { HEALTH_STATUS_LABELS, type HealthCheckStatus } from './types';

interface HealthStatusBadgeProps {
  status: string | null | undefined;
  latencyMs?: number | null;
  showLatency?: boolean;
}

const BADGE_STYLES: Record<HealthCheckStatus, { pill: string; dot: string }> = {
  up: {
    pill: 'bg-status-up-bg text-status-up ring-status-up-border',
    dot: 'bg-status-up',
  },
  degraded: {
    pill: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
    dot: 'bg-status-warn',
  },
  down: {
    pill: 'bg-status-down-bg text-status-down ring-status-down-border',
    dot: 'bg-status-down',
  },
  anomaly: {
    pill: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
    dot: 'bg-status-anomaly',
  },
  error: {
    pill: 'bg-status-error-bg text-status-error ring-status-error-border',
    dot: 'bg-status-error',
  },
  skipped: {
    pill: 'bg-surface-subtle text-ink-muted ring-line',
    dot: 'bg-ink-muted',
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
      <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-muted ring-1 ring-inset ring-line">
        <span className="h-1.5 w-1.5 rounded-full bg-ink-muted" aria-hidden="true" />
        Belum Dicek
      </span>
    );
  }

  const style = BADGE_STYLES[status];
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${style.pill}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
        {HEALTH_STATUS_LABELS[status]}
      </span>
      {showLatency && latencyMs !== null && (
        <span className="font-mono text-[11px] tabular-nums text-ink-muted">{latencyMs} ms</span>
      )}
    </span>
  );
}
