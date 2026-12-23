import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../lib/api-client';
import { fetchHealth } from './api';
import type { HealthReport } from './types';

type HealthState =
  | { status: 'loading' }
  | { status: 'success'; report: HealthReport; message: string; checkedAt: Date }
  | { status: 'error'; error: ApiError; checkedAt: Date };

/** Memanggil GET /api/v1/health dan menyediakan fungsi refresh manual. */
export function useHealth() {
  const [state, setState] = useState<HealthState>({ status: 'loading' });
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState({ status: 'loading' });
    try {
      const res = await fetchHealth(controller.signal);
      setState({ status: 'success', report: res.data, message: res.message, checkedAt: new Date() });
    } catch (err) {
      if (controller.signal.aborted) return;
      const apiError =
        err instanceof ApiError ? err : new ApiError('UNKNOWN_ERROR', 'Terjadi kesalahan tak terduga', 0);
      setState({ status: 'error', error: apiError, checkedAt: new Date() });
    }
  }, []);

  useEffect(() => {
    void load();
    return () => controllerRef.current?.abort();
  }, [load]);

  return { state, refresh: load };
}
