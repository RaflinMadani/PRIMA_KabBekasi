import { ShieldCheck, X } from 'lucide-react';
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
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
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
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 transition-transform lg:static lg:translate-x-0 print:hidden',
          open ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        aria-label="Navigasi utama"
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-sky-400" aria-hidden="true" />
            <div className="leading-tight">
              <p className="text-base font-bold tracking-wide text-white">PRIMA</p>
              <p className="text-[11px] text-slate-400">Kabupaten Bekasi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:text-white lg:hidden"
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
            <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">4 Pilar</p>
            <div className="space-y-1">
              {pillarNavItems.map((item) => (
                <NavEntry key={item.path} item={item} onNavigate={onClose} />
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t border-slate-800 px-5 py-4 text-[11px] leading-relaxed text-slate-500">
          Diskominfosantik
          <br />
          Kabupaten Bekasi
        </div>
      </aside>
    </>
  );
}
