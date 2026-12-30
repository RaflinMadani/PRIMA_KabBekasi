import { AlertCircle, Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../../lib/api-client';
import type { AuthProvider, UserRole } from '../../auth/types';
import { useCreateUserMutation, useUpdateUserMutation } from '../queries';
import type { UserRecord } from '../types';

interface UserFormModalProps {
  open: boolean;
  editingUser: UserRecord | null;
  currentUserId: number;
  activeAdminCount: number;
  opdOptions: string[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export default function UserFormModal({
  open,
  editingUser,
  currentUserId,
  activeAdminCount,
  opdOptions,
  onClose,
  onSuccess,
}: UserFormModalProps) {
  const isEdit = editingUser !== null;
  const createMutation = useCreateUserMutation();
  const updateMutation = useUpdateUserMutation();
  const isSaving = createMutation.isPending || updateMutation.isPending;

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('operator_opd');
  const [opdName, setOpdName] = useState('');
  const [authProvider, setAuthProvider] = useState<AuthProvider>('local');
  const [password, setPassword] = useState('');
  const [externalSubjectId, setExternalSubjectId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingUser) {
      setUsername(editingUser.username);
      setFullName(editingUser.full_name);
      setEmail(editingUser.email ?? '');
      setRole(editingUser.role);
      setOpdName(editingUser.opd_name ?? '');
      setAuthProvider(editingUser.auth_provider);
      setPassword('');
      setExternalSubjectId(editingUser.external_subject_id ?? '');
    } else {
      setUsername('');
      setFullName('');
      setEmail('');
      setRole('operator_opd');
      setOpdName('');
      setAuthProvider('local');
      setPassword('');
      setExternalSubjectId('');
    }
  }, [open, editingUser]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isSaving, onClose]);

  if (!open) return null;

  const isSelf = isEdit && editingUser.id === currentUserId;
  const isLastActiveAdmin =
    isEdit &&
    editingUser.role === 'admin_kominfo' &&
    editingUser.is_active &&
    activeAdminCount <= 1;
  const lockRoleToAdmin = isSelf || isLastActiveAdmin;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    const cleanFullName = fullName.trim();
    const cleanEmail = email.trim() || null;
    const cleanOpd = opdName.trim() || null;

    if (!cleanFullName) {
      setErrorMsg('Nama lengkap wajib diisi.');
      return;
    }
    if (role === 'operator_opd' && !cleanOpd) {
      setErrorMsg('Nama OPD wajib diisi untuk peran Operator OPD.');
      return;
    }

    try {
      if (isEdit && editingUser) {
        await updateMutation.mutateAsync({
          id: editingUser.id,
          payload: {
            full_name: cleanFullName,
            email: cleanEmail,
            role,
            opd_name: cleanOpd,
          },
        });
        onSuccess(`Profil akun @${editingUser.username} berhasil diperbarui.`);
      } else {
        const cleanUsername = username.trim().toLowerCase();
        if (!/^[a-z0-9_.]{3,50}$/.test(cleanUsername)) {
          setErrorMsg('Username harus 3-50 karakter (huruf kecil, angka, titik, atau garis bawah).');
          return;
        }
        if (authProvider === 'local' && password.length < 8) {
          setErrorMsg('Kata sandi akun lokal minimal 8 karakter.');
          return;
        }
        if (authProvider === 'sso' && !externalSubjectId.trim()) {
          setErrorMsg('External Subject ID wajib diisi untuk akun SSO.');
          return;
        }

        await createMutation.mutateAsync({
          username: cleanUsername,
          full_name: cleanFullName,
          email: cleanEmail,
          role,
          opd_name: cleanOpd,
          auth_provider: authProvider,
          password: authProvider === 'local' ? password : undefined,
          external_subject_id: authProvider === 'sso' ? externalSubjectId.trim() : null,
        });
        onSuccess(`Akun @${cleanUsername} berhasil ditambahkan.`);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Gagal menyimpan data pengguna. Coba lagi beberapa saat.');
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-form-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/60 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="user-form-modal-title" className="font-display text-lg font-bold text-ink">
            {isEdit ? `Edit Profil @${editingUser.username}` : 'Tambah Akun Pengguna'}
          </h2>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-status-down-border bg-status-down-bg p-3 text-sm text-status-down"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!isEdit && (
            <div>
              <label htmlFor="user-username" className="mb-1 block text-xs font-semibold text-ink">
                Username <span className="text-status-down">*</span>
              </label>
              <input
                id="user-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="contoh: operator_dinkes"
                className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 font-mono text-sm text-ink focus:border-brand"
              />
              <p className="mt-1 text-xs text-ink-muted">
                3-50 karakter, hanya huruf kecil, angka, titik (.), atau garis bawah (_).
              </p>
            </div>
          )}

          <div>
            <label htmlFor="user-fullname" className="mb-1 block text-xs font-semibold text-ink">
              Nama Lengkap <span className="text-status-down">*</span>
            </label>
            <input
              id="user-fullname"
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nama lengkap pejabat atau operator"
              className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
            />
          </div>

          <div>
            <label htmlFor="user-email" className="mb-1 block text-xs font-semibold text-ink">
              Email Dinas (Opsional)
            </label>
            <input
              id="user-email"
              type="email"
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@bekasikab.go.id"
              className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="user-role" className="mb-1 block text-xs font-semibold text-ink">
                Peran Akses <span className="text-status-down">*</span>
              </label>
              <select
                id="user-role"
                value={role}
                disabled={lockRoleToAdmin}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand disabled:opacity-60"
              >
                <option value="admin_kominfo">Admin Kominfo</option>
                <option value="tim_csirt">Tim CSIRT</option>
                <option value="operator_opd">Operator OPD</option>
              </select>
              {lockRoleToAdmin && (
                <p className="mt-1 text-xs text-ink-muted">
                  {isSelf
                    ? 'Peran akun Anda sendiri tidak dapat diturunkan.'
                    : 'Peran admin aktif terakhir tidak dapat diturunkan.'}
                </p>
              )}
            </div>

            {!isEdit && (
              <div>
                <label htmlFor="user-provider" className="mb-1 block text-xs font-semibold text-ink">
                  Metode Autentikasi <span className="text-status-down">*</span>
                </label>
                <select
                  id="user-provider"
                  value={authProvider}
                  onChange={(e) => setAuthProvider(e.target.value as AuthProvider)}
                  className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
                >
                  <option value="local">Lokal (Username &amp; Sandi)</option>
                  <option value="sso">SSO (OAuth2 / OIDC)</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="user-opd" className="mb-1 block text-xs font-semibold text-ink">
              Perangkat Daerah (OPD){' '}
              {role === 'operator_opd' ? (
                <span className="text-status-down">*</span>
              ) : (
                <span className="font-normal text-ink-muted">(Opsional)</span>
              )}
            </label>
            <input
              id="user-opd"
              type="text"
              list="users-opd-datalist"
              required={role === 'operator_opd'}
              maxLength={160}
              value={opdName}
              onChange={(e) => setOpdName(e.target.value)}
              placeholder="Contoh: Dinas Kesehatan"
              className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
            />
            <datalist id="users-opd-datalist">
              {opdOptions.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>

          {!isEdit && authProvider === 'local' && (
            <div>
              <label htmlFor="user-password" className="mb-1 block text-xs font-semibold text-ink">
                Kata Sandi Awal <span className="text-status-down">*</span>
              </label>
              <input
                id="user-password"
                type="password"
                required
                minLength={8}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
              />
            </div>
          )}

          {!isEdit && authProvider === 'sso' && (
            <div>
              <label htmlFor="user-ext-sub" className="mb-1 block text-xs font-semibold text-ink">
                External Subject ID (SSO) <span className="text-status-down">*</span>
              </label>
              <input
                id="user-ext-sub"
                type="text"
                required
                maxLength={255}
                value={externalSubjectId}
                onChange={(e) => setExternalSubjectId(e.target.value)}
                placeholder="Klaim sub dari IdP OIDC/OAuth2"
                className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 font-mono text-sm text-ink focus:border-brand"
              />
              <p className="mt-1 text-xs text-ink-muted">
                Akun SSO tidak menyimpan kata sandi lokal dan dipetakan melalui klaim sub IdP.
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="inline-flex min-h-10 items-center rounded-lg border border-line bg-surface-elevated px-4 py-2 text-sm font-medium text-ink hover:bg-surface-subtle"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isEdit ? 'Simpan Perubahan' : 'Buat Akun'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
