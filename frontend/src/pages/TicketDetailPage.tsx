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
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../features/auth/AuthContext';
import { ROLE_LABELS } from '../features/auth/types';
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

function formatDateTime(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' });
}

const LOG_ICON_STYLE: Record<TicketLogAction, string> = {
  created: 'bg-sky-100 text-sky-700 ring-sky-200',
  status_changed: 'bg-emerald-100 text-emerald-700 ring-emerald-200',
  escalated: 'bg-rose-100 text-rose-700 ring-rose-200',
  assigned: 'bg-violet-100 text-violet-700 ring-violet-200',
  priority_changed: 'bg-amber-100 text-amber-700 ring-amber-200',
  commented: 'bg-slate-100 text-slate-700 ring-slate-200',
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
      <div className="mx-auto flex max-w-6xl items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-sky-600" aria-hidden="true" />
        Memuat detail tiket &amp; Audit Trail...
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          to="/tickets"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Kembali ke Daftar Tiket
        </Link>
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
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
      showSuccess(`Status tiket berhasil diubah ke ${TICKET_STATUS_LABELS[nextStatus]} dan dicatat di Audit Trail.`);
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
      showSuccess('Tiket berhasil dieskalasi ke BEKASIKAB-CSIRT dan dicatat di Audit Trail.');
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
      showSuccess('Catatan tindak lanjut berhasil ditambahkan ke Audit Trail.');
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
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-sky-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kembali ke Daftar Tiket
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
              {ticket.ticket_code}
            </span>
            <TicketStatusBadge status={ticket.status} />
            <TicketPriorityBadge priority={ticket.priority} />
            <EscalationBadge target={ticket.escalation_target} />
          </div>
          <h2 className="text-xl font-bold text-slate-900">{ticket.title}</h2>
          <p className="text-sm text-slate-600">
            <Link to={`/services/${ticket.service_id}`} className="font-medium text-sky-700 hover:underline">
              {ticket.service_name}
            </Link>
            <span className="mx-1.5 text-slate-300">·</span>
            <span>{ticket.opd_name}</span>
          </p>
        </div>

        {/* Tombol cepat Eskalasi ke BEKASIKAB-CSIRT */}
        {canEscalateToCSIRT && (
          <button
            type="button"
            onClick={() => setShowEscalateBox((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            Eskalasi ke BEKASIKAB-CSIRT
          </button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"
        >
          {notice}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </div>
      )}

      {/* Panel Eskalasi BEKASIKAB-CSIRT (muncul saat tombol diklik) */}
      {showEscalateBox && canEscalateToCSIRT && (
        <section className="rounded-2xl border border-rose-300 bg-rose-50/90 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-rose-900">Konfirmasi Eskalasi ke BEKASIKAB-CSIRT</h3>
              <p className="mt-1 text-xs text-rose-800">
                Eskalasi akan mengalihkan tiket ke jalur penanganan insiden keamanan siber Tim BEKASIKAB-CSIRT dan
                mencatat jejak audit permanen.
              </p>
              <form onSubmit={(e) => void handleEscalateCSIRT(e)} className="mt-3 space-y-3">
                <div>
                  <label htmlFor="escalate-note" className="block text-xs font-semibold text-rose-900">
                    Catatan Alasan Eskalasi <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="escalate-note"
                    rows={3}
                    required
                    value={escalateNote}
                    onChange={(e) => setEscalateNote(e.target.value)}
                    placeholder="Contoh: Terdeteksi kata kunci judi online / defacement pada judul halaman depan, perlu isolasi dan forensik CSIRT..."
                    className="mt-1 w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />}
                    Konfirmasi Eskalasi CSIRT
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEscalateBox(false)}
                    className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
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
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">Deskripsi Temuan</h3>
              <div className="flex flex-wrap items-center gap-2">
                <TicketCategoryBadge category={ticket.category} />
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {TICKET_SOURCE_LABELS[ticket.source]}
                </span>
                {ticket.hygiene_issue_type && (
                  <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                    Isu: {HYGIENE_ISSUE_LABELS[ticket.hygiene_issue_type]}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {ticket.description.trim() !== '' ? (
                ticket.description
              ) : (
                <span className="italic text-slate-400">Tidak ada deskripsi tambahan.</span>
              )}
            </div>

            {ticket.resolution_note && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Catatan Penyelesaian / Bukti Perbaikan
                </p>
                <p className="mt-1.5 whitespace-pre-line text-sm text-emerald-950">{ticket.resolution_note}</p>
              </div>
            )}
          </section>

          {/* Panel Transisi Status sesuai Role */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Play className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Alur Status Tiket
            </h3>

            {/* Stepper status visual */}
            <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
              {(['open', 'in_progress', 'resolved', 'closed'] as TicketStatus[]).map((step, idx) => {
                const order = ['open', 'in_progress', 'resolved', 'closed'];
                const curIdx = order.indexOf(ticket.status);
                const done = idx < curIdx;
                const active = idx === curIdx;
                return (
                  <div
                    key={step}
                    className={`rounded-lg border px-2 py-2 font-semibold ${
                      active
                        ? 'border-sky-500 bg-sky-50 text-sky-800'
                        : done
                          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 text-slate-400'
                    }`}
                  >
                    {idx + 1}. {TICKET_STATUS_LABELS[step]}
                  </div>
                );
              })}
            </div>

            {isClosed ? (
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
                <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                Tiket ini telah berstatus <strong>Closed</strong> pada {formatDateTime(ticket.closed_at)} dan bersifat
                arsip baca-saja.
              </div>
            ) : !canActOnTicket ? (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-200">
                {isCSIRT
                  ? 'Tiket ini belum dieskalasi ke BEKASIKAB-CSIRT dan bukan kategori anomali konten. Tim CSIRT hanya memiliki akses baca pada tiket ini.'
                  : 'Anda tidak memiliki hak untuk mengubah status tiket ini.'}
              </div>
            ) : ticket.status === 'resolved' && !canCloseTicket ? (
              <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800 ring-1 ring-emerald-200">
                Tiket berstatus <strong>Resolved</strong>. Penutupan akhir (<strong>Closed</strong>) dilakukan oleh
                Admin Diskominfosantik atau Tim BEKASIKAB-CSIRT setelah verifikasi.
              </div>
            ) : (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <div>
                  <label htmlFor="status-action-note" className="block text-xs font-semibold text-slate-700">
                    {ticket.status === 'in_progress' ? (
                      <>
                        Catatan Bukti Perbaikan / Penyelesaian <span className="text-red-500">* (Wajib untuk Resolved)</span>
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
                          ? 'Contoh: Sertifikat SSL diperbarui melalui Let’s Encrypt, uji HTTPS normal (HTTP 200)...'
                          : 'Contoh: Diverifikasi layanan berjalan normal, tiket ditutup.'
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {ticket.status === 'open' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleStatusTransition('in_progress')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"
                    >
                      {actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                      Mulai Tindak Lanjut (In Progress)
                    </button>
                  )}

                  {ticket.status === 'in_progress' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleStatusTransition('resolved')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Tandai Selesai (Resolved)
                    </button>
                  )}

                  {ticket.status === 'resolved' && canCloseTicket && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleStatusTransition('closed')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-900 disabled:opacity-50"
                    >
                      {actionBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderClosed className="h-4 w-4" />}
                      Tutup Tiket (Closed)
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Form Catatan Tindak Lanjut */}
          {canActOnTicket && !isClosed && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <MessageSquarePlus className="h-4 w-4 text-sky-600" aria-hidden="true" />
                Tambah Catatan Tindak Lanjut / Bukti Perbaikan
              </h3>
              <form onSubmit={(e) => void handleAddComment(e)} className="mt-3 space-y-3">
                <textarea
                  rows={3}
                  required
                  maxLength={2000}
                  value={commentNote}
                  onChange={(e) => setCommentNote(e.target.value)}
                  placeholder="Tulis perkembangan penanganan, hasil koordinasi OPD, atau tautan bukti perbaikan..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={commentBusy || !commentNote.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {commentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Kirim Catatan
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Timeline Kronologis Audit Trail (Append-Only) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <History className="h-4 w-4 text-sky-600" aria-hidden="true" />
                Audit Trail Kronologis ({ticket.logs.length})
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Append-Only · Tidak Dapat Diubah
              </span>
            </div>

            {ticket.logs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Belum ada catatan audit trail.</p>
            ) : (
              <ol className="mt-5 space-y-5 border-l-2 border-slate-200 pl-5">
                {ticket.logs.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span
                      className={`absolute -left-[27px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-2 ${LOG_ICON_STYLE[entry.action]}`}
                      aria-hidden="true"
                    >
                      <span className="h-2 w-2 rounded-full bg-current" />
                    </span>

                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {TICKET_LOG_ACTION_LABELS[entry.action]}
                          </span>
                          {entry.action === 'status_changed' && entry.from_status && entry.to_status && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                              {TICKET_STATUS_LABELS[entry.from_status]}
                              <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                              {TICKET_STATUS_LABELS[entry.to_status]}
                            </span>
                          )}
                        </div>
                        <time className="font-mono text-[11px] text-slate-400">
                          {formatDateTime(entry.created_at)}
                        </time>
                      </div>

                      {entry.note && (
                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                          {entry.note}
                        </p>
                      )}

                      <p className="mt-2 text-[11px] text-slate-500">
                        Oleh <span className="font-semibold text-slate-700">{entry.actor_name}</span> (
                        {ROLE_LABELS[entry.actor_role]})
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
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Globe className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Layanan Terdampak
            </h3>
            <div className="mt-3 space-y-2">
              <Link
                to={`/services/${ticket.service_id}`}
                className="block text-sm font-bold text-slate-900 hover:text-sky-700 hover:underline"
              >
                {ticket.service_name}
                {ticket.service_acronym && (
                  <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                    {ticket.service_acronym}
                  </span>
                )}
              </Link>
              <p className="text-xs text-slate-600">{ticket.opd_name}</p>
              {ticket.service_url ? (
                <a
                  href={ticket.service_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex max-w-full items-center gap-1 truncate text-xs text-sky-600 hover:underline"
                >
                  <span className="truncate">{ticket.service_url}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <p className="text-xs italic text-slate-400">Tanpa URL publik</p>
              )}
              <div className="border-t border-slate-100 pt-2 text-xs text-slate-600">
                <span className="text-slate-400">PIC Layanan: </span>
                {ticket.service_pic_name ? (
                  <span className="font-medium text-slate-800">
                    {ticket.service_pic_name}
                    {ticket.service_pic_contact ? ` (${ticket.service_pic_contact})` : ''}
                  </span>
                ) : (
                  <span className="italic text-amber-600">Belum terisi</span>
                )}
              </div>
            </div>
          </section>

          {/* Pengaturan Prioritas & Penanggung Jawab (Admin / CSIRT) */}
          {canEditMeta && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <SlidersHorizontal className="h-4 w-4 text-sky-600" aria-hidden="true" />
                Prioritas &amp; Penugasan
              </h3>
              <form onSubmit={(e) => void handleUpdateMeta(e)} className="mt-3 space-y-3">
                <div>
                  <label htmlFor="detail-priority" className="block text-xs font-medium text-slate-600">
                    Prioritas
                  </label>
                  <select
                    id="detail-priority"
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as TicketPriority)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                  >
                    {(['low', 'medium', 'high', 'critical'] as TicketPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {TICKET_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="detail-assignee" className="block text-xs font-medium text-slate-600">
                    Penanggung Jawab
                  </label>
                  <select
                    id="detail-assignee"
                    value={editAssigneeId}
                    onChange={(e) => setEditAssigneeId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                  >
                    <option value="">— Belum Ditugaskan —</option>
                    {assignees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({ROLE_LABELS[u.role]})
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
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {metaBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5" />}
                  Simpan Perubahan
                </button>
              </form>
            </section>
          )}

          {/* Ringkasan Metadata & Timestamp */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Info className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Ringkasan Tiket
            </h3>
            <dl className="mt-3 divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Pelapor</dt>
                <dd className="font-medium text-slate-800">{ticket.reporter_name}</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Penanggung Jawab</dt>
                <dd className="font-medium text-slate-800">
                  {ticket.assignee_name ?? <span className="italic text-slate-400">Belum ditugaskan</span>}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Target Eskalasi</dt>
                <dd className="font-medium text-slate-800">
                  {ESCALATION_TARGET_LABELS[ticket.escalation_target]}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Dibuat</dt>
                <dd className="text-right font-mono text-slate-700">{formatDateTime(ticket.created_at)}</dd>
              </div>
              {ticket.escalated_at && (
                <div className="flex items-center justify-between py-2">
                  <dt className="text-rose-600">Eskalasi CSIRT</dt>
                  <dd className="text-right font-mono text-rose-700">{formatDateTime(ticket.escalated_at)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Diselesaikan</dt>
                <dd className="text-right font-mono text-slate-700">{formatDateTime(ticket.resolved_at)}</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Ditutup</dt>
                <dd className="text-right font-mono text-slate-700">{formatDateTime(ticket.closed_at)}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
