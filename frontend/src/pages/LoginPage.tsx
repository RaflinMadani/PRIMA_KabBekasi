import { Eye, EyeOff, Loader2, Lock, User } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import ErrorAlert from '../components/ui/ErrorAlert';
import { useAuth } from '../features/auth/AuthContext';
import { useErrorAlert } from '../hooks/useScrollToError';
import { getFriendlyErrorMessage } from '../lib/error-messages';

const USERNAME_PATTERN = /^[a-z0-9_.]{3,50}$/;

interface FieldErrors {
  username?: string;
  password?: string;
}

function validate(username: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!USERNAME_PATTERN.test(username)) {
    errors.username = 'Username 3-50 karakter: huruf kecil, angka, titik, atau garis bawah.';
  }
  if (password.length < 1) {
    errors.password = 'Password wajib diisi.';
  }
  return errors;
}

export default function LoginPage() {
  const { user, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const {
    error: serverError,
    errorTrigger: serverErrorTrigger,
    setError: setServerError,
  } = useErrorAlert();
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) {
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setServerError(null);

    const normalizedUsername = username.trim().toLowerCase();
    const found = validate(normalizedUsername, password);
    setErrors(found);

    if (found.username) {
      usernameRef.current?.focus();
      return;
    }
    if (found.password) {
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await login({ username: normalizedUsername, password });
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(getFriendlyErrorMessage(err, 'Gagal menghubungi server autentikasi.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-8 text-ink sm:px-6">
      <main className="w-full max-w-md">
        <div className="rounded-xl border border-line bg-surface p-6 shadow-xs sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            <picture>
              <source srcSet="/logo-prima.webp" type="image/webp" />
              <img
                src="/logo-prima.png"
                alt="Logo PRIMA Kabupaten Bekasi"
                width={368}
                height={448}
                fetchPriority="high"
                draggable={false}
                className="mb-4 h-24 w-auto object-contain mix-blend-multiply sm:h-28"
              />
            </picture>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Masuk ke Konsol PRIMA
            </h1>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-ink">
                Username
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <input
                  ref={usernameRef}
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  maxLength={50}
                  aria-invalid={Boolean(errors.username)}
                  aria-describedby={errors.username ? 'username-error' : undefined}
                  className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2.5 pl-9 pr-3 text-sm text-ink transition-colors duration-150 focus:border-brand aria-[invalid=true]:border-status-down"
                />
              </div>
              {errors.username && (
                <p id="username-error" role="alert" className="mt-1.5 text-xs font-medium text-status-down">
                  {errors.username}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-ink">
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <input
                  ref={passwordRef}
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={128}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  className="min-h-11 w-full rounded-lg border border-line-strong bg-surface-elevated py-2.5 pl-9 pr-12 text-sm text-ink transition-colors duration-150 focus:border-brand aria-[invalid=true]:border-status-down"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  aria-pressed={showPassword}
                  className="absolute right-0.5 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p id="password-error" role="alert" className="mt-1.5 text-xs font-medium text-status-down">
                  {errors.password}
                </p>
              )}
            </div>

            <ErrorAlert
              message={serverError}
              trigger={serverErrorTrigger}
              icon="alert-circle"
              className="gap-2.5 p-3 text-xs"
            />

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover disabled:opacity-60"
            >
              {submitting && (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              {submitting ? 'Memverifikasi...' : 'Masuk ke Konsol'}
            </button>
          </form>
        </div>
      </main>

      <footer className="mt-6 flex w-full max-w-md flex-col items-center gap-2 text-center">
        <div className="rounded-lg border border-line bg-surface-elevated px-2.5 py-1.5">
          <img
            src="/logo-diskominfo.png"
            alt="Diskominfosantik Kabupaten Bekasi"
            width={576}
            height={200}
            draggable={false}
            className="h-6 w-auto object-contain"
          />
        </div>
        <p className="text-xs text-ink-muted">
          Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi
        </p>
      </footer>
    </div>
  );
}
