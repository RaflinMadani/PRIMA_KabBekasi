import { Loader2 } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext';
import type { UserRole } from './types';

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  allowPasswordChange?: boolean;
}

export default function ProtectedRoute({ allowedRoles, allowPasswordChange = false }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-dvh items-center justify-center bg-canvas px-4"
      >
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-5 py-3.5 text-sm font-medium text-ink-muted">
          <Loader2
            className="h-5 w-5 shrink-0 animate-spin text-brand motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>Memverifikasi sesi pengguna...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  if (user.must_change_password && !allowPasswordChange && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
