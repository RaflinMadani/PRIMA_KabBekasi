import {
  Archive,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Loader2,
  Pencil,
  ShieldAlert,
} from 'lucide-react';
import { Link } from 'react-router';
import { toSafeExternalUrl } from '../../../lib/safe-url';
import HealthStatusBadge from '../../monitoring/HealthStatusBadge';
import {
  CATEGORY_LABELS,
  LIFECYCLE_LABELS,
  OWNERSHIP_LABELS,
  type PaginationMeta,
  type ServiceItem,
  type ServiceLifecycleStatus,
} from '../types';

const LIFECYCLE_BADGE: Record<ServiceLifecycleStatus, string> = {
  aktif: 'bg-status-up-bg text-status-up ring-status-up-border',
  perlu_evaluasi: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  kaji_konsolidasi: 'bg-brand-soft text-brand-ink ring-brand-border',
  diarsipkan: 'bg-surface-subtle text-ink-muted ring-line',
};

interface ServicesTableProps {
  items: ServiceItem[];
  meta: PaginationMeta;
  page: number;
  loading: boolean;
  archivingId: number | null;
  canMutate: (item: ServiceItem) => boolean;
  onEdit: (item: ServiceItem) => void;
  onArchive: (item: ServiceItem) => void;
  onPageChange: (nextPage: number) => void;
}

export default function ServicesTable({
  items,
  meta,
  page,
  loading,
  archivingId,
  canMutate,
  onEdit,
  onArchive,
  onPageChange,
}: ServicesTableProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
      {!loading && items.length > 0 && (
        <p className="border-b border-line bg-surface-subtle/50 px-4 py-1.5 text-[11px] text-ink-muted lg:hidden">
          Geser tabel ke samping untuk melihat semua kolom.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-line text-left text-sm">
          <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-3">Layanan</th>
              <th scope="col" className="px-4 py-3">OPD</th>
              <th scope="col" className="px-4 py-3">Kesehatan</th>
              <th scope="col" className="px-4 py-3">Kategori</th>
              <th scope="col" className="px-4 py-3">Kepemilikan</th>
              <th scope="col" className="px-4 py-3">Status</th>
              <th scope="col" className="px-4 py-3">PIC</th>
              <th scope="col" className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-sm text-ink-muted">
                  <span className="inline-flex items-center gap-2">
                    <Loader2
                      className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    Memuat data katalog layanan...
                  </span>
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-sm text-ink-muted">
                  <div className="mx-auto max-w-md space-y-1">
                    <p className="font-medium text-ink">
                      Tidak ada layanan yang cocok dengan filter saat ini.
                    </p>
                    <p className="text-xs text-ink-muted">
                      Ubah kata kunci pencarian atau longgarkan filter OPD dan status untuk melihat
                      daftar layanan lain.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr
                  key={item.id}
                  className="transition-colors duration-150 hover:bg-surface-subtle/60"
                >
                  <td className="max-w-xs px-4 py-3.5">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          to={`/services/${item.id}`}
                          className="break-words font-semibold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                        >
                          {item.name}
                        </Link>
                        {item.acronym && (
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                            {item.acronym}
                          </span>
                        )}
                      </div>
                      {item.url ? (
                        <div className="min-w-0">
                          {(() => {
                            const safeUrl = toSafeExternalUrl(item.url);
                            return safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
                              >
                                <span className="truncate">{item.url}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                              </a>
                            ) : (
                              <span className="inline-flex max-w-full truncate font-mono text-xs text-ink-muted">
                                {item.url}
                              </span>
                            );
                          })()}
                        </div>
                      ) : (
                        <p className="text-xs italic text-ink-muted">Tanpa URL</p>
                      )}
                    </div>
                  </td>
                  <td className="max-w-xs break-words px-4 py-3.5 text-ink">{item.opd_name}</td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <div className="flex flex-col gap-1">
                      <HealthStatusBadge
                        status={item.last_health_status}
                        latencyMs={item.last_latency_ms}
                      />
                      {item.last_ssl_days_remaining !== null && item.last_ssl_days_remaining < 30 && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-status-error">
                          <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                          SSL{' '}
                          {item.last_ssl_days_remaining < 0
                            ? 'kedaluwarsa'
                            : `${item.last_ssl_days_remaining} hari`}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-ink-muted">
                    {CATEGORY_LABELS[item.category]}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-ink-muted">
                    {OWNERSHIP_LABELS[item.ownership]}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${LIFECYCLE_BADGE[item.lifecycle_status]}`}
                    >
                      {LIFECYCLE_LABELS[item.lifecycle_status]}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-ink-muted">
                    {item.pic_name ? (
                      <>
                        <p className="font-semibold text-ink">{item.pic_name}</p>
                        {item.pic_contact && <p className="text-ink-muted">{item.pic_contact}</p>}
                      </>
                    ) : (
                      <span className="font-medium text-status-warn">Kosong</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        to={`/services/${item.id}`}
                        title="Detail & riwayat monitoring"
                        aria-label={`Detail ${item.name}`}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand-ink sm:min-h-9 sm:min-w-9"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      </Link>
                      {canMutate(item) && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            title="Edit layanan"
                            aria-label={`Edit ${item.name}`}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-brand-soft hover:text-brand-ink sm:min-h-9 sm:min-w-9"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {item.lifecycle_status !== 'diarsipkan' && (
                            <button
                              type="button"
                              disabled={archivingId === item.id}
                              onClick={() => onArchive(item)}
                              title="Arsipkan layanan"
                              aria-label={`Arsipkan ${item.name}`}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-status-down-bg hover:text-status-down disabled:opacity-50 sm:min-h-9 sm:min-w-9"
                            >
                              {archivingId === item.id ? (
                                <Loader2
                                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Archive className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </>
                      )}
                    </div>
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
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={meta.total_pages === 0 || page >= meta.total_pages || loading}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
          >
            Berikutnya
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
