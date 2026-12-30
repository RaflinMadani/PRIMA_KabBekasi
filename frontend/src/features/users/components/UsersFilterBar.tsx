import { RotateCcw, Search } from 'lucide-react';
import type { AuthProvider, UserRole } from '../../auth/types';

interface UsersFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  role: UserRole | '';
  onRoleChange: (value: UserRole | '') => void;
  opd: string;
  onOpdChange: (value: string) => void;
  isActive: 'true' | 'false' | '';
  onIsActiveChange: (value: 'true' | 'false' | '') => void;
  authProvider: AuthProvider | '';
  onAuthProviderChange: (value: AuthProvider | '') => void;
  opdOptions: string[];
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

export default function UsersFilterBar({
  search,
  onSearchChange,
  role,
  onRoleChange,
  opd,
  onOpdChange,
  isActive,
  onIsActiveChange,
  authProvider,
  onAuthProviderChange,
  opdOptions,
  hasActiveFilters,
  onResetFilters,
}: UsersFilterBarProps) {
  return (
    <section
      aria-label="Filter daftar pengguna"
      className="rounded-xl border border-line bg-surface p-4"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <label htmlFor="users-search" className="mb-1 block text-xs font-medium text-ink-muted">
            Cari Pengguna
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              id="users-search"
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Username, nama lengkap, email, atau OPD..."
              className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand"
            />
          </div>
        </div>

        <div className="xl:col-span-2">
          <label htmlFor="users-filter-role" className="mb-1 block text-xs font-medium text-ink-muted">
            Peran
          </label>
          <select
            id="users-filter-role"
            value={role}
            onChange={(e) => onRoleChange(e.target.value as UserRole | '')}
            className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
          >
            <option value="">Semua Peran</option>
            <option value="admin_kominfo">Admin Kominfo</option>
            <option value="tim_csirt">Tim CSIRT</option>
            <option value="operator_opd">Operator OPD</option>
          </select>
        </div>

        <div className="xl:col-span-2">
          <label htmlFor="users-filter-opd" className="mb-1 block text-xs font-medium text-ink-muted">
            OPD / Unit
          </label>
          <select
            id="users-filter-opd"
            value={opd}
            onChange={(e) => onOpdChange(e.target.value)}
            className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
          >
            <option value="">Semua OPD</option>
            {opdOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="xl:col-span-2">
          <label htmlFor="users-filter-status" className="mb-1 block text-xs font-medium text-ink-muted">
            Status Akun
          </label>
          <select
            id="users-filter-status"
            value={isActive}
            onChange={(e) => onIsActiveChange(e.target.value as 'true' | 'false' | '')}
            className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
          >
            <option value="">Semua Status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </select>
        </div>

        <div className="xl:col-span-2">
          <label htmlFor="users-filter-provider" className="mb-1 block text-xs font-medium text-ink-muted">
            Metode Login
          </label>
          <select
            id="users-filter-provider"
            value={authProvider}
            onChange={(e) => onAuthProviderChange(e.target.value as AuthProvider | '')}
            className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
          >
            <option value="">Semua Metode</option>
            <option value="local">Lokal</option>
            <option value="sso">SSO</option>
          </select>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="mt-3 flex justify-end border-t border-line pt-3">
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Filter</span>
          </button>
        </div>
      )}
    </section>
  );
}
