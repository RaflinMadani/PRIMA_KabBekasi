import { apiClient } from '../../lib/api-client';
import type {
  CSVImportResult,
  PaginationMeta,
  ServiceItem,
  ServiceListQuery,
  ServicePayload,
} from './types';

function toQueryString(query: ServiceListQuery): string {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.per_page) params.set('per_page', String(query.per_page));
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.category) params.set('category', query.category);
  if (query.opd) params.set('opd', query.opd);
  if (query.lifecycle_status) params.set('lifecycle_status', query.lifecycle_status);
  if (query.health_status) params.set('health_status', query.health_status);
  if (query.include_archived) params.set('include_archived', 'true');
  const s = params.toString();
  return s ? `?${s}` : '';
}

export function fetchServices(query: ServiceListQuery, signal?: AbortSignal) {
  return apiClient.get<ServiceItem[], PaginationMeta>(`/services${toQueryString(query)}`, { signal });
}

export function fetchServiceOPDs(signal?: AbortSignal) {
  return apiClient.get<string[]>('/services/opds', { signal });
}

export function fetchServiceById(id: number, signal?: AbortSignal) {
  return apiClient.get<ServiceItem>(`/services/${id}`, { signal });
}

export function createService(payload: ServicePayload) {
  return apiClient.post<ServiceItem>('/services', payload);
}

export function updateService(id: number, payload: ServicePayload) {
  return apiClient.put<ServiceItem>(`/services/${id}`, payload);
}

export function archiveService(id: number) {
  return apiClient.delete<ServiceItem>(`/services/${id}`);
}

export function importServicesCSV(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return apiClient.post<CSVImportResult>('/services/import-csv', formData, { timeoutMs: 60_000 });
}
