import type { UserRole } from '../auth/types';
import type { HygieneIssueType } from '../hygiene/types';
import type { PaginationMeta } from '../services/types';

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'medium' | 'high' | 'critical';
export type TicketCategory =
  | 'downtime'
  | 'ssl'
  | 'content_anomaly'
  | 'data_hygiene'
  | 'rationalization'
  | 'other';
export type TicketSource = 'manual' | 'health_check' | 'data_hygiene' | 'similarity';
export type TicketEscalationTarget = 'pic_opd' | 'admin_pemdigi' | 'bekasikab_csirt';
export type TicketLogAction =
  | 'created'
  | 'status_changed'
  | 'assigned'
  | 'escalated'
  | 'priority_changed'
  | 'commented';

export interface TicketItem {
  id: number;
  ticket_code: string;
  service_id: number;
  service_name: string;
  service_acronym: string | null;
  service_url: string | null;
  opd_name: string;
  service_pic_name: string | null;
  service_pic_contact: string | null;
  health_check_id: number | null;
  similarity_pair_id: number | null;
  hygiene_issue_type: HygieneIssueType | null;
  source: TicketSource;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  escalation_target: TicketEscalationTarget;
  escalated_csirt: boolean;
  escalated_at: string | null;
  reporter_id: number;
  reporter_name: string;
  assignee_id: number | null;
  assignee_name: string | null;
  resolution_note: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TicketLogItem {
  id: number;
  ticket_id: number;
  actor_id: number;
  actor_name: string;
  actor_username: string;
  actor_role: UserRole;
  action: TicketLogAction;
  from_status: TicketStatus | null;
  to_status: TicketStatus | null;
  note: string | null;
  created_at: string;
}

export interface TicketDetail extends TicketItem {
  logs: TicketLogItem[];
}

export interface TicketSummary {
  total: number;
  open: number;
  in_progress: number;
  active: number;
  resolved: number;
  closed: number;
  escalated_csirt_active: number;
  escalated_csirt_total: number;
}

export interface TicketListMeta extends PaginationMeta {
  summary: TicketSummary;
}

export interface AssigneeOption {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  opd_name: string | null;
}

export interface TicketListQuery {
  status?: TicketStatus | 'active' | '';
  priority?: TicketPriority | '';
  category?: TicketCategory | '';
  source?: TicketSource | '';
  escalated_csirt?: '' | 'true' | 'false';
  opd_name?: string;
  service_id?: number;
  search?: string;
  page?: number;
  per_page?: number;
}

export interface CreateTicketPayload {
  service_id: number;
  health_check_id?: number | null;
  similarity_pair_id?: number | null;
  hygiene_issue_type?: HygieneIssueType | null;
  source?: TicketSource;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  escalation_target?: TicketEscalationTarget;
  escalate_csirt?: boolean;
  assignee_id?: number | null;
}

export interface UpdateTicketStatusPayload {
  status?: TicketStatus;
  escalate_csirt?: boolean;
  escalation_target?: TicketEscalationTarget;
  priority?: TicketPriority;
  assignee_id?: number | null;
  clear_assignee?: boolean;
  note?: string;
}

export interface TicketCommentPayload {
  note: string;
}

/** Data prefill 1-klik dari Pilar 1 (Health Check), Pilar 2 (Data Hygiene), atau Pilar 3 (Similarity). */
export interface TicketPrefill {
  service_id: number;
  service_label?: string;
  service_opd?: string;
  /** Pilihan layanan terbatas (mis. Layanan A vs Layanan B dari SimilarityPage). */
  service_choices?: Array<{ id: number; name: string; opd_name: string }>;
  health_check_id?: number | null;
  similarity_pair_id?: number | null;
  hygiene_issue_type?: HygieneIssueType | null;
  source: TicketSource;
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  description: string;
  suggest_csirt?: boolean;
}

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Rendah',
  medium: 'Sedang',
  high: 'Tinggi',
  critical: 'Kritis',
};

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  downtime: 'Downtime / Gangguan',
  ssl: 'Sertifikat SSL/TLS',
  content_anomaly: 'Anomali Konten / Keamanan',
  data_hygiene: 'Kebersihan Data (Hygiene)',
  rationalization: 'Rasionalisasi / Kemiripan',
  other: 'Lainnya',
};

export const TICKET_SOURCE_LABELS: Record<TicketSource, string> = {
  manual: 'Input Manual',
  health_check: 'Pilar 1 · Health Check',
  data_hygiene: 'Pilar 2 · Data Hygiene',
  similarity: 'Pilar 3 · Kemiripan Fungsi',
};

export const ESCALATION_TARGET_LABELS: Record<TicketEscalationTarget, string> = {
  pic_opd: 'PIC OPD',
  admin_pemdigi: 'Admin Pemdigi',
  bekasikab_csirt: 'BEKASIKAB-CSIRT',
};

export const TICKET_LOG_ACTION_LABELS: Record<TicketLogAction, string> = {
  created: 'Tiket Dibuat',
  status_changed: 'Perubahan Status',
  assigned: 'Penugasan',
  escalated: 'Eskalasi',
  priority_changed: 'Perubahan Prioritas',
  commented: 'Catatan Tindak Lanjut',
};
