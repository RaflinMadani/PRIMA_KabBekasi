import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../../lib/api-client';
import { queryKeys } from '../../lib/query-keys';
import { fetchHealth } from './api';
import type { HealthReport } from './types';

type HealthState =
  | { status: 'loading' }
  | { status: 'success'; report: HealthReport; message: string; checkedAt: Date }
  | { status: 'error'; error: ApiError; checkedAt: Date };

/** Memanggil GET /api/v1/health dan menyediakan fungsi refresh manual. */
export function useHealth() {
  const query = useQuery({
    queryKey: queryKeys.health.all,
    queryFn: ({ signal }) => fetchHealth(signal),
    staleTime: 0,
  });

  const state: HealthState = useMemo(() => {
    if (query.isPending || query.isFetching) {
      return { status: 'loading' };
    }
    if (query.isError) {
      const apiError =
        query.error instanceof ApiError
          ? query.error
          : new ApiError('UNKNOWN_ERROR', 'Terjadi kesalahan tak terduga', 0);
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
  }, [query.data, query.dataUpdatedAt, query.error, query.errorUpdatedAt, query.isError, query.isFetching, query.isPending]);

  const refresh = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return { state, refresh };
}
