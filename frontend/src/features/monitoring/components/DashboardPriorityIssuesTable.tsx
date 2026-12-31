import { Activity, AlertOctagon, ArrowRight, Loader2 } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTimeWIB } from '../../../lib/format-date';
import HealthStatusBadge from '../HealthStatusBadge';
import { ISSUE_TYPE_LABELS, type DashboardSummary } from '../types';

interface DashboardPriorityIssuesTableProps {
  summary: DashboardSummary | null;
  loading: boolean;
  canRunAll?: boolean;
}

export default function DashboardPriorityIssuesTable({
  summary,
  loading,
  canRunAll = false,
}: DashboardPriorityIssuesTableProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs print:border-line-strong/40">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Activity className="h-4 w-4 shrink-0 text-status-down" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-ink">
            Layanan Prioritas Bermasalah
          </h2>
          <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink-muted">
            {summary?.priority_issues.length ?? 0}
          </span>
        </div>
        <Link
          to="/services"
          className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:text-brand-hover hover:underline sm:min-h-9 print:hidden"
        >
          <span>Lihat semua katalog</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {summary && summary.priority_issues.length > 0 && (
        <p className="border-b border-line bg-surface-subtle/50 px-4 py-1.5 text-[11px] text-ink-muted lg:hidden print:hidden">
          Geser tabel ke samping untuk melihat semua kolom.
        </p>
      )}

      <div className="overflow-x-auto print:overflow-visible">
        <table className="min-w-full divide-y divide-line text-left text-sm print:w-full print:table-fixed">
          <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-3">
                Layanan
              </th>
              <th scope="col" className="px-4 py-3">
                OPD
              </th>
              <th scope="col" className="px-4 py-3">
                Status &amp; Latensi
              </th>
              <th scope="col" className="px-4 py-3">
                Temuan / Detail
              </th>
              <th scope="col" className="px-4 py-3">
                Waktu Pengamatan
              </th>
              <th scope="col" className="px-4 py-3 text-right print:hidden">
                Tindakan
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading && !summary ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-muted">
                  <span className="inline-flex items-center gap-2">
                    <Loader2
                      className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    Memuat daftar layanan prioritas bermasalah...
                  </span>
                </td>
              </tr>
            ) : !summary || summary.priority_issues.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-muted">
                  {summary && summary.total_active_services === 0 ? (
                    <div className="mx-auto max-w-md space-y-1">
                      <p className="font-medium text-ink">
                        Belum ada layanan aktif yang terdaftar.
                      </p>
                      <p className="text-xs text-ink-muted">
                        Tambahkan layanan baru melalui menu Katalog Layanan untuk mulai memantau
                        ketersediaan dan kesehatan aplikasi.
                      </p>
                    </div>
                  ) : summary && summary.status_counts.unchecked === summary.total_active_services ? (
                    <div className="mx-auto max-w-md space-y-1">
                      <p className="font-medium text-ink">Belum ada hasil pengecekan layanan.</p>
                      <p className="text-xs text-ink-muted">
                        {canRunAll
                          ? 'Jalankan tombol "Jalankan Cek Semua" di atas atau buka salah satu layanan di katalog untuk memulai pemantauan.'
                          : 'Buka salah satu layanan di Katalog Layanan untuk menjalankan pengecekan manual atau tunggu jadwal pemantauan otomatis.'}
                      </p>
                    </div>
                  ) : (
                    <div className="mx-auto max-w-md space-y-1">
                      <p className="font-medium text-ink">
                        Seluruh layanan terpantau tanpa temuan prioritas.
                      </p>
                      <p className="text-xs text-ink-muted">
                        Tidak ada layanan berstatus DOWN, SSL kritis, atau anomali konten saat ini.
                      </p>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              summary.priority_issues.map((issue) => (
                <tr
                  key={issue.service_id}
                  className="transition-colors duration-150 hover:bg-surface-subtle/60"
                >
                  <td className="max-w-xs px-4 py-3.5">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          to={`/services/${issue.service_id}`}
                          className="break-words font-semibold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                        >
                          {issue.service_name}
                        </Link>
                        {issue.acronym && (
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                            {issue.acronym}
                          </span>
                        )}
                      </div>
                      {issue.url && (
                        <p className="truncate font-mono text-xs text-ink-muted print:whitespace-normal print:break-all">
                          {issue.url}
                        </p>
                      )}
                    </div>
                  </td>
                  <td className="max-w-xs break-words px-4 py-3.5 text-ink print:whitespace-normal print:break-words">
                    {issue.opd_name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <HealthStatusBadge
                      status={issue.last_health_status}
                      latencyMs={issue.latency_ms}
                    />
                    {issue.http_status_code !== null && (
                      <p className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
                        HTTP {issue.http_status_code}
                      </p>
                    )}
                  </td>
                  <td className="max-w-sm px-4 py-3.5">
                    <div className="flex flex-wrap gap-1.5">
                      {issue.issue_types.map((t) => (
                        <span
                          key={t}
                          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                            t === 'anomaly'
                              ? 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border'
                              : t === 'down' || t === 'ssl_expired'
                                ? 'bg-status-down-bg text-status-down ring-status-down-border'
                                : 'bg-status-warn-bg text-status-warn ring-status-warn-border'
                          }`}
                        >
                          {ISSUE_TYPE_LABELS[t] ?? t}
                        </span>
                      ))}
                      {issue.ssl_days_remaining !== null && issue.ssl_days_remaining < 30 && (
                        <span className="rounded bg-status-error-bg px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-status-error ring-1 ring-inset ring-status-error-border">
                          SSL: {issue.ssl_days_remaining} hari
                        </span>
                      )}
                    </div>
                    {issue.anomaly_flags.length > 0 && (
                      <p className="mt-1.5 flex items-center gap-1 truncate text-xs font-medium text-status-anomaly print:whitespace-normal print:break-words">
                        <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate print:whitespace-normal print:break-words">
                          Kata kunci: {issue.anomaly_flags.join(', ')}
                        </span>
                      </p>
                    )}
                    {issue.error_message && (
                      <p
                        className="mt-1 truncate text-xs text-ink-muted print:whitespace-normal print:break-words"
                        title={issue.error_message}
                      >
                        {issue.error_message}
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs tabular-nums text-ink-muted">
                    {formatDateTimeWIB(issue.checked_at)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right print:hidden">
                    <Link
                      to={`/services/${issue.service_id}`}
                      className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink active:bg-brand-soft sm:min-h-9"
                    >
                      Detail
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
