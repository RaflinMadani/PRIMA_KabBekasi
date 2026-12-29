import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import type { DashboardSummary } from '../types';

interface TelemetryMetricProps {
  label: string;
  value: number;
  sublabel: string;
  dotClass: string;
  valueClass?: string;
  to?: string;
}

function TelemetryMetric({
  label,
  value,
  sublabel,
  dotClass,
  valueClass = 'text-ink',
  to,
}: TelemetryMetricProps) {
  const content = (
    <div className="flex h-full flex-col justify-between px-4 py-3.5 transition-colors duration-150">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
          <span className="text-xs font-semibold text-ink-muted transition-colors duration-150 group-hover:text-brand-ink group-focus-visible:text-brand-ink">
            {label}
          </span>
        </div>
        {to && (
          <ArrowRight
            className="h-3.5 w-3.5 shrink-0 text-ink-muted/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-ink group-focus-visible:text-brand-ink print:hidden"
            aria-hidden="true"
          />
        )}
      </div>
      <p className={`mt-2 font-display text-2xl font-bold tabular-nums leading-none ${valueClass}`}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-ink-muted">{sublabel}</p>
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="group block bg-surface transition-colors duration-150 hover:bg-brand-soft/60 active:bg-brand-soft focus-visible:relative focus-visible:z-10 focus-visible:bg-brand-soft/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand print:bg-white"
      >
        {content}
      </Link>
    );
  }

  return <div className="bg-surface print:bg-white">{content}</div>;
}

interface DashboardTelemetryPanelProps {
  summary: DashboardSummary | null;
}

export default function DashboardTelemetryPanel({ summary }: DashboardTelemetryPanelProps) {
  const upCount = summary?.status_counts.up ?? 0;
  const degradedCount = summary?.status_counts.degraded ?? 0;
  const downCount = summary?.status_counts.down ?? 0;
  const errorCount = summary?.status_counts.error ?? 0;
  const downAndErrorCount = downCount + errorCount;
  const anomalyStatusCount = summary?.status_counts.anomaly ?? 0;
  const uncheckedCount = summary?.status_counts.unchecked ?? 0;
  const statusTotal = upCount + degradedCount + downAndErrorCount + anomalyStatusCount + uncheckedCount;

  return (
    <article className="overflow-hidden rounded-xl border border-line bg-surface lg:col-span-8 print:border-line-strong/40">
      <div className="px-5 pt-5 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-3">
            <Link
              to="/services"
              className="font-display text-3xl font-extrabold tabular-nums tracking-tight text-ink transition-colors duration-150 hover:text-brand-ink"
            >
              {summary?.total_active_services ?? 0}
            </Link>
            <div>
              <p className="text-sm font-semibold text-ink">Layanan Aktif</p>
              <p className="text-xs tabular-nums text-ink-muted">
                {summary?.monitorable_services ?? 0} layanan dapat dipantau otomatis
              </p>
            </div>
          </div>

          <Link
            to="/services"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-brand-ink transition-colors duration-150 hover:text-brand-hover hover:underline sm:min-h-9 print:hidden"
          >
            Buka katalog layanan
          </Link>
        </div>

        <div
          role="img"
          aria-label={`Distribusi status pemantauan: ${upCount} UP, ${degradedCount} lambat, ${downAndErrorCount} DOWN atau error, ${anomalyStatusCount} anomali, ${uncheckedCount} belum dicek`}
          className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle"
        >
          {statusTotal > 0 && (
            <>
              {upCount > 0 && (
                <div
                  className="h-full bg-status-up"
                  style={{ width: `${(upCount / statusTotal) * 100}%` }}
                />
              )}
              {degradedCount > 0 && (
                <div
                  className="h-full bg-status-warn"
                  style={{ width: `${(degradedCount / statusTotal) * 100}%` }}
                />
              )}
              {downAndErrorCount > 0 && (
                <div
                  className="h-full bg-status-down"
                  style={{ width: `${(downAndErrorCount / statusTotal) * 100}%` }}
                />
              )}
              {anomalyStatusCount > 0 && (
                <div
                  className="h-full bg-status-anomaly"
                  style={{ width: `${(anomalyStatusCount / statusTotal) * 100}%` }}
                />
              )}
              {uncheckedCount > 0 && (
                <div
                  className="h-full bg-line-strong/60"
                  style={{ width: `${(uncheckedCount / statusTotal) * 100}%` }}
                />
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3">
        <TelemetryMetric
          label="UP"
          value={upCount}
          sublabel="Respons normal"
          dotClass="bg-status-up"
          valueClass={upCount > 0 ? 'text-status-up' : 'text-ink'}
          to="/services?health_status=up"
        />
        <TelemetryMetric
          label="Lambat"
          value={degradedCount}
          sublabel="Respons lambat"
          dotClass="bg-status-warn"
          valueClass={degradedCount > 0 ? 'text-status-warn' : 'text-ink'}
          to="/services?health_status=degraded"
        />
        <TelemetryMetric
          label="DOWN"
          value={downAndErrorCount}
          sublabel={
            errorCount > 0 ? `${downCount} mati, ${errorCount} error` : 'Tidak dapat diakses'
          }
          dotClass="bg-status-down"
          valueClass={downAndErrorCount > 0 ? 'text-status-down' : 'text-ink'}
          to="/services?health_status=down_or_error"
        />
        <TelemetryMetric
          label="Belum Dicek"
          value={uncheckedCount}
          sublabel="Menunggu pengecekan"
          dotClass="bg-ink-muted"
          to="/services?health_status=unchecked"
        />
        <TelemetryMetric
          label="SSL Kritis"
          value={summary?.ssl_critical_count ?? 0}
          sublabel={
            summary && summary.ssl_expired_count > 0
              ? `${summary.ssl_expired_count} kedaluwarsa`
              : 'Masa aktif < 30 hari'
          }
          dotClass="bg-status-error"
          valueClass={(summary?.ssl_critical_count ?? 0) > 0 ? 'text-status-error' : 'text-ink'}
          to="/services?health_status=ssl_critical"
        />
        <TelemetryMetric
          label="Anomali Konten"
          value={summary?.anomaly_count ?? 0}
          sublabel="Judol / Defacement"
          dotClass="bg-status-anomaly"
          valueClass={(summary?.anomaly_count ?? 0) > 0 ? 'text-status-anomaly' : 'text-ink'}
          to="/services?health_status=anomaly"
        />
      </div>
    </article>
  );
}
