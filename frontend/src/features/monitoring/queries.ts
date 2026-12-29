import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  checkSingleService,
  fetchBatchRunStatus,
  fetchDashboardSummary,
  fetchServiceHealthChecks,
  runAllHealthChecks,
} from './api';

export function useDashboardSummaryQuery() {
  return useQuery({
    queryKey: queryKeys.dashboard.summary(),
    queryFn: ({ signal }) => fetchDashboardSummary(signal).then((res) => res.data),
  });
}

export function useBatchRunStatusQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.monitoring.batchStatus(),
    queryFn: ({ signal }) => fetchBatchRunStatus(signal).then((res) => res.data),
    enabled,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.running === false ? false : 1500),
  });
}

export function useRunAllHealthChecksMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => runAllHealthChecks(),
    onSuccess: (res) => {
      queryClient.setQueryData(queryKeys.monitoring.batchStatus(), res.data);
      if (!res.data.running) {
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
        ]);
      }
    },
  });
}

export function useServiceHealthChecksQuery(
  serviceId: number,
  params: { page?: number; per_page?: number } = {},
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.monitoring.serviceHealthChecks(serviceId, params),
    queryFn: ({ signal }) => fetchServiceHealthChecks(serviceId, params, signal),
    enabled: enabled && Number.isInteger(serviceId) && serviceId > 0,
    placeholderData: keepPreviousData,
  });
}

export function useCheckSingleServiceMutation(serviceId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => checkSingleService(serviceId),
    onSuccess: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.services.detail(serviceId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.services.lists() }),
        queryClient.invalidateQueries({ queryKey: ['monitoring', 'service-health-checks', serviceId] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
      ]);
    },
  });
}
