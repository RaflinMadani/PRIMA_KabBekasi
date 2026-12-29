import { Building2, Loader2 } from 'lucide-react';
import type { HygieneSummary } from '../types';
import { scoreTone } from './hygieneStyle';

interface HygieneOpdRankingsTableProps {
  summary: HygieneSummary | null;
  summaryLoading: boolean;
  isOperator: boolean;
  selectedOpdName: string;
  onToggleOpd: (opdName: string) => void;
}

export default function HygieneOpdRankingsTable({
  summary,
  summaryLoading,
  isOperator,
  selectedOpdName,
  onToggleOpd,
}: HygieneOpdRankingsTableProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-brand" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-ink">
            Peringkat Skor Kebersihan per OPD
          </h2>
          <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink-muted">
            {summary?.opd_rankings.length ?? 0} OPD
          </span>
        </div>
        {!isOperator && (
          <span className="text-xs text-ink-muted">
            Pilih nama OPD untuk memfilter daftar temuan di bawah
          </span>
        )}
      </div>

      <div className="max-h-80 overflow-auto">
        <table className="min-w-full divide-y divide-line text-left text-sm">
          <thead className="sticky top-0 bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-3 text-center">Peringkat</th>
              <th scope="col" className="px-4 py-3">Perangkat Daerah (OPD)</th>
              <th scope="col" className="px-4 py-3 text-center">Layanan</th>
              <th scope="col" className="px-4 py-3 text-center">Bersih</th>
              <th scope="col" className="px-4 py-3 text-center">Terdampak</th>
              <th scope="col" className="px-4 py-3 text-center">Temuan</th>
              <th scope="col" className="px-4 py-3">Skor Kebersihan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {summaryLoading && !summary ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-muted">
                  <span className="inline-flex items-center gap-2">
                    <Loader2
                      className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    Menghitung skor kebersihan per OPD...
                  </span>
                </td>
              </tr>
            ) : !summary || summary.opd_rankings.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-muted">
                  Belum ada layanan aktif untuk diaudit.
                </td>
              </tr>
            ) : (
              summary.opd_rankings.map((row) => {
                const rowTone = scoreTone(row.hygiene_score);
                const selected = !isOperator && selectedOpdName === row.opd_name;
                return (
                  <tr
                    key={row.opd_name}
                    className={`transition-colors duration-150 ${
                      selected ? 'bg-brand-soft/80' : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono text-xs font-semibold tabular-nums text-ink-muted">
                      {row.rank}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-ink">
                      {isOperator ? (
                        row.opd_name
                      ) : (
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onToggleOpd(row.opd_name)}
                          className="text-left font-medium text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                        >
                          {row.opd_name}
                        </button>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono tabular-nums text-ink">
                      {row.total_services}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono tabular-nums text-status-up">
                      {row.clean_services}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-center font-mono tabular-nums text-ink">
                      {row.affected_services}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-center">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ring-1 ring-inset ${
                          row.issue_count > 0
                            ? 'bg-status-warn-bg text-status-warn ring-status-warn-border'
                            : 'bg-status-up-bg text-status-up ring-status-up-border'
                        }`}
                      >
                        {row.issue_count}
                      </span>
                    </td>
                    <td className="w-48 px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                          <div
                            className={`h-full rounded-full ${rowTone.bar}`}
                            style={{ width: `${Math.min(100, Math.max(0, row.hygiene_score))}%` }}
                          />
                        </div>
                        <span
                          className={`w-11 text-right font-mono text-xs font-bold tabular-nums ${rowTone.text}`}
                        >
                          {row.hygiene_score.toFixed(1)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
