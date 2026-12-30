import { Loader2, Ticket, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../../lib/api-client';
import { useAuth } from '../auth/AuthContext';
import { useServicesQuery } from '../services/queries';
import CreateTicketEscalationFields from './components/CreateTicketEscalationFields';
import CreateTicketServiceField, {
  type DuplicateConflictInfo,
} from './components/CreateTicketServiceField';
import {
  canEscalateTicketOnCreate,
  getAvailableTicketCategories,
  resolveCategoryForEscalationChange,
} from './permissions';
import { useCreateTicketMutation, useTicketAssigneesQuery } from './queries';
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_SOURCE_LABELS,
  type TicketCategory,
  type TicketDetail,
  type TicketPrefill,
  type TicketPriority,
} from './types';

interface CreateTicketModalProps {
  open: boolean;
  prefill?: TicketPrefill | null;
  onClose: () => void;
  onCreated: (ticket: TicketDetail) => void;
}

const ALL_PRIORITIES: TicketPriority[] = ['low', 'medium', 'high', 'critical'];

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
  const canEscalateCSIRT = canEscalateTicketOnCreate(user);

  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceId, setServiceId] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TicketCategory>('downtime');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [escalateCSIRT, setEscalateCSIRT] = useState(false);
  const [assigneeId, setAssigneeId] = useState<string>('');

  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<DuplicateConflictInfo | null>(null);

  const modalScrollRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const servicesQuery = useServicesQuery(
    {
      page: 1,
      per_page: 100,
      opd: isOperator ? (user?.opd_name ?? '') : '',
      include_archived: false,
    },
    open && !prefill,
  );
  const assigneesQuery = useTicketAssigneesQuery(open && canEscalateCSIRT);
  const createTicketMutation = useCreateTicketMutation();

  const services = open && !prefill ? (servicesQuery.data?.data ?? []) : [];
  const assignees = assigneesQuery.data ?? [];
  const submitting = createTicketMutation.isPending;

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

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConflict(null);
    setServiceSearch('');
    setAssigneeId('');

    if (prefill) {
      const nextEscalate = Boolean(prefill.suggest_csirt && canEscalateCSIRT);
      setServiceId(prefill.service_id);
      setTitle(prefill.title);
      setDescription(prefill.description);
      setEscalateCSIRT(nextEscalate);
      setCategory(resolveCategoryForEscalationChange(user, prefill.category, nextEscalate));
      setPriority(prefill.priority);
    } else {
      setServiceId(0);
      setTitle('');
      setDescription('');
      setCategory(isCSIRT ? 'content_anomaly' : 'downtime');
      setPriority(isCSIRT ? 'high' : 'medium');
      setEscalateCSIRT(false);
    }
  }, [open, prefill, canEscalateCSIRT, isCSIRT, user]);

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

  const availableCategories = useMemo(
    () => getAvailableTicketCategories(user, escalateCSIRT),
    [user, escalateCSIRT],
  );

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

    try {
      const res = await createTicketMutation.mutateAsync({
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
          <CreateTicketServiceField
            prefill={prefill}
            serviceId={serviceId}
            serviceSearch={serviceSearch}
            filteredServices={filteredServices}
            servicesLoading={servicesQuery.isPending}
            conflict={conflict}
            error={error}
            alertRef={alertRef}
            onServiceChange={(nextId) => {
              setServiceId(nextId);
              setConflict(null);
            }}
            onServiceSearchChange={setServiceSearch}
            onOpenExistingTicket={handleOpenExistingTicket}
          />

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

          <CreateTicketEscalationFields
            canEscalateCSIRT={canEscalateCSIRT}
            suggestCSIRT={prefill?.suggest_csirt}
            escalateCSIRT={escalateCSIRT}
            assigneeId={assigneeId}
            assignees={assignees}
            onEscalateChange={(checked) => {
              setEscalateCSIRT(checked);
              setCategory((prev) => resolveCategoryForEscalationChange(user, prev, checked));
              if (checked) setPriority('critical');
            }}
            onAssigneeChange={setAssigneeId}
          />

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
