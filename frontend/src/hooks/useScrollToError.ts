import { useCallback, useEffect, useRef, useState } from 'react';

export function scrollAndFocusError(element: HTMLElement | null): void {
  if (!element) return;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  element.scrollIntoView({
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
    block: 'center',
  });

  if (typeof element.focus === 'function') {
    element.focus({ preventScroll: true });
  }
}

export function useScrollToError<T extends HTMLElement = HTMLDivElement>(
  error: unknown,
  trigger?: number | string | null,
  enabled = true,
) {
  const ref = useRef<T | null>(null);
  const hasError = Boolean(error);

  useEffect(() => {
    if (!enabled || !hasError) return;

    const frameId = window.requestAnimationFrame(() => {
      scrollAndFocusError(ref.current);
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [enabled, hasError, error, trigger]);

  return ref;
}

export function useErrorAlert(initialError: string | null = null) {
  const [state, setState] = useState<{ message: string | null; trigger: number }>({
    message: initialError,
    trigger: initialError ? 1 : 0,
  });

  const setError = useCallback((message: string | null) => {
    setState((prev) =>
      message
        ? { message, trigger: prev.trigger + 1 }
        : { message: null, trigger: prev.trigger },
    );
  }, []);

  const clearError = useCallback(() => {
    setState((prev) => (prev.message === null ? prev : { message: null, trigger: prev.trigger }));
  }, []);

  return {
    error: state.message,
    errorTrigger: state.trigger,
    setError,
    clearError,
  };
}
