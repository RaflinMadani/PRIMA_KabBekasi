import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

export type ToastVariant = 'success' | 'info' | 'error';

export interface ToastAction {
  label: string;
  to: string;
}

export interface ToastOptions {
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
  action?: ToastAction;
}

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  durationMs: number;
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (input: string | ToastOptions, variant?: ToastVariant) => void;
  dismissToast: (id: number) => void;
}

const DEFAULT_DURATION_MS = 4500;
const MAX_VISIBLE_TOASTS = 3;

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; iconWrap: string; icon: typeof CheckCircle2 }
> = {
  success: {
    border: 'border-status-up-border',
    iconWrap: 'bg-status-up-bg text-status-up',
    icon: CheckCircle2,
  },
  info: {
    border: 'border-brand-border',
    iconWrap: 'bg-brand-soft text-brand',
    icon: Info,
  },
  error: {
    border: 'border-status-down-border',
    iconWrap: 'bg-status-down-bg text-status-down',
    icon: XCircle,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const clearTimer = useCallback((id: number) => {
    const handle = timersRef.current.get(id);
    if (handle !== undefined) {
      window.clearTimeout(handle);
      timersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: number) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const scheduleDismiss = useCallback(
    (id: number, durationMs: number) => {
      clearTimer(id);
      const handle = window.setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      timersRef.current.set(id, handle);
    },
    [clearTimer],
  );

  const showToast = useCallback(
    (input: string | ToastOptions, variantArg?: ToastVariant) => {
      const options: ToastOptions =
        typeof input === 'string' ? { message: input, variant: variantArg } : input;
      const message = options.message.trim();
      if (!message) return;

      const id = nextIdRef.current++;
      const item: ToastItem = {
        id,
        message,
        variant: options.variant ?? 'success',
        durationMs: options.durationMs ?? DEFAULT_DURATION_MS,
        action: options.action,
      };

      setToasts((prev) => {
        const next = [...prev, item];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
          evicted.forEach((old) => clearTimer(old.id));
          return next.slice(-MAX_VISIBLE_TOASTS);
        }
        return next;
      });
      scheduleDismiss(id, item.durationMs);
    },
    [clearTimer, scheduleDismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((handle) => window.clearTimeout(handle));
      timers.clear();
    };
  }, []);

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4 print:hidden"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              role={item.variant === 'error' ? 'alert' : 'status'}
              onMouseEnter={() => clearTimer(item.id)}
              onMouseLeave={() => scheduleDismiss(item.id, 2500)}
              className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border bg-surface px-4 py-3 text-sm text-ink shadow-md ${style.border}`}
            >
              <span
                className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${style.iconWrap}`}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-snug text-ink">{item.message}</p>
                {item.action && (
                  <Link
                    to={item.action.to}
                    onClick={() => dismissToast(item.id)}
                    className="mt-1 inline-flex text-xs font-semibold text-brand-ink transition-colors duration-150 hover:text-brand-hover hover:underline"
                  >
                    {item.action.label}
                  </Link>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Tutup notifikasi"
                className="-mr-1 -mt-1 inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink active:bg-line"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast harus dipanggil di dalam ToastProvider');
  }
  return ctx;
}
