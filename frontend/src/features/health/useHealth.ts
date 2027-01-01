import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../lib/api-client';
import { getFriendlyErrorMessage } from '../../lib/error-messages';
import { queryKeys } from '../../lib/query-keys';
import { fetchHealth } from './api';
import type { HealthReport } from './types';

type HealthState =
  | { status: 'loading' }
  | { status: 'success'; report: HealthReport; message: string; checkedAt: Date }
  | { status: 'error'; error: ApiError; checkedAt: Date };

let wasServerOffline = false;

/** Memanggil GET /api/v1/health dan menyediakan status koneksi terpusat. */
export function useHealth() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.health.all,
    queryFn: ({ signal }) => fetchHealth(signal),
    staleTime: 10_000,
  });

  const isServerOffline = query.isError;
  const isChecking = query.isPending || query.isFetching;
  const isServerOnline = !query.isPending && !query.isError && Boolean(query.data);

  useEffect(() => {
    if (isServerOffline) {
      wasServerOffline = true;
      return;
    }
    if (isServerOnline && wasServerOffline) {
      wasServerOffline = false;
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== queryKeys.health.all[0],
        refetchType: 'active',
      });
    }
  }, [isServerOffline, isServerOnline, queryClient]);

  const state: HealthState = useMemo(() => {
    if (isChecking) {
      return { status: 'loading' };
    }
    if (query.isError) {
      const apiError =
        query.error instanceof ApiError
          ? query.error
          : new ApiError(
              'UNKNOWN_ERROR',
              getFriendlyErrorMessage(query.error, 'Tidak dapat memeriksa status server.'),
              0,
            );
      return {
        status: 'error',
        error: apiError,
        checkedAt: new Date(query.errorUpdatedAt || Date.now()),
      };
    }
    return {
      status: 'success',
      report: query.data.data,
      message: query.data.message,
      checkedAt: new Date(query.dataUpdatedAt || Date.now()),
    };
  }, [
    isChecking,
    query.data,
    query.dataUpdatedAt,
    query.error,
    query.errorUpdatedAt,
    query.isError,
  ]);

  const refetch = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return {
    state,
    isServerOffline,
    isChecking,
    refresh: refetch,
    refetch,
  };
}
