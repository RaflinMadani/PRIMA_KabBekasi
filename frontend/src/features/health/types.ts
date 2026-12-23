/** Bentuk `data` dari GET /api/v1/health (cermin service.HealthReport di backend). */
export interface DatabaseHealth {
  status: 'up';
  latency_ms: number;
  server_version: string;
  schema_ready: boolean;
  missing_tables: string[];
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  version: string;
  server_time: string;
  database: DatabaseHealth;
}
