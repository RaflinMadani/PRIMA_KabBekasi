import { AlertTriangle, ArrowRight, Loader2, ShieldAlert, Ticket, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { formatUserIdentity } from '../auth/types';
import { fetchServices } from '../services/api';
import type { ServiceItem } from '../services/types';
import { ApiError } from '../../lib/api-client';
import { createTicket, fetchTicketAssignees } from './api';
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_SOURCE_LABELS,
  type AssigneeOption,
  type TicketCategory,
  type TicketDetail,
  type TicketPriority,
  type TicketPrefill,
} from './types';

interface CreateTicketModalProps {
  open: boolean;
  prefill?: TicketPrefill | null;
  onClose: () => void;
  onCreated: (ticket: TicketDetail) => void;
}

const ALL_CATEGORIES: TicketCategory[] = [
  'downtime',
  'ssl',
  'content_anomaly',
  'data_hygiene',
  'rationalization',
  'other',
];

const CSIRT_CATEGORIES: TicketCategory[] = ['content_anomaly', 'ssl', 'downtime'];

const ALL_PRIORITIES: TicketPriority[] = ['low', 'medium', 'high', 'critical'];

interface DuplicateConflictInfo {
  id: number | null;
  code: string;
  message: string;
}

export default function CreateTicketModal({
  open,
  prefill,
  onClose,
  onCreated,
}: CreateTicketModalProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isOperator = user?.role === 'operator_opd';
  const isCSIRT = user?.role === 'tim_csirt';
  const canEscalateCSIRT = user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [serviceSearch, setServiceSearch] = useState('');
  const [servicesLoading, setServicesLoading] = useState(false);

  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);

  const [serviceId, setServiceId] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TicketCategory>('downtime');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [escalateCSIRT, setEscalateCSIRT] = useState(false);
  const [assigneeId, setAssigneeId] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<DuplicateConflictInfo | null>(null);

  const modalScrollRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  function scrollToTopAlert() {
    window.requestAnimationFrame(() => {
      modalScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      alertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  useEffect(() => {
    if (!conflict && !error) return;
    scrollToTopAlert();
  }, [conflict, error]);

  // Inisialisasi nilai form saat modal dibuka.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setConflict(null);
    setServiceSearch('');
    setAssigneeId('');

    if (prefill) {
      setServiceId(prefill.service_id);
      setTitle(prefill.title);
      setDescription(prefill.description);
      setCategory(prefill.category);
      setPriority(prefill.priority);
      setEscalateCSIRT(Boolean(prefill.suggest_csirt && canEscalateCSIRT));
    } else {
      setServiceId(0);
      setTitle('');
      setDescription('');
      setCategory(isCSIRT ? 'content_anomaly' : 'downtime');
      setPriority(isCSIRT ? 'high' : 'medium');
      setEscalateCSIRT(false);
    }
  }, [open, prefill, canEscalateCSIRT, isCSIRT]);

  // Muat daftar layanan (untuk mode manual) dan daftar assignee (untuk admin/CSIRT).
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();

    if (!prefill) {
      setServicesLoading(true);
      fetchServices(
        {
          page: 1,
          per_page: 100,
          opd: isOperator ? (user?.opd_name ?? '') : '',
          include_archived: false,
        },
        controller.signal,
      )
        .then((res) => {
          setServices(res.data);
        })
        .catch(() => {
          // error ditangani jika daftar kosong
        })
        .finally(() => {
          if (!controller.signal.aborted) setServicesLoading(false);
        });
    }

    if (canEscalateCSIRT) {
      fetchTicketAssignees(controller.signal)
        .then((res) => setAssignees(res.data))
        .catch(() => {
          // opsional
        });
    }

    return () => controller.abort();
  }, [open, prefill, isOperator, user?.opd_name, canEscalateCSIRT]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.opd_name.toLowerCase().includes(q) ||
        (s.acronym && s.acronym.toLowerCase().includes(q)),
    );
  }, [services, serviceSearch]);

  const availableCategories = useMemo(() => {
    if (isCSIRT && !escalateCSIRT) {
      return CSIRT_CATEGORIES;
    }
    return ALL_CATEGORIES;
  }, [isCSIRT, escalateCSIRT]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConflict(null);

    if (!serviceId || serviceId <= 0) {
      setError('Silakan pilih layanan terdampak terlebih dahulu.');
      scrollToTopAlert();
      return;
    }
    if (!title.trim()) {
      setError('Judul tiket wajib diisi.');
      scrollToTopAlert();
      return;
    }

    setSubmitting(true);
    try {
      const res = await createTicket({
        service_id: serviceId,
        health_check_id: prefill?.health_check_id ?? null,
        similarity_pair_id: prefill?.similarity_pair_id ?? null,
        hygiene_issue_type: prefill?.hygiene_issue_type ?? null,
        source: prefill?.source ?? 'manual',
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
        escalate_csirt: canEscalateCSIRT ? escalateCSIRT : false,
        assignee_id: canEscalateCSIRT && assigneeId ? Number(assigneeId) : null,
      });
      onCreated(res.data);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.code === 'CONFLICT')) {
        const rawId = err.details?.existing_ticket_id;
        const parsedId = typeof rawId === 'number' || typeof rawId === 'string' ? Number(rawId) : NaN;
        const existingId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
        const rawCode = err.details?.existing_ticket_code;
        const existingCode = typeof rawCode === 'string' && rawCode.trim() !== '' ? rawCode.trim() : '';
        setConflict({
          id: existingId,
          code: existingCode || (existingId ? `#${existingId}` : ''),
          message: err.message || 'Tiket aktif untuk layanan dan kategori ini sudah ada.',
        });
        scrollToTopAlert();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Gagal membuat tiket baru.');
      scrollToTopAlert();
    } finally {
      setSubmitting(false);
    }
  }

  function handleOpenExistingTicket() {
    if (!conflict?.id) return;
    const targetId = conflict.id;
    onClose();
    navigate(`/tickets/${targetId}`);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-ticket-modal-title"
    >
      <div
        ref={modalScrollRef}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-sky-50 p-2 text-sky-700">
              <Ticket className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="create-ticket-modal-title" className="text-base font-semibold text-slate-900">
                {prefill ? 'Buat Tiket dari Temuan' : 'Buat Tiket Baru'}
              </h2>
              {prefill && (
                <p className="text-xs text-slate-500">Sumber: {TICKET_SOURCE_LABELS[prefill.source]}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {/* Peringatan 409 Conflict — Tiket aktif sudah ada */}
          {conflict && (
            <div
              ref={alertRef}
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">Tiket Aktif Sudah Ada</p>
                    {conflict.code && (
                      <span className="rounded bg-amber-200/80 px-2 py-0.5 font-mono text-xs font-bold text-amber-950">
                        {conflict.code}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-amber-900">{conflict.message}</p>
                  {conflict.id !== null && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={handleOpenExistingTicket}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700"
                      >
                        Buka Tiket yang Ada
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              ref={conflict ? undefined : alertRef}
              role="alert"
              className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-200"
            >
              {error}
            </div>
          )}

          {/* Layanan Terdampak */}
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Layanan Terdampak <span className="text-red-500">*</span>
            </label>

            {prefill?.service_choices && prefill.service_choices.length > 1 ? (
              <select
                value={serviceId}
                onChange={(e) => {
                  setServiceId(Number(e.target.value));
                  setConflict(null);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
              >
                {prefill.service_choices.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.name} — {choice.opd_name}
                  </option>
                ))}
              </select>
            ) : prefill ? (
              <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <p className="font-semibold text-slate-900">{prefill.service_label ?? `Layanan #${prefill.service_id}`}</p>
                {prefill.service_opd && <p className="text-xs text-slate-500">{prefill.service_opd}</p>}
              </div>
            ) : (
              <div className="mt-1.5 space-y-2">
                <input
                  type="search"
                  value={serviceSearch}
                  onChange={(e) => setServiceSearch(e.target.value)}
                  placeholder="Ketik untuk menyaring daftar layanan / OPD..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                />
                <select
                  required
                  value={serviceId || ''}
                  onChange={(e) => {
                    setServiceId(Number(e.target.value));
                    setConflict(null);
                  }}
                  disabled={servicesLoading}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 disabled:bg-slate-100"
                >
                  <option value="">
                    {servicesLoading ? 'Memuat daftar layanan...' : '— Pilih Layanan Digital —'}
                  </option>
                  {filteredServices.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name}
                      {svc.acronym ? ` (${svc.acronym})` : ''} — {svc.opd_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Kategori & Prioritas */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ticket-category" className="block text-xs font-semibold text-slate-700">
                Kategori Masalah <span className="text-red-500">*</span>
              </label>
              <select
                id="ticket-category"
                value={category}
                onChange={(e) => {
                  const next = e.target.value as TicketCategory;
                  setCategory(next);
                  setConflict(null);
                  if (next === 'content_anomaly') {
                    setPriority('critical');
                  }
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {TICKET_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ticket-priority" className="block text-xs font-semibold text-slate-700">
                Prioritas <span className="text-red-500">*</span>
              </label>
              <select
                id="ticket-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
              >
                {ALL_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {TICKET_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Judul */}
          <div>
            <label htmlFor="ticket-title" className="block text-xs font-semibold text-slate-700">
              Judul Tiket <span className="text-red-500">*</span>
            </label>
            <input
              id="ticket-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Layanan tidak dapat diakses (HTTP 503) / Indikasi anomali konten"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
          </div>

          {/* Deskripsi */}
          <div>
            <label htmlFor="ticket-desc" className="block text-xs font-semibold text-slate-700">
              Deskripsi Temuan &amp; Kronologi
            </label>
            <textarea
              id="ticket-desc"
              rows={4}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan detail temuan, kode error, atau langkah perbaikan yang disarankan..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
            />
          </div>

          {/* Opsi Eskalasi CSIRT & Penugasan (khusus admin_kominfo & tim_csirt) */}
          {canEscalateCSIRT ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={escalateCSIRT}
                  onChange={(e) => {
                    setEscalateCSIRT(e.target.checked);
                    if (e.target.checked) setPriority('critical');
                  }}
                  className="h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                />
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Eskalasi langsung ke BEKASIKAB-CSIRT
                </span>
              </label>

              {assignees.length > 0 && (
                <div>
                  <label htmlFor="ticket-assignee" className="block text-xs font-semibold text-slate-700">
                    Penanggung Jawab Awal
                  </label>
                  <select
                    id="ticket-assignee"
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                  >
                    <option value="">— Belum Ditugaskan —</option>
                    {assignees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {formatUserIdentity(u.full_name, u.role)}
                        {u.opd_name ? ` · ${u.opd_name}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : prefill?.suggest_csirt ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <span className="font-semibold">Saran Keamanan:</span> Layanan ini terindikasi anomali konten. Setelah
              tiket dibuat, Admin Kominfo atau Tim BEKASIKAB-CSIRT dapat melakukan eskalasi keamanan.
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {submitting ? 'Menyimpan...' : 'Buat Tiket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
