import { AlertTriangle, ArrowRight } from 'lucide-react';
import type { RefObject } from 'react';
import type { ServiceItem } from '../../services/types';
import type { TicketPrefill } from '../types';

export interface DuplicateConflictInfo {
  id: number | null;
  code: string;
  message: string;
}

interface CreateTicketServiceFieldProps {
  prefill?: TicketPrefill | null;
  serviceId: number;
  serviceSearch: string;
  filteredServices: ServiceItem[];
  servicesLoading: boolean;
  conflict: DuplicateConflictInfo | null;
  error: string | null;
  alertRef: RefObject<HTMLDivElement | null>;
  onServiceChange: (nextId: number) => void;
  onServiceSearchChange: (value: string) => void;
  onOpenExistingTicket: () => void;
}

export default function CreateTicketServiceField({
  prefill,
  serviceId,
  serviceSearch,
  filteredServices,
  servicesLoading,
  conflict,
  error,
  alertRef,
  onServiceChange,
  onServiceSearchChange,
  onOpenExistingTicket,
}: CreateTicketServiceFieldProps) {
  const hasServiceSelect = Boolean(
    !prefill || (prefill.service_choices && prefill.service_choices.length > 1),
  );

  return (
    <>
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
                    onClick={onOpenExistingTicket}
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
            onChange={(e) => onServiceChange(Number(e.target.value))}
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
              onChange={(e) => onServiceSearchChange(e.target.value)}
              placeholder="Ketik untuk menyaring daftar layanan atau OPD..."
              className="min-h-10 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-1.5 text-xs text-ink transition-colors duration-150 focus:border-brand"
            />
            <select
              id="ticket-service-select"
              required
              value={serviceId || ''}
              onChange={(e) => onServiceChange(Number(e.target.value))}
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
    </>
  );
}
