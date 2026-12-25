import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderClosed,
  Globe,
  History,
  Info,
  Loader2,
  Lock,
  MessageSquarePlus,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../features/auth/AuthContext';
import { formatUserIdentity } from '../features/auth/types';
import { HYGIENE_ISSUE_LABELS } from '../features/hygiene/types';
import {
  addTicketComment,
  fetchTicketAssignees,
  fetchTicketById,
  updateTicketStatus,
} from '../features/tickets/api';
import {
  EscalationBadge,
  TicketCategoryBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
} from '../features/tickets/TicketBadges';
import {
  ESCALATION_TARGET_LABELS,
  TICKET_LOG_ACTION_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_SOURCE_LABELS,
  TICKET_STATUS_LABELS,
  type AssigneeOption,
  type TicketDetail,
  type TicketLogAction,
  type TicketPriority,
  type TicketStatus,
} from '../features/tickets/types';
import { ApiError } from '../lib/api-client';
import { formatDateTimeWIB } from '../lib/format-date';

const LOG_ICON_STYLE: Record<TicketLogAction, string> = {
  created: 'bg-brand-soft text-brand-ink ring-brand-border',
  status_changed: 'bg-status-up-bg text-status-up ring-status-up-border',
  escalated: 'bg-status-anomaly-bg text-status-anomaly ring-status-anomaly-border',
  assigned: 'bg-status-error-bg text-status-error ring-status-error-border',
  priority_changed: 'bg-status-warn-bg text-status-warn ring-status-warn-border',
  commented: 'bg-surface-subtle text-ink-muted ring-line',
};

