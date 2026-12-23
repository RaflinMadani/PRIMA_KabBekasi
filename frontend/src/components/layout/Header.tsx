import { LogIn, Menu } from 'lucide-react';
import { Link } from 'react-router';

interface HeaderProps {
  title: string;
  subtitle?: string;
  onToggleSidebar: () => void;
}

export default function Header({ title, subtitle, onToggleSidebar }: HeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onToggleSidebar}
        className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
        aria-label="Buka navigasi"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="hidden truncate text-xs text-slate-500 sm:block">{subtitle}</p>}
      </div>

      {/* Autentikasi belum aktif di Tahap 1: tampilkan status apa adanya. */}
      <div className="flex items-center gap-3">
        <span className="hidden rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200 sm:inline">
          Belum login
        </span>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          Masuk
        </Link>
      </div>
    </header>
  );
}
