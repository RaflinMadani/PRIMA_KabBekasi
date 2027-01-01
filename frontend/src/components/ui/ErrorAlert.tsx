import { AlertCircle, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useScrollToError } from '../../hooks/useScrollToError';

interface ErrorAlertProps {
  message?: string | null;
  trigger?: number | string | null;
  icon?: 'none' | 'x-circle' | 'alert-circle';
  className?: string;
  children?: ReactNode;
  id?: string;
  autoScroll?: boolean;
}

export default function ErrorAlert({
  message,
  trigger,
  icon = 'none',
  className,
  children,
  id,
  autoScroll = true,
}: ErrorAlertProps) {
  const activeError = children ?? message;
  const errorKey = typeof activeError === 'string' ? activeError : Boolean(activeError);
  const alertRef = useScrollToError<HTMLDivElement>(errorKey, trigger, autoScroll);

  if (!activeError) return null;

  if (children) {
    return (
      <div ref={alertRef} id={id} role="alert" tabIndex={-1} className={className}>
        {children}
      </div>
    );
  }

  const baseClass =
    icon === 'none'
      ? 'rounded-lg bg-status-down-bg px-3.5 py-2.5 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border'
      : 'flex items-start gap-2 rounded-lg bg-status-down-bg px-4 py-3 text-sm font-medium text-status-down ring-1 ring-inset ring-status-down-border';

  return (
    <div
      ref={alertRef}
      id={id}
      role="alert"
      tabIndex={-1}
      className={className ? `${baseClass} ${className}` : baseClass}
    >
      {icon === 'x-circle' && <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
      {icon === 'alert-circle' && (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span>{message}</span>
    </div>
  );
}
