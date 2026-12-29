import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { fetchHygieneIssues, fetchHygieneSummary } from './api';
import type { HygieneIssueFilter } from './types';

export function useHygieneSummaryQuery() {
  return useQuery({
    queryKey: queryKeys.hygiene.summary(),
    queryFn: ({ signal }) => fetchHygieneSummary(signal).then((res) => res.data),
  });
}

export function useHygieneIssuesQuery(filter: HygieneIssueFilter) {
  return useQuery({
    queryKey: queryKeys.hygiene.issues(filter),
    queryFn: ({ signal }) => fetchHygieneIssues(filter, signal),
    placeholderData: keepPreviousData,
  });
}
