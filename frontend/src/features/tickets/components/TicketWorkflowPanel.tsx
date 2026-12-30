import {
  CheckCircle2,
  Clock,
  FolderClosed,
  Loader2,
  Lock,
  MessageSquarePlus,
  Play,
  Send,
} from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/format-date';
import { HYGIENE_ISSUE_LABELS } from '../../hygiene/types';
import { TicketCategoryBadge } from '../TicketBadges';
import {
  TICKET_SOURCE_LABELS,
  TICKET_STATUS_LABELS,
  type TicketDetail,
  type TicketStatus,
} from '../types';

interface TicketWorkflowPanelProps {
  ticket: TicketDetail;
  isCSIRT: boolean;
  isClosed: boolean;
  canActOnTicket: boolean;
  canCloseTicket: boolean;
  canComment: boolean;
  statusNote: string;
  actionBusy: boolean;
  commentNote: string;
  commentBusy: boolean;
  onStatusNoteChange: (value: string) => void;
  onStatusTransition: (nextStatus: TicketStatus) => void;
  onCommentNoteChange: (value: string) => void;
  onAddComment: (e: React.FormEvent) => void;
}

export default function TicketWorkflowPanel({
  ticket,
  isCSIRT,
  isClosed,
  canActOnTicket,
  canCloseTicket,
  canComment,
  statusNote,
  actionBusy,
  commentNote,
  commentBusy,
  onStatusNoteChange,
  onStatusTransition,
  onCommentNoteChange,
  onAddComment,
}: TicketWorkflowPanelProps) {
  return (
    <>
      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <h2 className="font-display text-sm font-bold text-ink">Deskripsi Temuan</h2>
          <div className="flex flex-wrap items-center gap-2">
            <TicketCategoryBadge category={ticket.category} />
            <span className="rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-line">
              {TICKET_SOURCE_LABELS[ticket.source]}
            </span>
            {ticket.hygiene_issue_type && (
              <span className="rounded-md bg-status-warn-bg px-2 py-0.5 text-[11px] font-semibold text-status-warn ring-1 ring-inset ring-status-warn-border">
                Isu: {HYGIENE_ISSUE_LABELS[ticket.hygiene_issue_type]}
              </span>
            )}
          </div>
        </div>

        <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">
          {ticket.description.trim() !== '' ? (
            ticket.description
          ) : (
            <span className="italic text-ink-muted">Tidak ada deskripsi tambahan.</span>
          )}
        </div>

        {ticket.resolution_note && (
          <div className="mt-4 rounded-xl border border-status-up-border bg-status-up-bg p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-status-up">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Catatan Penyelesaian / Bukti Perbaikan
            </p>
            <p className="mt-1.5 whitespace-pre-line text-sm text-ink">{ticket.resolution_note}</p>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
          <Play className="h-4 w-4 text-brand" aria-hidden="true" />
          Alur Status Tiket
        </h2>

        <div className="mt-4 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
          {(['open', 'in_progress', 'resolved', 'closed'] as TicketStatus[]).map((step, idx) => {
            const order = ['open', 'in_progress', 'resolved', 'closed'];
            const curIdx = order.indexOf(ticket.status);
            const done = idx < curIdx;
            const active = idx === curIdx;
            return (
              <div
                key={step}
                aria-current={active ? 'step' : undefined}
                className={`rounded-lg border px-2 py-2 font-semibold ${
                  active
                    ? 'border-brand bg-brand-soft text-brand-ink'
                    : done
                      ? 'border-status-up-border bg-status-up-bg text-status-up'
                      : 'border-line bg-surface-subtle text-ink-muted'
                }`}
              >
                {idx + 1}. {TICKET_STATUS_LABELS[step]}
              </div>
            );
          })}
        </div>

        {isClosed ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-muted">
            <Lock className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>
              Tiket ini telah berstatus <strong className="text-ink">Closed</strong> pada{' '}
              <span className="font-mono tabular-nums">{formatDateTimeWIB(ticket.closed_at)}</span>{' '}
              dan bersifat arsip baca-saja.
            </span>
          </div>
        ) : !canActOnTicket ? (
          <div className="mt-4 rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-muted">
            {isCSIRT
              ? 'Tiket ini belum dieskalasi ke BEKASIKAB-CSIRT dan bukan kategori anomali konten. Tim CSIRT hanya memiliki akses baca pada tiket ini.'
              : 'Anda tidak memiliki hak untuk mengubah status tiket ini.'}
          </div>
        ) : ticket.status === 'resolved' && !canCloseTicket ? (
          <div className="mt-4 rounded-lg border border-status-up-border bg-status-up-bg p-3 text-xs text-status-up">
            Tiket berstatus <strong>Resolved</strong>. Penutupan akhir (<strong>Closed</strong>)
            dilakukan oleh Admin Diskominfosantik atau Tim BEKASIKAB-CSIRT setelah verifikasi.
          </div>
        ) : (
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            <div>
              <label htmlFor="status-action-note" className="block text-xs font-semibold text-ink">
                {ticket.status === 'in_progress' ? (
                  <>
                    Catatan Bukti Perbaikan / Penyelesaian{' '}
                    <span className="text-status-down">* (Wajib untuk Resolved)</span>
                  </>
                ) : (
                  'Catatan Transisi Status (Opsional)'
                )}
              </label>
              <textarea
                id="status-action-note"
                rows={2}
                value={statusNote}
                onChange={(e) => onStatusNoteChange(e.target.value)}
                placeholder={
                  ticket.status === 'open'
                    ? 'Contoh: Tim teknis mulai menelusuri gangguan layanan...'
                    : ticket.status === 'in_progress'
                      ? 'Contoh: Sertifikat SSL diperbarui, uji HTTPS normal (HTTP 200)...'
                      : 'Contoh: Diverifikasi layanan berjalan normal, tiket ditutup.'
                }
                className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ticket.status === 'open' && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => onStatusTransition('in_progress')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-status-warn px-4 py-2 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50 sm:min-h-10"
                >
                  {actionBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <Clock className="h-4 w-4" aria-hidden="true" />
                  )}
                  Mulai Tindak Lanjut (In Progress)
                </button>
              )}

              {ticket.status === 'in_progress' && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => onStatusTransition('resolved')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-status-up px-4 py-2 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50 sm:min-h-10"
                >
                  {actionBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  Tandai Selesai (Resolved)
                </button>
              )}

              {ticket.status === 'resolved' && canCloseTicket && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => onStatusTransition('closed')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-sidebar px-4 py-2 text-sm font-semibold text-sidebar-ink-active transition-colors duration-150 hover:bg-sidebar-hover disabled:opacity-50 sm:min-h-10"
                >
                  {actionBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <FolderClosed className="h-4 w-4" aria-hidden="true" />
                  )}
                  Tutup Tiket (Closed)
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {canComment && (
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
            <MessageSquarePlus className="h-4 w-4 text-brand" aria-hidden="true" />
            Tambah Catatan Tindak Lanjut / Bukti Perbaikan
          </h2>
          <form onSubmit={onAddComment} className="mt-3 space-y-3">
            <div>
              <label htmlFor="ticket-comment-note" className="mb-1.5 block text-xs font-semibold text-ink">
                Isi Catatan
              </label>
              <textarea
                id="ticket-comment-note"
                rows={3}
                required
                maxLength={2000}
                value={commentNote}
                onChange={(e) => onCommentNoteChange(e.target.value)}
                placeholder="Tulis perkembangan penanganan, hasil koordinasi OPD, atau tautan bukti perbaikan..."
                className="w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={commentBusy || !commentNote.trim()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-50 sm:min-h-10"
              >
                {commentBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                Kirim Catatan
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
