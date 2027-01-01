import { Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import ErrorAlert from '../../../components/ui/ErrorAlert';
import { useErrorAlert } from '../../../hooks/useScrollToError';
import { getFriendlyErrorMessage } from '../../../lib/error-messages';
import { useResetUserPasswordMutation } from '../queries';
import type { UserRecord } from '../types';
import {
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  PASSWORD_RULES_HINT,
  validatePassword,
} from '../validation';

interface ResetPasswordModalProps {
  user: UserRecord | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export default function ResetPasswordModal({ user, onClose, onSuccess }: ResetPasswordModalProps) {
  const resetMutation = useResetUserPasswordMutation();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const { error: errorMsg, errorTrigger, setError: setErrorMsg } = useErrorAlert();

  useEffect(() => {
    if (!user) return;
    setNewPassword('');
    setConfirmPassword('');
    setErrorMsg(null);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !resetMutation.isPending) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, resetMutation.isPending, onClose]);

  if (!user) return null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);

    const passwordError = validatePassword(newPassword, user.username);
    if (passwordError) {
      setErrorMsg(passwordError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    try {
      await resetMutation.mutateAsync({
        id: user.id,
        payload: { new_password: newPassword },
      });
      onSuccess(`Kata sandi akun @${user.username} berhasil diatur ulang.`);
      onClose();
    } catch (err) {
      setErrorMsg(getFriendlyErrorMessage(err, 'Gagal mengatur ulang kata sandi.'));
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-password-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-sidebar/60 p-4"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="reset-password-modal-title" className="font-display text-lg font-bold text-ink">
            Reset Kata Sandi
          </h2>
          <button
            type="button"
            disabled={resetMutation.isPending}
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 px-5 py-4">
          <p className="text-sm text-ink-muted">
            Atur ulang kata sandi lokal untuk <strong className="text-ink">{user.full_name}</strong>{' '}
            (<span className="font-mono">@{user.username}</span>).
          </p>

          <ErrorAlert
            message={errorMsg}
            trigger={errorTrigger}
            icon="alert-circle"
            className="gap-2.5 p-3 font-normal"
          />

          <div>
            <label htmlFor="reset-new-password" className="mb-1 block text-xs font-semibold text-ink">
              Kata Sandi Baru <span className="text-status-down">*</span>
            </label>
            <input
              id="reset-new-password"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_BYTES}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              aria-describedby="reset-password-hint"
              placeholder={`Minimal ${MIN_PASSWORD_LENGTH} karakter`}
              className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
            />
            <p id="reset-password-hint" className="mt-1 text-xs text-ink-muted">
              {PASSWORD_RULES_HINT}
            </p>
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="mb-1 block text-xs font-semibold text-ink">
              Konfirmasi Kata Sandi Baru <span className="text-status-down">*</span>
            </label>
            <input
              id="reset-confirm-password"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_BYTES}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi kata sandi baru"
              className="min-h-10 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-brand"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              disabled={resetMutation.isPending}
              onClick={onClose}
              className="inline-flex min-h-10 items-center rounded-lg border border-line bg-surface-elevated px-4 py-2 text-sm font-medium text-ink hover:bg-surface-subtle"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={resetMutation.isPending}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {resetMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Simpan Kata Sandi</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
