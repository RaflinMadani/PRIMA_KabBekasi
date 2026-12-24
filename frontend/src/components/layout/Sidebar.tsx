import { Radar, X } from 'lucide-react';
import { NavLink } from 'react-router';
import { catalogNavItem, dashboardNavItem, pillarNavItems, type NavItem } from '../../config/navigation';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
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
          'flex cursor-pointer select-none items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          isActive ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-300 hover:bg-slate-800 hover:text-white',
        ].join(' ')
      }
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{item.label}</span>
    </NavLink>
  );
}

export default function Sidebar({ open, onClose }: SidebarProps) {
  return (
    <>
      {/* Overlay untuk layar kecil */}
      <div
        className={`fixed inset-0 z-30 bg-slate-900/50 lg:hidden print:hidden ${open ? 'block' : 'hidden'}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={[
          'fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 select-none flex-col bg-slate-900 transition-transform lg:sticky lg:top-0 lg:translate-x-0 print:hidden',
          open ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        aria-label="Navigasi utama"
      >
        <div className="flex h-16 shrink-0 cursor-default items-center justify-between border-b border-slate-800 px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 ring-1 ring-sky-400/30">
              <Radar className="h-5 w-5 text-sky-400" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <p className="text-base font-bold tracking-wide text-white">PRIMA</p>
              <p className="text-[11px] text-slate-400">Kabupaten Bekasi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-slate-400 hover:text-white lg:hidden"
            aria-label="Tutup navigasi"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
          <div className="space-y-1">
            <NavEntry item={dashboardNavItem} onNavigate={onClose} />
            <NavEntry item={catalogNavItem} onNavigate={onClose} />
          </div>
          <div>
            <p className="cursor-default px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Pemantauan &amp; Audit
            </p>
            <div className="space-y-1">
              {pillarNavItems.map((item) => (
                <NavEntry key={item.path} item={item} onNavigate={onClose} />
              ))}
            </div>
          </div>
        </nav>

        <div className="shrink-0 cursor-default border-t border-slate-800 px-4 py-4">
          <div className="flex items-center justify-center rounded-xl bg-white/95 px-3 py-2.5 shadow-sm ring-1 ring-white/10">
            <img
              src="/logo-diskominfo.png"
              alt="Diskominfosantik Kabupaten Bekasi"
              draggable={false}
              className="h-9 w-auto max-w-full object-contain"
            />
          </div>
        </div>
      </aside>
    </>
  );
}
