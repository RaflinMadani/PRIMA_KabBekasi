import { Radar, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router';
import { catalogNavItem, dashboardNavItem, pillarNavItems, type NavItem } from '../../config/navigation';

interface SidebarProps {
  open: boolean;
  onClose: (restoreFocus?: boolean) => void;
}

function NavEntry({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      end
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
  const closeButtonRef = useRef<HTMLButtonElement>(null);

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
        <div className="flex h-16 shrink-0 cursor-default items-center justify-between border-b border-sidebar-border px-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-active ring-1 ring-sidebar-accent/45">
              <Radar className="h-5 w-5 text-sidebar-accent-bright" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <p className="font-display text-base font-bold tracking-tight text-sidebar-ink-active">
                PRIMA
              </p>
              <p className="text-[11px] font-medium text-sidebar-muted">Kabupaten Bekasi</p>
            </div>
          </div>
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

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Menu konsol PRIMA">
          <div>
            <p className="cursor-default px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">
              Utama
            </p>
            <div className="space-y-1">
              <NavEntry item={dashboardNavItem} onNavigate={() => onClose(false)} />
              <NavEntry item={catalogNavItem} onNavigate={() => onClose(false)} />
            </div>
          </div>

          <div>
            <p className="cursor-default px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">
              Pemantauan &amp; Audit
            </p>
            <div className="space-y-1">
              {pillarNavItems.map((item) => (
                <NavEntry key={item.path} item={item} onNavigate={() => onClose(false)} />
              ))}
            </div>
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
