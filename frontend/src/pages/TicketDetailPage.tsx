import { ArrowLeft, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import TicketAuditTimeline from '../features/tickets/components/TicketAuditTimeline';
import TicketDetailSidebar from '../features/tickets/components/TicketDetailSidebar';
import TicketWorkflowPanel from '../features/tickets/components/TicketWorkflowPanel';
import {
  useAddTicketCommentMutation,
  useTicketAssigneesQuery,
  useTicketDetailQuery,
  useUpdateTicketStatusMutation,
} from '../features/tickets/queries';
import {
  EscalationBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
} from '../features/tickets/TicketBadges';
import {
  TICKET_STATUS_LABELS,
  type TicketPriority,
  type TicketStatus,
} from '../features/tickets/types';
import { ApiError } from '../lib/api-client';

export default function TicketDetailPage() {
  const { id } = useParams();
  const ticketId = Number(id);
  const isValidId = Number.isInteger(ticketId) && ticketId > 0;
  const { user } = useAuth();
  const { showToast } = useToast();

  const [actionError, setActionError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [showEscalateBox, setShowEscalateBox] = useState(false);
  const [escalateNote, setEscalateNote] = useState('');

  const [editPriority, setEditPriority] = useState<TicketPriority>('medium');
  const [editAssigneeId, setEditAssigneeId] = useState<string>('');
  const [commentNote, setCommentNote] = useState('');

  const canFetchAssignees = user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';
  const ticketQuery = useTicketDetailQuery(ticketId);
  const assigneesQuery = useTicketAssigneesQuery(canFetchAssignees);
  const updateStatusMutation = useUpdateTicketStatusMutation(ticketId);
  const addCommentMutation = useAddTicketCommentMutation(ticketId);

  const ticket = ticketQuery.data ?? null;
  const assignees = assigneesQuery.data ?? [];

  useEffect(() => {
    if (!ticket) return;
    setEditPriority(ticket.priority);
    setEditAssigneeId(ticket.assignee_id ? String(ticket.assignee_id) : '');
  }, [ticket]);

  if (!isValidId) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          to="/tickets"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand-ink hover:text-brand-hover hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Kembali ke Daftar Tiket
        </Link>
        <div
          role="alert"
          className="rounded-xl border border-status-down-border bg-status-down-bg p-6 text-sm font-medium text-status-down"
        >
          ID tiket tidak valid.
        </div>
      </div>
    );
  }

  if (ticketQuery.isPending) {
    return (
      <div
        role="status"
        className="mx-auto flex max-w-6xl items-center justify-center py-20 text-sm text-ink-muted"
      >
        <Loader2
          className="mr-2 h-5 w-5 animate-spin text-brand motion-reduce:animate-none"
          aria-hidden="true"
        />
        Memuat detail tiket...
      </div>
    );
  }

  const queryError =
    ticketQuery.error instanceof ApiError
      ? ticketQuery.error.message
      : ticketQuery.isError
        ? 'Gagal memuat detail tiket.'
        : null;

  if (!ticket) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          to="/tickets"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand-ink hover:text-brand-hover hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Kembali ke Daftar Tiket
        </Link>
        <div
          role="alert"
          className="rounded-xl border border-status-down-border bg-status-down-bg p-6 text-sm font-medium text-status-down"
        >
          {queryError ?? 'Tiket tidak ditemukan.'}
        </div>
      </div>
    );
  }

  const isAdmin = user?.role === 'admin_kominfo';
  const isCSIRT = user?.role === 'tim_csirt';
  const isOperator = user?.role === 'operator_opd';
  const isCSIRTManaged = ticket.escalated_csirt || ticket.category === 'content_anomaly';
  const isOwnOPD =
    isOperator &&
    !!user?.opd_name &&
    user.opd_name.trim().toLowerCase() === ticket.opd_name.trim().toLowerCase();

  const canActOnTicket = isAdmin || (isCSIRT && isCSIRTManaged) || isOwnOPD;
  const canCloseTicket = isAdmin || (isCSIRT && isCSIRTManaged);
  const canEscalateToCSIRT =
    (isAdmin || (isCSIRT && isCSIRTManaged)) &&
    !ticket.escalated_csirt &&
    (ticket.status === 'open' || ticket.status === 'in_progress');
  const canEditMeta = (isAdmin || (isCSIRT && isCSIRTManaged)) && ticket.status !== 'closed';
  const isClosed = ticket.status === 'closed';
  const error = actionError ?? queryError;

  function showSuccess(msg: string) {
    setActionError(null);
    showToast(msg, 'success');
  }

  async function handleStatusTransition(nextStatus: TicketStatus) {
    if (!ticket) return;
    if (nextStatus === 'resolved' && !statusNote.trim()) {
      setActionError('Catatan penyelesaian / bukti perbaikan wajib diisi sebelum menandai Resolved.');
      return;
    }

    setActionError(null);
    try {
      await updateStatusMutation.mutateAsync({
        status: nextStatus,
        note: statusNote.trim(),
      });
      setStatusNote('');
      showSuccess(`Status tiket berhasil diubah ke ${TICKET_STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Gagal memperbarui status tiket.');
    }
  }

  async function handleEscalateCSIRT(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket) return;
    if (!escalateNote.trim()) {
      setActionError('Catatan alasan eskalasi wajib diisi saat mengeskalasi ke BEKASIKAB-CSIRT.');
      return;
    }

    setActionError(null);
    try {
      await updateStatusMutation.mutateAsync({
        escalate_csirt: true,
        note: escalateNote.trim(),
      });
      setEscalateNote('');
      setShowEscalateBox(false);
      showSuccess('Tiket berhasil dieskalasi ke BEKASIKAB-CSIRT.');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Gagal mengeskalasi tiket ke BEKASIKAB-CSIRT.',
      );
    }
  }

  async function handleUpdateMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket) return;

    const priorityChanged = editPriority !== ticket.priority;
    const currentAssigneeStr = ticket.assignee_id ? String(ticket.assignee_id) : '';
    const assigneeChanged = editAssigneeId !== currentAssigneeStr;

    if (!priorityChanged && !assigneeChanged) return;

    setActionError(null);
    try {
      await updateStatusMutation.mutateAsync({
        priority: priorityChanged ? editPriority : undefined,
        assignee_id: assigneeChanged && editAssigneeId ? Number(editAssigneeId) : undefined,
        clear_assignee: assigneeChanged && !editAssigneeId,
      });
      showSuccess('Prioritas / penanggung jawab tiket berhasil diperbarui.');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Gagal memperbarui prioritas atau penanggung jawab.',
      );
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket || !commentNote.trim()) return;

    setActionError(null);
    try {
      await addCommentMutation.mutateAsync({ note: commentNote.trim() });
      setCommentNote('');
      showSuccess('Catatan tindak lanjut berhasil ditambahkan.');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Gagal menambahkan catatan tindak lanjut.');
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            to="/tickets"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-ink-muted transition-colors duration-150 hover:text-brand-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kembali ke Daftar Tiket
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-sidebar px-2.5 py-0.5 font-mono text-xs font-bold text-sidebar-ink-active">
              {ticket.ticket_code}
            </span>
            <TicketStatusBadge status={ticket.status} />
            <TicketPriorityBadge priority={ticket.priority} />
            <EscalationBadge target={ticket.escalation_target} />
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">{ticket.title}</h1>
          <p className="text-sm text-ink-muted">
            <Link
              to={`/services/${ticket.service_id}`}
              className="font-semibold text-brand-ink hover:text-brand-hover hover:underline"
            >
              {ticket.service_name}
            </Link>
            <span className="mx-1.5 text-line-strong">·</span>
            <span>{ticket.opd_name}</span>
          </p>
        </div>

        {canEscalateToCSIRT && (
          <button
            type="button"
            aria-expanded={showEscalateBox}
            onClick={() => setShowEscalateBox((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-status-anomaly px-4 py-2 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 sm:min-h-10"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            Eskalasi ke BEKASIKAB-CSIRT
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {showEscalateBox && canEscalateToCSIRT && (
        <section className="rounded-xl border border-status-anomaly-border bg-status-anomaly-bg p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-anomaly" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-sm font-bold text-status-anomaly">
                Konfirmasi Eskalasi ke BEKASIKAB-CSIRT
              </h2>
              <p className="mt-1 text-xs text-ink">
                Tiket akan diteruskan ke Tim BEKASIKAB-CSIRT untuk penanganan insiden keamanan.
              </p>
              <form onSubmit={(e) => void handleEscalateCSIRT(e)} className="mt-3 space-y-3">
                <div>
                  <label htmlFor="escalate-note" className="block text-xs font-semibold text-ink">
                    Catatan Alasan Eskalasi <span className="text-status-anomaly">*</span>
                  </label>
                  <textarea
                    id="escalate-note"
                    rows={3}
                    required
                    value={escalateNote}
                    onChange={(e) => setEscalateNote(e.target.value)}
                    placeholder="Contoh: Terdeteksi kata kunci judi online / defacement pada halaman depan, perlu isolasi dan forensik CSIRT..."
                    className="mt-1.5 w-full rounded-lg border border-status-anomaly-border bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-status-anomaly"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={updateStatusMutation.isPending}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-status-anomaly px-4 py-2 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50 sm:min-h-10"
                  >
                    {updateStatusMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    )}
                    Konfirmasi Eskalasi CSIRT
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEscalateBox(false)}
                    className="min-h-11 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle sm:min-h-10"
                  >
                    Batal
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <TicketWorkflowPanel
            ticket={ticket}
            isCSIRT={isCSIRT}
            isClosed={isClosed}
            canActOnTicket={canActOnTicket}
            canCloseTicket={canCloseTicket}
            statusNote={statusNote}
            actionBusy={updateStatusMutation.isPending}
            commentNote={commentNote}
            commentBusy={addCommentMutation.isPending}
            onStatusNoteChange={setStatusNote}
            onStatusTransition={(next) => void handleStatusTransition(next)}
            onCommentNoteChange={setCommentNote}
            onAddComment={(e) => void handleAddComment(e)}
          />
          <TicketAuditTimeline logs={ticket.logs} />
        </div>

        <TicketDetailSidebar
          ticket={ticket}
          canEditMeta={canEditMeta}
          assignees={assignees}
          editPriority={editPriority}
          editAssigneeId={editAssigneeId}
          metaBusy={updateStatusMutation.isPending}
          onEditPriorityChange={setEditPriority}
          onEditAssigneeChange={setEditAssigneeId}
          onUpdateMeta={(e) => void handleUpdateMeta(e)}
        />
      </div>
    </div>
  );
}
