import { ShieldAlert } from 'lucide-react';
import { formatUserIdentity } from '../../auth/types';
import type { AssigneeOption, TicketPrefill } from '../types';

interface CreateTicketEscalationFieldsProps {
  canEscalateCSIRT: boolean;
  suggestCSIRT?: TicketPrefill['suggest_csirt'];
  escalateCSIRT: boolean;
  assigneeId: string;
  assignees: AssigneeOption[];
  onEscalateChange: (checked: boolean) => void;
  onAssigneeChange: (value: string) => void;
}

export default function CreateTicketEscalationFields({
  canEscalateCSIRT,
  suggestCSIRT,
  escalateCSIRT,
  assigneeId,
  assignees,
  onEscalateChange,
  onAssigneeChange,
}: CreateTicketEscalationFieldsProps) {
  if (canEscalateCSIRT) {
    return (
      <div className="space-y-3 rounded-xl border border-line bg-surface-subtle p-4">
        <label className="flex min-h-9 items-center gap-2.5">
          <input
            type="checkbox"
            checked={escalateCSIRT}
            onChange={(e) => onEscalateChange(e.target.checked)}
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
              onChange={(e) => onAssigneeChange(e.target.value)}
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
    );
  }

  if (suggestCSIRT) {
    return (
      <div className="rounded-xl border border-status-anomaly-border bg-status-anomaly-bg p-3.5 text-xs text-status-anomaly">
        <span className="font-semibold">Saran Keamanan:</span> Layanan ini terindikasi anomali
        konten. Setelah tiket dibuat, Admin Kominfo atau Tim BEKASIKAB-CSIRT dapat melakukan
        eskalasi keamanan.
      </div>
    );
  }

  return null;
}
