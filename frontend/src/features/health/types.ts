/** Bentuk `data` dari GET /api/v1/health (cermin service.HealthReport di backend). */
export interface DatabaseHealth {
  status: 'up';
  latency_ms: number;
  server_version: string;
  schema_ready: boolean;
  missing_tables: string[];
}

export interface SchedulerHealth {
  enabled: boolean;
  interval_minutes?: number;
  last_batch_started_at?: string;
  last_batch_finished_at?: string;
  last_batch_error?: string;
  stale: boolean;
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  version?: string;
  server_time?: string;
  database?: DatabaseHealth;
  scheduler?: SchedulerHealth;
}
