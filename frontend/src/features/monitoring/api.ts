import { apiClient } from '../../lib/api-client';
import type { PaginationMeta } from '../services/types';
import type { BatchRunStatus, DashboardSummary, HealthCheckRecord } from './types';

export function fetchDashboardSummary(signal?: AbortSignal) {
  return apiClient.get<DashboardSummary>('/dashboard/summary', { signal });
}

export function runAllHealthChecks() {
  return apiClient.post<BatchRunStatus>('/health-checks/run-all');
}

export function fetchBatchRunStatus(signal?: AbortSignal) {
  return apiClient.get<BatchRunStatus>('/health-checks/status', { signal });
}

export function checkSingleService(serviceId: number) {
  return apiClient.post<HealthCheckRecord>(`/services/${serviceId}/check`, undefined, {
    timeoutMs: 45_000,
  });
}

export function fetchServiceHealthChecks(
  serviceId: number,
  params: { page?: number; per_page?: number } = {},
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.per_page) qs.set('per_page', String(params.per_page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiClient.get<HealthCheckRecord[], PaginationMeta>(`/services/${serviceId}/health-checks${suffix}`, {
    signal,
  });
}
