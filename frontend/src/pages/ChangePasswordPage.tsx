import { AlertCircle, Loader2, Lock, LogOut } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError } from '../lib/api-client';

export default function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!currentPassword || !newPassword) {
      setError('Kata sandi lama dan kata sandi baru wajib diisi.');
      return;
    }
    if (newPassword.length < 10) {
      setError('Kata sandi baru minimal 10 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-8 text-ink">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-xs sm:p-8">
        <div className="mb-6 space-y-1.5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand-soft text-brand-ink">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink">
            Ganti Kata Sandi
          </h1>
          <p className="text-sm text-ink-muted">
            {user?.must_change_password
              ? 'Kata sandi Anda telah direset oleh admin. Buat kata sandi baru (minimal 10 karakter) sebelum melanjutkan.'
              : 'Perbarui kata sandi akun lokal Anda (minimal 10 karakter dan tidak mengandung username).'}
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="current-password" className="mb-1.5 block text-sm font-medium text-ink">
              Kata Sandi Saat Ini
            </label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              maxLength={72}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2.5 text-sm text-ink focus:border-brand"
            />
          </div>

          <div>
            <label htmlFor="new-password" className="mb-1.5 block text-sm font-medium text-ink">
              Kata Sandi Baru
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              maxLength={72}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2.5 text-sm text-ink focus:border-brand"
            />
          </div>

          <div>
            <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-medium text-ink">
              Konfirmasi Kata Sandi Baru
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              maxLength={72}
              className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated px-3 py-2.5 text-sm text-ink focus:border-brand"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg bg-status-down-bg p-3 text-xs font-medium text-status-down ring-1 ring-inset ring-status-down-border"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover disabled:opacity-60"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
              {submitting ? 'Menyimpan...' : 'Simpan Kata Sandi'}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-subtle"
            >
              <LogOut className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Keluar
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
