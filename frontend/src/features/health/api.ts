import { apiClient } from '../../lib/api-client';
import type { HealthReport } from './types';

export function fetchHealth(signal?: AbortSignal) {
  return apiClient.get<HealthReport>('/health', { signal });
}
