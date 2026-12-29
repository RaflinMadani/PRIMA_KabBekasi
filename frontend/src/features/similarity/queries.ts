import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { fetchSimilarityPairs, reviewSimilarityPair, runSimilarityAnalysis } from './api';
import type { SimilarityPairFilter, SimilarityReviewPayload } from './types';

export function useSimilarityPairsQuery(filter: SimilarityPairFilter) {
  return useQuery({
    queryKey: queryKeys.similarity.pairs(filter),
    queryFn: ({ signal }) => fetchSimilarityPairs(filter, signal),
    placeholderData: keepPreviousData,
  });
}

export function useRunSimilarityAnalysisMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => runSimilarityAnalysis(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.similarity.all });
    },
  });
}

export function useReviewSimilarityPairMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ pairId, payload }: { pairId: number; payload: SimilarityReviewPayload }) =>
      reviewSimilarityPair(pairId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.similarity.all });
    },
  });
}
