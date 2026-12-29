import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  HYGIENE_ISSUE_LABELS,
  HYGIENE_ISSUE_ORDER,
  type HygieneIssueType,
  type HygieneSummary,
} from '../types';
import { ISSUE_TYPE_BADGE, scoreTone } from './hygieneStyle';

interface HygieneSummaryCardsProps {
  summary: HygieneSummary | null;
  summaryLoading: boolean;
  issueType: HygieneIssueType | '';
  onSelectIssueType: (next: HygieneIssueType | '') => void;
}

export default function HygieneSummaryCards({
  summary,
  summaryLoading,
  issueType,
  onSelectIssueType,
}: HygieneSummaryCardsProps) {
  const score = summary?.hygiene_score ?? 0;
  const tone = scoreTone(score);

  return (
    <section className="grid gap-5 lg:grid-cols-12">
      <div className="rounded-xl border border-line bg-surface p-6 lg:col-span-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
              Skor Kebersihan Data
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className={`font-display text-4xl font-extrabold tabular-nums ${tone.text}`}>
                {summaryLoading && !summary ? '-' : score.toFixed(1)}
              </span>
              <span className="font-mono text-sm font-medium text-ink-muted">/ 100</span>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone.badge}`}
          >
            {tone.level === 'good' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : tone.level === 'warn' ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {tone.label}
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={Math.round(score)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Skor kebersihan data katalog"
          className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
            style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
          />
        </div>

        <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line text-center">
          <div className="bg-surface px-2 py-3">
            <p className="text-xs text-ink-muted">Layanan Aktif</p>
            <p className="mt-1 font-display text-lg font-bold tabular-nums text-ink">
              {summary?.total_services ?? 0}
            </p>
          </div>
          <div className="bg-surface px-2 py-3">
            <p className="text-xs text-ink-muted">Bersih</p>
            <p className="mt-1 font-display text-lg font-bold tabular-nums text-status-up">
              {summary?.clean_services ?? 0}
            </p>
          </div>
          <div className="bg-surface px-2 py-3">
            <p className="text-xs text-ink-muted">Total Temuan</p>
            <p className="mt-1 font-display text-lg font-bold tabular-nums text-status-warn">
              {summary?.total_issues ?? 0}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-line bg-surface p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">Temuan per Kategori Isu</h2>
          <span className="text-xs text-ink-muted">Pilih kategori untuk memfilter daftar isu</span>
        </div>

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {HYGIENE_ISSUE_ORDER.map((type) => {
            const count = summary?.issue_counts[type] ?? 0;
            const active = issueType === type;
            return (
              <button
                key={type}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectIssueType(issueType === type ? '' : type)}
                className={`flex min-h-12 items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors duration-150 ${
                  active
                    ? 'border-brand bg-brand-soft ring-1 ring-inset ring-brand-border'
                    : 'border-line bg-surface-subtle/60 hover:border-line-strong hover:bg-surface-subtle'
                }`}
              >
                <span className="min-w-0 truncate pr-2 text-xs font-semibold text-ink">
                  {HYGIENE_ISSUE_LABELS[type]}
                </span>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ring-1 ring-inset ${
                    count > 0 ? ISSUE_TYPE_BADGE[type] : 'bg-surface text-ink-muted ring-line'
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
  );
}
