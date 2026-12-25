import { LogOut, Menu, UserCircle2 } from 'lucide-react';
import type { RefObject } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../features/auth/AuthContext';
import { ROLE_LABELS } from '../../features/auth/types';

interface HeaderProps {
  title: string;
  sidebarOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onToggleSidebar: () => void;
}

export default function Header({
  title,
  sidebarOpen,
  menuButtonRef,
  onToggleSidebar,
}: HeaderProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const displayName = user?.full_name.trim() || (user ? ROLE_LABELS[user.role] : '');
  const roleLabel = user ? ROLE_LABELS[user.role] : '';
  const showSeparateRole = Boolean(user?.full_name.trim() && user.full_name.trim() !== roleLabel);

  return (
    <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 sm:gap-4 sm:px-6 lg:px-8 print:hidden">
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onToggleSidebar}
        aria-expanded={sidebarOpen}
        aria-controls="primary-sidebar"
        aria-label={sidebarOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line lg:hidden"
      >
        <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Menu</span>
      </button>

      <div className="min-w-0 flex-1">
        <h1 className="truncate font-display text-lg font-bold tracking-tight text-ink">
          {title}
        </h1>
      </div>

      {user && (
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2.5 text-right sm:flex">
            <div className="leading-tight">
              <p className="text-xs font-semibold text-ink">{displayName}</p>
              {showSeparateRole && (
                <p className="text-[11px] font-medium text-ink-muted">{roleLabel}</p>
              )}
            </div>
            <UserCircle2 className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Keluar dari akun"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-subtle active:bg-line"
          >
            <LogOut className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      )}
    </header>
  );
}
