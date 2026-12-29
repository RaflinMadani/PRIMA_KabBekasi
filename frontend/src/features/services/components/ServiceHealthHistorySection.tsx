import { ChevronLeft, ChevronRight, Loader2, Ticket } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTimeWIB } from '../../../lib/format-date';
import HealthStatusBadge from '../../monitoring/HealthStatusBadge';
import LatencyChart from '../../monitoring/LatencyChart';
import type { HealthCheckRecord } from '../../monitoring/types';
import {
  EscalationBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
} from '../../tickets/TicketBadges';
import type { TicketItem } from '../../tickets/types';
import type { PaginationMeta } from '../types';

interface ServiceHealthHistorySectionProps {
  relatedTickets: TicketItem[];
  history: HealthCheckRecord[];
  meta: PaginationMeta;
  page: number;
  historyLoading: boolean;
  onPageChange: (nextPage: number) => void;
}

export default function ServiceHealthHistorySection({
  relatedTickets,
  history,
  meta,
  page,
  historyLoading,
  onPageChange,
}: ServiceHealthHistorySectionProps) {
  return (
    <>
      {relatedTickets.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <Ticket className="h-4 w-4 text-brand" aria-hidden="true" />
              Tiket Terkait Layanan Ini ({relatedTickets.length})
            </h2>
            <Link
              to="/tickets"
              className="text-xs font-semibold text-brand-ink hover:text-brand-hover hover:underline"
            >
              Lihat semua tiket
            </Link>
          </div>
          <div className="divide-y divide-line">
            {relatedTickets.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"
              >
                <div className="min-w-0">
                  <Link
                    to={`/tickets/${t.id}`}
                    className="font-mono text-xs font-bold text-brand-ink hover:underline"
                  >
                    {t.ticket_code}
                  </Link>
                  <Link
                    to={`/tickets/${t.id}`}
                    className="ml-2 font-medium text-ink hover:text-brand-ink hover:underline"
                  >
                    {t.title}
                  </Link>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <TicketStatusBadge status={t.status} />
                  <TicketPriorityBadge priority={t.priority} />
                  <EscalationBadge target={t.escalation_target} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="mb-3 font-display text-sm font-bold text-ink">
          Tren Latensi Pengecekan Terakhir
        </h2>
        <LatencyChart records={history} />
      </section>

      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-base font-bold text-ink">
            Riwayat Pengecekan (<span className="font-mono tabular-nums">{meta.total}</span>)
          </h2>
          {historyLoading && (
            <Loader2
              className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Waktu Pengamatan</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">HTTP</th>
                <th scope="col" className="px-4 py-3">Latensi</th>
                <th scope="col" className="px-4 py-3">SSL</th>
                <th scope="col" className="px-4 py-3">Judul / Catatan</th>
                <th scope="col" className="px-4 py-3">Pemicu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-ink-muted">
                    Belum ada riwayat pengecekan untuk layanan ini. Jalankan &ldquo;Cek Sekarang&rdquo;
                    untuk mengambil sampel pertama.
                  </td>
                </tr>
              ) : (
                history.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors duration-150 hover:bg-surface-subtle/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-ink">
                      {formatDateTimeWIB(row.checked_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <HealthStatusBadge status={row.status} showLatency={false} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-ink">
                      {row.http_status_code ?? '-'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-ink">
                      {row.latency_ms !== null ? `${row.latency_ms} ms` : '-'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {row.ssl_days_remaining !== null ? (
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            row.ssl_days_remaining < 0
                              ? 'text-status-down'
                              : row.ssl_days_remaining < 30
                                ? 'text-status-error'
                                : 'text-status-up'
                          }`}
                        >
                          {row.ssl_days_remaining} hari
                        </span>
                      ) : (
                        <span className="text-ink-muted">-</span>
                      )}
                    </td>
                    <td className="max-w-md px-4 py-3 text-xs">
                      {row.page_title && (
                        <p className="truncate font-medium text-ink" title={row.page_title}>
                          {row.page_title}
                        </p>
                      )}
                      {row.anomaly_flags.length > 0 && (
                        <p className="mt-0.5 font-medium text-status-anomaly">
                          Anomali: {row.anomaly_flags.join(', ')}
                        </p>
                      )}
                      {row.error_message && (
                        <p className="mt-0.5 text-status-down" title={row.error_message}>
                          {row.error_message}
                        </p>
                      )}
                      {!row.page_title && row.anomaly_flags.length === 0 && !row.error_message && (
                        <span className="text-ink-muted">-</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">
                      {row.trigger_source === 'scheduler' ? 'Otomatis' : 'Manual'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/60 px-4 py-3 text-xs text-ink-muted">
          <p className="tabular-nums">
            Halaman <span className="font-mono font-semibold text-ink">{meta.page}</span> dari{' '}
            <span className="font-mono font-semibold text-ink">{Math.max(meta.total_pages, 1)}</span> (
            <span className="font-mono">{meta.total}</span> total)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || historyLoading}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={meta.total_pages === 0 || page >= meta.total_pages || historyLoading}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
