import type { HygieneIssueType, HygieneSeverity } from '../types';

export function scoreTone(score: number) {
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

export const SEVERITY_BADGE: Record<HygieneSeverity, string> = {
  high: 'bg-status-down-bg text-status-down ring-status-down-border',
  medium: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  low: 'bg-surface-subtle text-ink-muted ring-line',
};

export const ISSUE_TYPE_BADGE: Record<HygieneIssueType, string> = {
  dead_url: 'bg-status-down-bg text-status-down ring-status-down-border',
  missing_or_invalid_url: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
  duplicate_url: 'bg-status-error-bg text-status-error ring-status-error-border',
  duplicate_name: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  missing_pic: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  short_or_missing_description: 'bg-brand-soft text-brand-ink ring-brand-border',
  metadata_mismatch: 'bg-status-error-bg text-status-error ring-status-error-border',
};
