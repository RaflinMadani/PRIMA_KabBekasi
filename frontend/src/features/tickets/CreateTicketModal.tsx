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

  // Tutup modal dengan tombol Escape saat tidak sedang menyimpan.
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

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

  const hasServiceSelect = Boolean(
    !prefill || (prefill.service_choices && prefill.service_choices.length > 1),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-ticket-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        ref={modalScrollRef}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Ticket className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
            <div>
              <h2 id="create-ticket-modal-title" className="font-display text-base font-bold text-ink">
                {prefill ? 'Buat Tiket dari Temuan' : 'Buat Tiket Baru'}
              </h2>
              {prefill && (
                <p className="text-xs text-ink-muted">Sumber: {TICKET_SOURCE_LABELS[prefill.source]}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink disabled:opacity-50 sm:min-h-9 sm:min-w-9"
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          {/* Peringatan 409 Conflict: Tiket aktif sudah ada */}
          {conflict && (
            <div
              ref={alertRef}
              role="alert"
              className="rounded-xl border border-status-warn-border bg-status-warn-bg p-4 text-sm text-ink"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-status-warn" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-status-warn">Tiket Aktif Sudah Ada</p>
                    {conflict.code && (
                      <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-xs font-bold text-status-warn ring-1 ring-inset ring-status-warn-border">
                        {conflict.code}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink">{conflict.message}</p>
                  {conflict.id !== null && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={handleOpenExistingTicket}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-status-warn px-3.5 py-2 text-xs font-semibold text-white transition-opacity duration-150 hover:opacity-90"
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
              className="rounded-lg bg-status-down-bg px-3.5 py-2.5 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border"
            >
              {error}
            </div>
          )}

          {/* Layanan Terdampak */}
          <div>
            <label
              htmlFor={hasServiceSelect ? 'ticket-service-select' : undefined}
              className="block text-xs font-semibold text-ink"
            >
              Layanan Terdampak <span className="text-status-down">*</span>
            </label>

            {prefill?.service_choices && prefill.service_choices.length > 1 ? (
              <select
                id="ticket-service-select"
                value={serviceId}
                onChange={(e) => {
                  setServiceId(Number(e.target.value));
                  setConflict(null);
                }}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                {prefill.service_choices.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.name} ({choice.opd_name})
                  </option>
                ))}
              </select>
            ) : prefill ? (
              <div className="mt-1.5 rounded-lg border border-line bg-surface-subtle px-3.5 py-2.5 text-sm">
                <p className="font-semibold text-ink">
                  {prefill.service_label ?? `Layanan #${prefill.service_id}`}
                </p>
                {prefill.service_opd && <p className="text-xs text-ink-muted">{prefill.service_opd}</p>}
              </div>
            ) : (
              <div className="mt-1.5 space-y-2">
                <input
                  type="search"
                  aria-label="Saring daftar layanan atau OPD"
                  value={serviceSearch}
                  onChange={(e) => setServiceSearch(e.target.value)}
                  placeholder="Ketik untuk menyaring daftar layanan atau OPD..."
                  className="min-h-10 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-1.5 text-xs text-ink transition-colors duration-150 focus:border-brand"
                />
                <select
                  id="ticket-service-select"
                  required
                  value={serviceId || ''}
                  onChange={(e) => {
                    setServiceId(Number(e.target.value));
                    setConflict(null);
                  }}
                  disabled={servicesLoading}
                  className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand disabled:bg-surface-subtle disabled:text-ink-muted sm:min-h-10"
                >
                  <option value="">
                    {servicesLoading ? 'Memuat daftar layanan...' : 'Pilih Layanan Digital'}
                  </option>
                  {filteredServices.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name}
                      {svc.acronym ? ` (${svc.acronym})` : ''} - {svc.opd_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Kategori & Prioritas */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ticket-category" className="block text-xs font-semibold text-ink">
                Kategori Masalah <span className="text-status-down">*</span>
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
                className="mt-1.5 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {TICKET_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ticket-priority" className="block text-xs font-semibold text-ink">
                Prioritas <span className="text-status-down">*</span>
              </label>
              <select
                id="ticket-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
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
            <label htmlFor="ticket-title" className="block text-xs font-semibold text-ink">
              Judul Tiket <span className="text-status-down">*</span>
            </label>
            <input
              id="ticket-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Layanan tidak dapat diakses (HTTP 503) atau indikasi anomali konten"
              className="mt-1.5 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
            />
          </div>

          {/* Deskripsi */}
          <div>
            <label htmlFor="ticket-desc" className="block text-xs font-semibold text-ink">
              Deskripsi Temuan &amp; Kronologi
            </label>
            <textarea
              id="ticket-desc"
              rows={4}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan detail temuan, kode error, atau langkah perbaikan yang disarankan..."
              className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand"
            />
          </div>

          {/* Opsi Eskalasi CSIRT & Penugasan (khusus admin_kominfo & tim_csirt) */}
          {canEscalateCSIRT ? (
            <div className="space-y-3 rounded-xl border border-line bg-surface-subtle p-4">
              <label className="flex min-h-9 items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={escalateCSIRT}
                  onChange={(e) => {
                    setEscalateCSIRT(e.target.checked);
                    if (e.target.checked) setPriority('critical');
                  }}
                  className="h-4 w-4 rounded border-status-anomaly-border accent-status-anomaly"
                />
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-anomaly">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Eskalasi langsung ke BEKASIKAB-CSIRT
                </span>
              </label>

              {assignees.length > 0 && (
                <div>
                  <label htmlFor="ticket-assignee" className="block text-xs font-semibold text-ink">
                    Penanggung Jawab Awal
                  </label>
                  <select
                    id="ticket-assignee"
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="mt-1.5 min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2 text-sm text-ink transition-colors duration-150 focus:border-brand sm:min-h-10"
                  >
                    <option value="">Belum Ditugaskan</option>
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
            <div className="rounded-xl border border-status-anomaly-border bg-status-anomaly-bg p-3.5 text-xs text-status-anomaly">
              <span className="font-semibold">Saran Keamanan:</span> Layanan ini terindikasi anomali
              konten. Setelah tiket dibuat, Admin Kominfo atau Tim BEKASIKAB-CSIRT dapat melakukan
              eskalasi keamanan.
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-11 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-50 sm:min-h-10"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60 sm:min-h-10"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
              {submitting ? 'Menyimpan...' : 'Buat Tiket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
