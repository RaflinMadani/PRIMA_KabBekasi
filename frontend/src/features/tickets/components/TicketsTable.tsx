import { ChevronLeft, ChevronRight, Eye, Loader2 } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTimeWIB } from '../../../lib/format-date';
import {
  EscalationBadge,
  TicketCategoryBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
} from '../TicketBadges';
import { TICKET_SOURCE_LABELS, type TicketItem, type TicketListMeta } from '../types';

interface TicketsTableProps {
  items: TicketItem[];
  meta: TicketListMeta | null;
  page: number;
  loading: boolean;
  fetching: boolean;
  hasActiveFilter: boolean;
  onPageChange: (nextPage: number) => void;
}

export default function TicketsTable({
  items,
  meta,
  page,
  loading,
  fetching,
  hasActiveFilter,
  onPageChange,
}: TicketsTableProps) {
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
              <th scope="col" className="px-4 py-3">Kode &amp; Sumber</th>
              <th scope="col" className="px-4 py-3">Judul &amp; Layanan</th>
              <th scope="col" className="px-4 py-3">Kategori &amp; Prioritas</th>
              <th scope="col" className="px-4 py-3">Status &amp; Eskalasi</th>
              <th scope="col" className="px-4 py-3">Penanggung Jawab</th>
              <th scope="col" className="px-4 py-3">Dibuat</th>
              <th scope="col" className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-ink-muted">
                  <span className="inline-flex items-center gap-2">
                    <Loader2
                      className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    Memuat daftar tiket...
                  </span>
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-ink-muted">
                  {hasActiveFilter
                    ? 'Tidak ada tiket yang cocok dengan filter saat ini. Reset filter untuk melihat seluruh tiket.'
                    : 'Belum ada tiket tercatat. Klik "Buat Tiket Baru" untuk membuka tindak lanjut pertama.'}
                </td>
              </tr>
            ) : (
              items.map((ticket) => (
                <tr
                  key={ticket.id}
                  className="transition-colors duration-150 hover:bg-surface-subtle/60"
                >
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <Link
                      to={`/tickets/${ticket.id}`}
                      className="font-mono text-xs font-bold text-brand-ink hover:text-brand-hover hover:underline"
                    >
                      {ticket.ticket_code}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {TICKET_SOURCE_LABELS[ticket.source]}
                    </p>
                  </td>
                  <td className="max-w-sm break-words px-4 py-3.5">
                    <div className="flex flex-col gap-0.5">
                      <Link
                        to={`/tickets/${ticket.id}`}
                        className="break-words font-semibold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
                      >
                        {ticket.title}
                      </Link>
                      <p className="text-xs text-ink-muted">
                        <Link
                          to={`/services/${ticket.service_id}`}
                          className="font-medium text-ink hover:text-brand-ink hover:underline"
                        >
                          {ticket.service_name}
                        </Link>
                        <span className="mx-1 text-line-strong">·</span>
                        <span>{ticket.opd_name}</span>
                      </p>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <div className="flex flex-col items-start gap-1.5">
                      <TicketCategoryBadge category={ticket.category} />
                      <TicketPriorityBadge priority={ticket.priority} />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <div className="flex flex-col items-start gap-1.5">
                      <TicketStatusBadge status={ticket.status} />
                      <EscalationBadge target={ticket.escalation_target} />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-ink">
                    {ticket.assignee_name ? (
                      <span className="font-semibold text-ink">{ticket.assignee_name}</span>
                    ) : (
                      <span className="italic text-ink-muted">Belum ditugaskan</span>
                    )}
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Pelapor: {ticket.reporter_name}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs tabular-nums text-ink-muted">
                    {formatDateTimeWIB(ticket.created_at)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    <Link
                      to={`/tickets/${ticket.id}`}
                      className="inline-flex min-h-11 items-center gap-1 rounded-md border border-line-strong bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors duration-150 hover:border-brand hover:bg-brand-soft hover:text-brand-ink sm:min-h-8"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Detail
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle/60 px-4 py-3 text-xs text-ink-muted">
        <p className="tabular-nums">
          Halaman <span className="font-mono font-semibold text-ink">{meta?.page ?? 1}</span> dari{' '}
          <span className="font-mono font-semibold text-ink">
            {Math.max(meta?.total_pages ?? 1, 1)}
          </span>{' '}
          (<span className="font-mono">{meta?.total ?? 0}</span> tiket)
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1 || fetching}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-40 sm:min-h-9"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={!meta || meta.total_pages === 0 || page >= meta.total_pages || fetching}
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
