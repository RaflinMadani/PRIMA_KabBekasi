import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router';
import { navItems, type NavItem } from '../../config/navigation';
import { useAuth } from '../../features/auth/AuthContext';

interface SidebarProps {
  open: boolean;
  onClose: (restoreFocus?: boolean) => void;
}

function NavEntry({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        [
          'group relative flex min-h-11 select-none items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150',
          isActive
            ? 'bg-sidebar-active font-semibold text-sidebar-ink-active'
            : 'font-medium text-sidebar-ink hover:bg-sidebar-hover hover:text-sidebar-ink-active active:bg-sidebar-active',
        ].join(' ')
      }
    >
      {({ isActive }) => (
        <>
          <span
            aria-hidden="true"
            className={[
              'absolute left-0 top-2 bottom-2 w-0.5 rounded-r transition-opacity duration-150',
              isActive ? 'bg-sidebar-accent-bright opacity-100' : 'opacity-0',
            ].join(' ')}
          />
          <Icon
            className={[
              'h-4 w-4 shrink-0 transition-colors duration-150',
              isActive
                ? 'text-sidebar-accent-bright'
                : 'text-sidebar-muted group-hover:text-sidebar-ink-active',
            ].join(' ')}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

export default function Sidebar({ open, onClose }: SidebarProps) {
  const { user } = useAuth();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const visibleNavItems = navItems.filter(
    (item) => !item.allowedRoles || (user !== null && item.allowedRoles.includes(user.role)),
  );

  useEffect(() => {
    if (!open) return;

    closeButtonRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose(true);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-sidebar/60 lg:hidden print:hidden ${open ? 'block' : 'hidden'}`}
        onClick={() => onClose(true)}
        aria-hidden="true"
      />
      <aside
        id="primary-sidebar"
        data-surface="dark"
        className={[
          'fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 select-none flex-col border-r border-sidebar-border bg-sidebar transition-transform duration-150 lg:sticky lg:top-0 lg:visible lg:translate-x-0 print:hidden',
          open ? 'visible translate-x-0' : 'invisible -translate-x-full',
        ].join(' ')}
        aria-label="Navigasi utama"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
          <Link
            to="/"
            onClick={() => onClose(false)}
            title="Kembali ke Dashboard"
            className="flex cursor-pointer select-none items-center gap-2.5 rounded-lg py-1 pr-2 transition-opacity duration-150 hover:opacity-90"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-canvas p-1 ring-1 ring-white/15">
              <picture className="h-full w-full">
                <source srcSet="/logo-prima-mark.webp" type="image/webp" />
                <img
                  src="/logo-prima-mark.png"
                  alt=""
                  width={256}
                  height={256}
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              </picture>
            </span>
            <span className="font-display text-base font-bold tracking-tight text-sidebar-ink-active">
              PRIMA
            </span>
          </Link>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => onClose(true)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sidebar-ink hover:bg-sidebar-hover hover:text-sidebar-ink-active lg:hidden"
            aria-label="Tutup navigasi"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Menu konsol PRIMA">
          <div className="space-y-1">
            {visibleNavItems.map((item) => (
              <NavEntry key={item.path} item={item} onNavigate={() => onClose(false)} />
            ))}
          </div>
        </nav>

        <div className="shrink-0 cursor-default border-t border-sidebar-border px-4 py-4">
          <div className="flex items-center justify-center rounded-lg bg-surface-elevated px-3 py-2.5">
            <img
              src="/logo-diskominfo.png"
              alt="Diskominfosantik Kabupaten Bekasi"
              width={576}
              height={200}
              draggable={false}
              className="h-9 w-auto max-w-full object-contain"
            />
          </div>
        </div>
      </aside>
    </>
  );
}
