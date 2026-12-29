import { Activity, Info, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB } from '../../../lib/format-date';
import HealthStatusBadge from '../../monitoring/HealthStatusBadge';
import type { HealthCheckRecord } from '../../monitoring/types';
import {
  ACCESS_SCOPE_LABELS,
  CATEGORY_LABELS,
  LIFECYCLE_LABELS,
  OWNERSHIP_LABELS,
  SOURCE_LABELS,
  type ServiceItem,
} from '../types';

interface ServiceDetailInfoGridProps {
  service: ServiceItem;
  latest: HealthCheckRecord | null;
  sslDays: number | null;
}

export default function ServiceDetailInfoGrid({
  service,
  latest,
  sslDays,
}: ServiceDetailInfoGridProps) {
  const sslStatusTone =
    sslDays === null
      ? 'text-ink-muted'
      : sslDays < 0
        ? 'text-status-down'
        : sslDays < 30
          ? 'text-status-error'
          : 'text-status-up';

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
          <Activity className="h-4 w-4 text-brand" aria-hidden="true" /> Status Kesehatan Terakhir
        </h2>
        <dl className="mt-4 divide-y divide-line text-sm">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Status</dt>
            <dd>
              <HealthStatusBadge status={service.last_health_status} showLatency={false} />
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">HTTP Status</dt>
            <dd className="font-mono font-semibold tabular-nums text-ink">
              {latest?.http_status_code ?? service.last_http_status ?? '-'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Latensi</dt>
            <dd className="font-mono font-semibold tabular-nums text-ink">
              {service.last_latency_ms !== null ? `${service.last_latency_ms} ms` : '-'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="shrink-0 text-ink-muted">Judul Halaman</dt>
            <dd className="truncate text-right font-medium text-ink" title={latest?.page_title ?? ''}>
              {latest?.page_title ?? '-'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="shrink-0 text-ink-muted">URL Akhir</dt>
            <dd
              className="truncate text-right font-mono text-xs text-ink-muted"
              title={latest?.final_url ?? ''}
            >
              {latest?.final_url ?? '-'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Waktu Pengamatan</dt>
            <dd className="text-right font-mono text-xs font-medium tabular-nums text-ink">
              {formatDateTimeWIB(service.last_checked_at)}
            </dd>
          </div>
        </dl>
        {latest?.error_message && (
          <div className="mt-3 rounded-lg bg-status-down-bg p-3 text-xs text-status-down ring-1 ring-inset ring-status-down-border">
            <span className="font-semibold">Error: </span>
            {latest.error_message}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
          <Lock className="h-4 w-4 text-brand" aria-hidden="true" /> Sertifikat TLS / SSL
        </h2>

        {latest?.ssl_expires_at || sslDays !== null ? (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2.5 rounded-lg border border-line bg-surface-subtle p-3">
              {sslDays !== null && sslDays < 30 ? (
                <ShieldAlert className={`h-5 w-5 shrink-0 ${sslStatusTone}`} aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-5 w-5 shrink-0 text-status-up" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${sslStatusTone}`}>
                  {sslDays === null
                    ? 'Informasi SSL tersedia'
                    : sslDays < 0
                      ? `Kedaluwarsa (${Math.abs(sslDays)} hari lalu)`
                      : sslDays < 30
                        ? `Kritis: sisa ${sslDays} hari`
                        : `Aktif: sisa ${sslDays} hari`}
                </p>
                <p className="truncate text-xs text-ink-muted">
                  Penerbit: {latest?.ssl_issuer ?? 'Tidak tercatat'}
                </p>
              </div>
            </div>

            <dl className="divide-y divide-line text-sm">
              <div className="flex items-start justify-between gap-3 py-2.5">
                <dt className="text-ink-muted">Penerbit (Issuer)</dt>
                <dd className="text-right font-medium text-ink">{latest?.ssl_issuer ?? '-'}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Berlaku Hingga</dt>
                <dd className="font-mono text-xs font-medium text-ink">
                  {formatDateWIB(latest?.ssl_expires_at)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Sisa Masa Aktif</dt>
                <dd className={`font-mono font-semibold tabular-nums ${sslStatusTone}`}>
                  {sslDays !== null ? `${sslDays} hari` : '-'}
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-line bg-surface-subtle/60 p-4 text-xs leading-relaxed text-ink-muted">
            {service.url?.toLowerCase().startsWith('http://')
              ? 'Layanan memakai protokol HTTP (tanpa enkripsi TLS/SSL).'
              : 'Belum ada data sertifikat TLS/SSL. Jalankan "Cek Sekarang" untuk memeriksa sertifikat HTTPS.'}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
          <Info className="h-4 w-4 text-brand" aria-hidden="true" /> Metadata Layanan
        </h2>
        <dl className="mt-4 divide-y divide-line text-sm">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Kategori</dt>
            <dd className="font-medium text-ink">{CATEGORY_LABELS[service.category]}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Kepemilikan</dt>
            <dd className="font-medium text-ink">{OWNERSHIP_LABELS[service.ownership]}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Lingkup Akses</dt>
            <dd className="font-medium text-ink">{ACCESS_SCOPE_LABELS[service.access_scope]}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Siklus Hidup</dt>
            <dd className="font-medium text-ink">{LIFECYCLE_LABELS[service.lifecycle_status]}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Sumber &amp; Tahun</dt>
            <dd className="font-medium text-ink">
              {SOURCE_LABELS[service.catalog_source]}
              {service.release_year ? (
                <span className="font-mono"> ({service.release_year})</span>
              ) : (
                ''
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Monitoring Otomatis</dt>
            <dd className="font-medium text-ink">
              {service.monitoring_enabled ? 'Aktif' : 'Nonaktif'}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3 py-2.5">
            <dt className="text-ink-muted">PIC</dt>
            <dd className="text-right font-medium text-ink">
              {service.pic_name ? (
                <>
                  <p>{service.pic_name}</p>
                  {service.pic_contact && (
                    <p className="text-xs font-normal text-ink-muted">{service.pic_contact}</p>
                  )}
                </>
              ) : (
                <span className="font-medium text-status-warn">Kosong</span>
              )}
            </dd>
          </div>
        </dl>
        {service.description && (
          <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
            {service.description}
          </p>
        )}
      </section>
    </div>
  );
}
