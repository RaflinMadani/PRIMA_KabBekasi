import { AlertCircle, ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw, Users } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../features/auth/AuthContext';
import type { AuthProvider, UserRole } from '../features/auth/types';
import { useServiceOPDsQuery } from '../features/services/queries';
import ResetPasswordModal from '../features/users/components/ResetPasswordModal';
import UserFormModal from '../features/users/components/UserFormModal';
import UsersFilterBar from '../features/users/components/UsersFilterBar';
import UsersTable from '../features/users/components/UsersTable';
import { useUpdateUserStatusMutation, useUsersQuery } from '../features/users/queries';
import type { UserRecord } from '../features/users/types';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { ApiError } from '../lib/api-client';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const [role, setRole] = useState<UserRole | ''>('');
  const [opd, setOpd] = useState('');
  const [isActive, setIsActive] = useState<'true' | 'false' | ''>('');
  const [authProvider, setAuthProvider] = useState<AuthProvider | ''>('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [resetTarget, setResetTarget] = useState<UserRecord | null>(null);

  const usersQuery = useUsersQuery({
    search: debouncedSearch,
    role,
    opd,
    is_active: isActive,
    auth_provider: authProvider,
    page,
    per_page: 20,
  });
  const opdsQuery = useServiceOPDsQuery();
  const statusMutation = useUpdateUserStatusMutation();

  const items = usersQuery.data?.data ?? [];
  const meta = usersQuery.data?.meta;
  const summary = meta?.summary;
  const hasActiveFilters = Boolean(searchInput.trim() || role || opd || isActive || authProvider);

  function resetFilters() {
    setSearchInput('');
    setRole('');
    setOpd('');
    setIsActive('');
    setAuthProvider('');
    setPage(1);
  }

  async function handleToggleStatus(target: UserRecord) {
    const nextState = !target.is_active;
    try {
      await statusMutation.mutateAsync({
        id: target.id,
        payload: { is_active: nextState },
      });
      showToast(
        nextState
          ? `Akun @${target.username} berhasil diaktifkan kembali.`
          : `Akun @${target.username} berhasil dinonaktifkan.`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Gagal memperbarui status akun.';
      showToast(msg, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Manajemen User
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Provisioning akun Admin Kominfo, Tim CSIRT, Operator OPD, serta kesiapan pemetaan SSO.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingUser(null);
            setFormOpen(true);
          }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Akun</span>
        </button>
      </div>

      {summary && (
        <section aria-label="Ringkasan akun pengguna" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-medium text-ink-muted">Total Akun</p>
            <p className="mt-1 font-mono text-2xl font-bold text-ink">{summary.total}</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {summary.active} aktif, {summary.inactive} nonaktif
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-medium text-ink-muted">Admin Kominfo</p>
            <p className="mt-1 font-mono text-2xl font-bold text-brand-ink">{summary.admin_count}</p>
            <p className="mt-0.5 text-xs text-ink-muted">Admin aktif</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-medium text-ink-muted">Tim CSIRT</p>
            <p className="mt-1 font-mono text-2xl font-bold text-status-warn">{summary.csirt_count}</p>
            <p className="mt-0.5 text-xs text-ink-muted">Personel aktif</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-medium text-ink-muted">Operator OPD</p>
            <p className="mt-1 font-mono text-2xl font-bold text-ink">{summary.operator_count}</p>
            <p className="mt-0.5 text-xs text-ink-muted">Operator aktif</p>
          </div>
          <div className="col-span-2 rounded-xl border border-line bg-surface p-4 lg:col-span-1">
            <p className="text-xs font-medium text-ink-muted">Akun SSO</p>
            <p className="mt-1 font-mono text-2xl font-bold text-ink">{summary.sso_count}</p>
            <p className="mt-0.5 text-xs text-ink-muted">Siap OAuth2/OIDC</p>
          </div>
        </section>
      )}

      <UsersFilterBar
        search={searchInput}
        onSearchChange={(v) => {
          setSearchInput(v);
          setPage(1);
        }}
        role={role}
        onRoleChange={(v) => {
          setRole(v);
          setPage(1);
        }}
        opd={opd}
        onOpdChange={(v) => {
          setOpd(v);
          setPage(1);
        }}
        isActive={isActive}
        onIsActiveChange={(v) => {
          setIsActive(v);
          setPage(1);
        }}
        authProvider={authProvider}
        onAuthProviderChange={(v) => {
          setAuthProvider(v);
          setPage(1);
        }}
        opdOptions={opdsQuery.data ?? []}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
      />

      {usersQuery.isLoading ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2.5 rounded-xl border border-line bg-surface py-14 text-sm text-ink-muted"
        >
          <Loader2 className="h-5 w-5 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />
          <span>Memuat daftar pengguna...</span>
        </div>
      ) : usersQuery.isError ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-status-down-border bg-status-down-bg p-8 text-center"
        >
          <AlertCircle className="h-6 w-6 text-status-down" aria-hidden="true" />
          <p className="text-sm font-medium text-status-down">
            {usersQuery.error instanceof ApiError
              ? usersQuery.error.message
              : 'Gagal memuat daftar pengguna.'}
          </p>
          <button
            type="button"
            onClick={() => void usersQuery.refetch()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-status-down-border bg-surface-elevated px-3.5 py-2 text-xs font-semibold text-status-down hover:bg-surface-subtle"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-surface py-14 text-center">
          <Users className="h-8 w-8 text-ink-muted/60" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink">Tidak ada akun yang cocok</p>
          <p className="text-xs text-ink-muted">
            Ubah kriteria pencarian atau reset filter untuk melihat seluruh akun.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 inline-flex min-h-9 items-center rounded-lg border border-line bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle"
            >
              Reset Filter
            </button>
          )}
        </div>
      ) : (
        <>
          <UsersTable
            users={items}
            currentUserId={currentUser?.id ?? 0}
            activeAdminCount={summary?.admin_count ?? 1}
            isUpdatingStatus={statusMutation.isPending}
            onEdit={(target) => {
              setEditingUser(target);
              setFormOpen(true);
            }}
            onToggleStatus={(target) => void handleToggleStatus(target)}
            onResetPassword={(target) => setResetTarget(target)}
          />

          {meta && meta.total_pages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3 text-xs text-ink-muted">
              <span>
                Halaman <strong className="text-ink">{meta.page}</strong> dari{' '}
                <strong className="text-ink">{meta.total_pages}</strong> ({meta.total} akun)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 font-medium text-ink hover:bg-surface-subtle disabled:opacity-45"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Sebelumnya</span>
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.total_pages}
                  onClick={() => setPage((p) => Math.min(meta.total_pages, p + 1))}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 font-medium text-ink hover:bg-surface-subtle disabled:opacity-45"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <UserFormModal
        open={formOpen}
        editingUser={editingUser}
        currentUserId={currentUser?.id ?? 0}
        activeAdminCount={summary?.admin_count ?? 1}
        opdOptions={opdsQuery.data ?? []}
        onClose={() => {
          setFormOpen(false);
          setEditingUser(null);
        }}
        onSuccess={(msg) => showToast(msg, 'success')}
      />

      <ResetPasswordModal
        user={resetTarget}
        onClose={() => setResetTarget(null)}
        onSuccess={(msg) => showToast(msg, 'success')}
      />
    </div>
  );
}
