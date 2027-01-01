import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  LogOut,
  Menu,
  RefreshCw,
  UserCircle2,
  XCircle,
} from 'lucide-react';
import { useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../features/auth/AuthContext';
import { ROLE_LABELS } from '../../features/auth/types';
import { useHealth } from '../../features/health/useHealth';
import { getFriendlyErrorMessage } from '../../lib/error-messages';

interface HeaderProps {
  sidebarOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onToggleSidebar: () => void;
}

function ServerStatusPill() {
  const { state, refresh } = useHealth();

  let indicator = (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      <span className="truncate">Memeriksa server...</span>
    </span>
  );

  if (state.status === 'success' && state.report.status === 'ok') {
    const latency =
      typeof state.report.database?.latency_ms === 'number'
        ? state.report.database.latency_ms.toFixed(0)
        : null;
    indicator = (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-status-up">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">
          <span className="hidden sm:inline">Server terhubung normal</span>
          <span className="sm:hidden">Server normal</span>
          {latency !== null && (
            <>
              {' '}
              (<span className="font-mono tabular-nums">{latency} ms</span>)
            </>
          )}
        </span>
      </span>
    );
  } else if (state.status === 'success') {
    indicator = (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-status-warn">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">Konfigurasi data server belum lengkap</span>
      </span>
    );
  } else if (state.status === 'error') {
    const errorMessage = getFriendlyErrorMessage(
      state.error,
      'Tidak dapat memeriksa status server.',
    );
    indicator = (
      <span
        className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-status-down"
        title={errorMessage}
      >
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{errorMessage}</span>
      </span>
    );
  }

  return (
    <div
      className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-line bg-surface-subtle/85 py-0.5 pl-3 pr-1 print:hidden"
      aria-live="polite"
    >
      {indicator}
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={state.status === 'loading'}
        title="Periksa ulang status server"
        aria-label="Periksa ulang status server"
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-surface hover:text-ink active:bg-line disabled:opacity-50 sm:min-h-7 sm:min-w-7"
      >
        <RefreshCw
          className={`h-3.5 w-3.5 ${state.status === 'loading' ? 'animate-spin motion-reduce:animate-none' : ''}`}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

export default function Header({
  sidebarOpen,
  menuButtonRef,
  onToggleSidebar,
}: HeaderProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  const displayName = user?.full_name.trim() || (user ? ROLE_LABELS[user.role] : '');

  return (
    <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 sm:gap-4 sm:px-6 lg:px-8 print:hidden">
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onToggleSidebar}
        aria-expanded={sidebarOpen}
        aria-controls="primary-sidebar"
        aria-label={sidebarOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line lg:hidden"
      >
        <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Menu</span>
      </button>

      <div className="flex min-w-0 flex-1 items-center">
        <ServerStatusPill />
      </div>

      {user && (
        <div className="flex shrink-0 items-center gap-3">
          <div className="hidden items-center gap-2 text-right sm:flex">
            <p className="text-xs font-semibold text-ink">{displayName}</p>
            <UserCircle2 className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            aria-label="Keluar dari akun"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line disabled:opacity-60"
          >
            {loggingOut ? (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-ink-muted motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <LogOut className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{loggingOut ? 'Keluar...' : 'Keluar'}</span>
          </button>
        </div>
      )}
    </header>
  );
}
