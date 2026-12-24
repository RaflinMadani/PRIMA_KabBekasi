import { apiClient } from '../../lib/api-client';
import type { PaginationMeta } from '../services/types';
import type { HygieneIssue, HygieneIssueFilter, HygieneSummary } from './types';

function toQuery(filter: HygieneIssueFilter): string {
  const params = new URLSearchParams();
  if (filter.issue_type) params.set('issue_type', filter.issue_type);
  if (filter.opd_name) params.set('opd_name', filter.opd_name);
  if (filter.search) params.set('search', filter.search);
  if (filter.page) params.set('page', String(filter.page));
  if (filter.per_page) params.set('per_page', String(filter.per_page));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function fetchHygieneSummary(signal?: AbortSignal) {
  return apiClient.get<HygieneSummary>('/hygiene/summary', { signal });
}

export function fetchHygieneIssues(filter: HygieneIssueFilter, signal?: AbortSignal) {
  return apiClient.get<HygieneIssue[], PaginationMeta>(`/hygiene/issues${toQuery(filter)}`, { signal });
}
