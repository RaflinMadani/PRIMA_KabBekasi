import { LogOut, Menu, UserCircle2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../features/auth/AuthContext';
import { ROLE_LABELS } from '../../features/auth/types';

interface HeaderProps {
  title: string;
  onToggleSidebar: () => void;
}

export default function Header({ title, onToggleSidebar }: HeaderProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <header className="z-20 flex h-16 shrink-0 items-center gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6 lg:px-8 print:hidden">
      <button
        type="button"
        onClick={onToggleSidebar}
        className="cursor-pointer rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
        aria-label="Buka navigasi"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold text-slate-900">{title}</h1>
      </div>

      {user && (
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 text-right sm:flex">
            <UserCircle2 className="h-5 w-5 text-slate-400" aria-hidden="true" />
            <p className="text-xs font-semibold text-slate-800">
              {user.full_name.trim() || ROLE_LABELS[user.role]}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      )}
    </header>
  );
}
