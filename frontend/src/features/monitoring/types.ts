export type HealthCheckStatus = 'up' | 'degraded' | 'down' | 'anomaly' | 'error' | 'skipped';

export interface HealthCheckRecord {
  id: number;
  service_id: number;
  checked_at: string;
  status: HealthCheckStatus;
  http_status_code: number | null;
  latency_ms: number | null;
  final_url: string | null;
  ssl_issuer: string | null;
  ssl_expires_at: string | null;
  ssl_days_remaining: number | null;
  page_title: string | null;
  anomaly_flags: string[];
  error_message: string | null;
  trigger_source: 'scheduler' | 'manual';
  triggered_by: number | null;
}

export interface StatusCounts {
  up: number;
  degraded: number;
  down: number;
  anomaly: number;
  error: number;
  skipped: number;
  unchecked: number;
}

export interface BatchRunStatus {
  running: boolean;
  trigger_source?: string;
  total: number;
  completed: number;
  started_at: string | null;
  finished_at: string | null;
  counts: StatusCounts;
}

export interface PriorityIssueItem {
  service_id: number;
  service_name: string;
  acronym: string | null;
  opd_name: string;
  url: string | null;
  last_health_status: HealthCheckStatus | null;
  http_status_code: number | null;
  latency_ms: number | null;
  ssl_issuer: string | null;
  ssl_expires_at: string | null;
  ssl_days_remaining: number | null;
  anomaly_flags: string[];
  error_message: string | null;
  checked_at: string | null;
  issue_types: string[];
}

export interface DashboardTicketSummary {
  open: number;
  in_progress: number;
  active_total: number;
  resolved: number;
  closed: number;
  escalated_csirt: number;
}

export interface DashboardSummary {
  total_active_services: number;
  monitorable_services: number;
  status_counts: StatusCounts;
  ssl_critical_count: number;
  ssl_expired_count: number;
  anomaly_count: number;
  last_run_at: string | null;
  priority_issues: PriorityIssueItem[];
  ticket_summary: DashboardTicketSummary;
  batch_status: BatchRunStatus;
}

export const HEALTH_STATUS_LABELS: Record<HealthCheckStatus, string> = {
  up: 'UP',
  degraded: 'Lambat',
  down: 'DOWN',
  anomaly: 'Anomali',
  error: 'Error',
  skipped: 'Dilewati',
};

export const ISSUE_TYPE_LABELS: Record<string, string> = {
  anomaly: 'Anomali Konten',
  down: 'Layanan DOWN',
  ssl_expired: 'SSL Kedaluwarsa',
  ssl_critical: 'SSL < 30 Hari',
  error: 'Gagal Cek',
  degraded: 'Lambat / Terbatas',
};