export default function TicketDetailPage() {
  const { id } = useParams();
  const ticketId = Number(id);
  const { user } = useAuth();

  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // State aksi transisi status / eskalasi
  const [actionBusy, setActionBusy] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [showEscalateBox, setShowEscalateBox] = useState(false);
  const [escalateNote, setEscalateNote] = useState('');

  // State pengaturan prioritas & assignee
  const [editPriority, setEditPriority] = useState<TicketPriority>('medium');
  const [editAssigneeId, setEditAssigneeId] = useState<string>('');
  const [metaBusy, setMetaBusy] = useState(false);

  // State catatan tindak lanjut (comment)
  const [commentNote, setCommentNote] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  const loadTicket = useCallback(
    async (signal?: AbortSignal) => {
      if (!Number.isInteger(ticketId) || ticketId <= 0) {
        setError('ID tiket tidak valid.');
        setLoading(false);
        return;
      }
      try {
        const res = await fetchTicketById(ticketId, signal);
        setTicket(res.data);
        setEditPriority(res.data.priority);
        setEditAssigneeId(res.data.assignee_id ? String(res.data.assignee_id) : '');
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat detail tiket.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [ticketId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void loadTicket(controller.signal);
    return () => controller.abort();
  }, [loadTicket]);

  useEffect(() => {
    if (user?.role !== 'admin_kominfo' && user?.role !== 'tim_csirt') return;
    const controller = new AbortController();
    fetchTicketAssignees(controller.signal)
      .then((res) => setAssignees(res.data))
      .catch(() => {
        // opsional
      });
    return () => controller.abort();
  }, [user?.role]);

  if (loading) {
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
          {error ?? 'Tiket tidak ditemukan.'}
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

  function showSuccess(msg: string) {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 5000);
  }

  async function handleStatusTransition(nextStatus: TicketStatus) {
    if (!ticket) return;
    if (nextStatus === 'resolved' && !statusNote.trim()) {
      setError('Catatan penyelesaian / bukti perbaikan wajib diisi sebelum menandai Resolved.');
      return;
    }

    setActionBusy(true);
    setError(null);
    try {
      const res = await updateTicketStatus(ticket.id, {
        status: nextStatus,
        note: statusNote.trim(),
      });
      setTicket(res.data);
      setStatusNote('');
      showSuccess(`Status tiket berhasil diubah ke ${TICKET_STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status tiket.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEscalateCSIRT(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket) return;
    if (!escalateNote.trim()) {
      setError('Catatan alasan eskalasi wajib diisi saat mengeskalasi ke BEKASIKAB-CSIRT.');
      return;
    }

    setActionBusy(true);
    setError(null);
    try {
      const res = await updateTicketStatus(ticket.id, {
        escalate_csirt: true,
        note: escalateNote.trim(),
      });
      setTicket(res.data);
      setEscalateNote('');
      setShowEscalateBox(false);
      showSuccess('Tiket berhasil dieskalasi ke BEKASIKAB-CSIRT.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengeskalasi tiket ke BEKASIKAB-CSIRT.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUpdateMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket) return;

    const priorityChanged = editPriority !== ticket.priority;
    const currentAssigneeStr = ticket.assignee_id ? String(ticket.assignee_id) : '';
    const assigneeChanged = editAssigneeId !== currentAssigneeStr;

    if (!priorityChanged && !assigneeChanged) return;

    setMetaBusy(true);
    setError(null);
    try {
      const res = await updateTicketStatus(ticket.id, {
        priority: priorityChanged ? editPriority : undefined,
        assignee_id: assigneeChanged && editAssigneeId ? Number(editAssigneeId) : undefined,
        clear_assignee: assigneeChanged && !editAssigneeId,
      });
      setTicket(res.data);
      setEditPriority(res.data.priority);
      setEditAssigneeId(res.data.assignee_id ? String(res.data.assignee_id) : '');
      showSuccess('Prioritas / penanggung jawab tiket berhasil diperbarui.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui prioritas atau penanggung jawab.');
    } finally {
      setMetaBusy(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket || !commentNote.trim()) return;

    setCommentBusy(true);
    setError(null);
    try {
      const res = await addTicketComment(ticket.id, { note: commentNote.trim() });
      setTicket((cur) => (cur ? { ...cur, logs: [...cur.logs, res.data] } : cur));
      setCommentNote('');
      showSuccess('Catatan tindak lanjut berhasil ditambahkan.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambahkan catatan tindak lanjut.');
    } finally {
      setCommentBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Breadcrumb */}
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
          <h2 className="font-display text-xl font-bold tracking-tight text-ink">{ticket.title}</h2>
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

        {/* Tombol cepat Eskalasi ke BEKASIKAB-CSIRT */}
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

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg bg-status-up-bg px-4 py-3 text-sm font-medium text-status-up ring-1 ring-inset ring-status-up-border"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Panel Eskalasi BEKASIKAB-CSIRT */}
      {showEscalateBox && canEscalateToCSIRT && (
        <section className="rounded-xl border border-status-anomaly-border bg-status-anomaly-bg p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-anomaly" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-status-anomaly">
                Konfirmasi Eskalasi ke BEKASIKAB-CSIRT
              </h3>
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
                    disabled={actionBusy}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-status-anomaly px-4 py-2 text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50 sm:min-h-10"
                  >
                    {actionBusy ? (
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

      {/* Grid Utama */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Kolom Kiri (Deskripsi, Aksi Status, Komentar, Timeline) */}
        <div className="space-y-6 lg:col-span-8">
          {/* Deskripsi & Bukti Penyelesaian */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <h3 className="font-display text-sm font-bold text-ink">Deskripsi Temuan</h3>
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

          {/* Panel Transisi Status sesuai Role */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <Play className="h-4 w-4 text-brand" aria-hidden="true" />
              Alur Status Tiket
            </h3>

            {/* Stepper status visual (responsif 2 kolom di ponsel, 4 kolom di tablet/desktop) */}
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
                    onChange={(e) => setStatusNote(e.target.value)}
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
                      onClick={() => void handleStatusTransition('in_progress')}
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
                      onClick={() => void handleStatusTransition('resolved')}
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
                      onClick={() => void handleStatusTransition('closed')}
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

          {/* Form Catatan Tindak Lanjut */}
          {canActOnTicket && !isClosed && (
            <section className="rounded-xl border border-line bg-surface p-5">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
                <MessageSquarePlus className="h-4 w-4 text-brand" aria-hidden="true" />
                Tambah Catatan Tindak Lanjut / Bukti Perbaikan
              </h3>
              <form onSubmit={(e) => void handleAddComment(e)} className="mt-3 space-y-3">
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
                    onChange={(e) => setCommentNote(e.target.value)}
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

          {/* Riwayat Aktivitas (append-only audit trail) */}
          <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
                <History className="h-4 w-4 text-brand" aria-hidden="true" />
                Riwayat Aktivitas (
                <span className="font-mono tabular-nums">{ticket.logs.length}</span>)
              </h3>
              <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-muted ring-1 ring-inset ring-line">
                <ShieldCheck className="h-3.5 w-3.5 text-status-up" aria-hidden="true" />
                Tercatat Permanen
              </span>
            </div>

            {ticket.logs.length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted">Belum ada riwayat aktivitas.</p>
            ) : (
              <ol className="mt-5 space-y-5 border-l-2 border-line pl-5">
                {ticket.logs.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span
                      className={`absolute -left-[27px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-2 ${LOG_ICON_STYLE[entry.action]}`}
                      aria-hidden="true"
                    >
                      <span className="h-2 w-2 rounded-full bg-current" />
                    </span>

                    <div className="rounded-xl border border-line bg-surface-subtle/60 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-ink">
                            {TICKET_LOG_ACTION_LABELS[entry.action]}
                          </span>
                          {entry.action === 'status_changed' && entry.from_status && entry.to_status && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink ring-1 ring-inset ring-line">
                              {TICKET_STATUS_LABELS[entry.from_status]}
                              <ArrowRight className="h-3 w-3 text-ink-muted" aria-hidden="true" />
                              {TICKET_STATUS_LABELS[entry.to_status]}
                            </span>
                          )}
                        </div>
                        <time className="font-mono text-[11px] tabular-nums text-ink-muted">
                          {formatDateTimeWIB(entry.created_at)}
                        </time>
                      </div>

                      {entry.note && (
                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">
                          {entry.note}
                        </p>
                      )}

                      <p className="mt-2 text-[11px] text-ink-muted">
                        Oleh{' '}
                        <span className="font-semibold text-ink">
                          {formatUserIdentity(entry.actor_name, entry.actor_role)}
                        </span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Kolom Kanan (Info Layanan, Metadata Tiket, Prioritas & Penugasan) */}
        <div className="space-y-5 lg:col-span-4">
          {/* Layanan Terdampak */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <h3 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
              <Globe className="h-4 w-4 text-brand" aria-hidden="true" />
              Layanan Terdampak
            </h3>
            <div className="mt-3 space-y-2">
              <Link
                to={`/services/${ticket.service_id}`}
                className="block font-display text-sm font-bold text-ink transition-colors duration-150 hover:text-brand-ink hover:underline"
              >
                {ticket.service_name}
                {ticket.service_acronym && (
                  <span className="ml-1.5 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                    {ticket.service_acronym}
                  </span>
                )}
              </Link>
              <p className="text-xs text-ink-muted">{ticket.opd_name}</p>
              {ticket.service_url ? (
                <a
                  href={ticket.service_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-brand-ink hover:text-brand-hover hover:underline"
                >
                  <span className="truncate">{ticket.service_url}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <p className="text-xs italic text-ink-muted">Tanpa URL publik</p>
              )}
              <div className="border-t border-line pt-2.5 text-xs text-ink-muted">
                <span>PIC Layanan: </span>
                {ticket.service_pic_name ? (
                  <span className="font-semibold text-ink">
                    {ticket.service_pic_name}
                    {ticket.service_pic_contact ? ` (${ticket.service_pic_contact})` : ''}
                  </span>
                ) : (
                  <span className="font-medium text-status-warn">Belum terisi</span>
                )}
              </div>
            </div>
          </section>

          {/* Pengaturan Prioritas & Penanggung Jawab (Admin / CSIRT) */}
          {canEditMeta && (
            <section className="rounded-xl border border-line bg-surface p-5">
              <h3 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
                <SlidersHorizontal className="h-4 w-4 text-brand" aria-hidden="true" />
                Prioritas &amp; Penugasan
              </h3>
              <form onSubmit={(e) => void handleUpdateMeta(e)} className="mt-3 space-y-3">
                <div>
                  <label htmlFor="detail-priority" className="block text-xs font-semibold text-ink">
                    Prioritas
                  </label>
                  <select
                    id="detail-priority"
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as TicketPriority)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-1.5 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
                  >
                    {(['low', 'medium', 'high', 'critical'] as TicketPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {TICKET_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="detail-assignee" className="block text-xs font-semibold text-ink">
                    Penanggung Jawab
                  </label>
                  <select
                    id="detail-assignee"
                    value={editAssigneeId}
                    onChange={(e) => setEditAssigneeId(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-1.5 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
                  >
                    <option value="">Belum Ditugaskan</option>
                    {assignees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {formatUserIdentity(u.full_name, u.role)}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={
                    metaBusy ||
                    (editPriority === ticket.priority &&
                      editAssigneeId === (ticket.assignee_id ? String(ticket.assignee_id) : ''))
                  }
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-ink transition-colors duration-150 hover:border-brand disabled:opacity-50 sm:min-h-9"
                >
                  {metaBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Simpan Perubahan
                </button>
              </form>
            </section>
          )}

          {/* Ringkasan Metadata & Timestamp */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <h3 className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-ink-muted">
              <Info className="h-4 w-4 text-brand" aria-hidden="true" />
              Ringkasan Tiket
            </h3>
            <dl className="mt-3 divide-y divide-line text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Pelapor</dt>
                <dd className="font-semibold text-ink">{ticket.reporter_name}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Penanggung Jawab</dt>
                <dd className="font-semibold text-ink">
                  {ticket.assignee_name ?? (
                    <span className="font-normal italic text-ink-muted">Belum ditugaskan</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Target Eskalasi</dt>
                <dd className="font-semibold text-ink">
                  {ESCALATION_TARGET_LABELS[ticket.escalation_target]}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Dibuat</dt>
                <dd className="text-right font-mono tabular-nums text-ink">
                  {formatDateTimeWIB(ticket.created_at)}
                </dd>
              </div>
              {ticket.escalated_at && (
                <div className="flex items-center justify-between py-2.5">
                  <dt className="font-medium text-status-anomaly">Eskalasi CSIRT</dt>
                  <dd className="text-right font-mono font-semibold tabular-nums text-status-anomaly">
                    {formatDateTimeWIB(ticket.escalated_at)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Diselesaikan</dt>
                <dd className="text-right font-mono tabular-nums text-ink">
                  {formatDateTimeWIB(ticket.resolved_at)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-ink-muted">Ditutup</dt>
                <dd className="text-right font-mono tabular-nums text-ink">
                  {formatDateTimeWIB(ticket.closed_at)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
