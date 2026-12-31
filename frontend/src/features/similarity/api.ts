import { apiClient } from '../../lib/api-client';
import type {
  SimilarityListMeta,
  SimilarityPair,
  SimilarityPairFilter,
  SimilarityReviewPayload,
  SimilarityRunStatus,
} from './types';

function toQuery(filter: SimilarityPairFilter): string {
  const params = new URLSearchParams();
  if (filter.category) params.set('category', filter.category);
  if (filter.review_status) params.set('review_status', filter.review_status);
  if (filter.search) params.set('search', filter.search);
  if (filter.page) params.set('page', String(filter.page));
  if (filter.per_page) params.set('per_page', String(filter.per_page));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function runSimilarityAnalysis() {
  return apiClient.post<SimilarityRunStatus>('/similarity/run');
}

export function fetchSimilarityRunStatus(signal?: AbortSignal) {
  return apiClient.get<SimilarityRunStatus>('/similarity/status', { signal });
}

export function fetchSimilarityPairs(filter: SimilarityPairFilter, signal?: AbortSignal) {
  return apiClient.get<SimilarityPair[], SimilarityListMeta>(`/similarity/pairs${toQuery(filter)}`, { signal });
}

export function reviewSimilarityPair(id: number, payload: SimilarityReviewPayload) {
  return apiClient.patch<SimilarityPair>(`/similarity/pairs/${id}/review`, payload);
}
