import { AlertCircle, Eye, EyeOff, Loader2, Lock, Radar, User } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError } from '../lib/api-client';

const USERNAME_PATTERN = /^[a-z0-9_.]{3,50}$/;

const PLATFORM_CAPABILITIES = [
  'Inventaris katalog layanan digital lintas OPD Kabupaten Bekasi.',
  'Pemantauan ketersediaan HTTP, latensi respons, masa aktif SSL, dan anomali konten.',
  'Audit kebersihan data serta identifikasi kemiripan fungsi layanan untuk rasionalisasi.',
  'Pengelolaan tiket insiden dan eskalasi penanganan ke BEKASIKAB-CSIRT.',
];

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
  const [serverError, setServerError] = useState<string | null>(null);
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
      setServerError(err instanceof ApiError ? err.message : 'Gagal menghubungi server autentikasi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-canvas text-ink lg:grid-cols-12">
      {/* Panel identitas institusional pada desktop */}
      <aside
        data-surface="dark"
        aria-label="Informasi sistem PRIMA"
        className="hidden border-r border-sidebar-border bg-sidebar px-10 py-10 text-sidebar-ink lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:px-12"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sidebar-active ring-1 ring-sidebar-accent/45">
              <Radar className="h-5 w-5 text-sidebar-accent-bright" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <p className="font-display text-lg font-bold tracking-tight text-sidebar-ink-active">
                PRIMA
              </p>
              <p className="text-xs font-medium text-sidebar-muted">Kabupaten Bekasi</p>
            </div>
          </div>
          <div className="rounded-lg bg-surface-elevated px-3 py-1.5">
            <img
              src="/logo-diskominfo.png"
              alt="Diskominfosantik Kabupaten Bekasi"
              width={576}
              height={200}
              fetchPriority="high"
              draggable={false}
              className="h-8 w-auto object-contain"
            />
          </div>
        </div>

        <div className="my-12 max-w-md space-y-6">
          <div className="space-y-3">
            <p className="font-display text-3xl font-extrabold leading-tight tracking-tight text-sidebar-ink-active">
              Pemantauan, Rasionalisasi, Inventaris, &amp; Monitoring Aplikasi
            </p>
            <p className="text-sm leading-relaxed text-sidebar-ink">
              Konsol terpusat untuk memantau ketersediaan layanan digital daerah, menjaga kualitas
              data katalog, dan menindaklanjuti insiden operasional secara terukur.
            </p>
          </div>

          <ul className="space-y-3 border-t border-sidebar-border pt-6 text-sm text-sidebar-ink">
            {PLATFORM_CAPABILITIES.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sidebar-accent-bright"
                />
                <span className="leading-relaxed">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <footer className="border-t border-sidebar-border pt-5 text-xs text-sidebar-muted">
          Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi
        </footer>
      </aside>

      {/* Area formulir autentikasi */}
      <main className="flex flex-col items-center justify-center px-4 py-8 sm:px-8 lg:col-span-7 lg:px-12">
        <div className="w-full max-w-md">
          {/* Identitas ringkas pada perangkat mobile & tablet */}
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-line pb-5 lg:hidden">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sidebar text-sidebar-accent-bright">
                <Radar className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="leading-tight">
                <p className="font-display text-lg font-bold tracking-tight text-ink">PRIMA</p>
                <p className="text-xs text-ink-muted">Kabupaten Bekasi</p>
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface-elevated px-2.5 py-1.5">
              <img
                src="/logo-diskominfo.png"
                alt="Diskominfosantik Kabupaten Bekasi"
                width={576}
                height={200}
                fetchPriority="high"
                draggable={false}
                className="h-7 w-auto object-contain"
              />
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 shadow-xs sm:p-8">
            <div className="mb-6">
              <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
                Masuk ke Konsol PRIMA
              </h1>
              <p className="mt-1.5 text-sm text-ink-muted">
                Gunakan akun Admin Diskominfo, Tim CSIRT, atau Operator OPD yang terdaftar.
              </p>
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

              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg bg-status-down-bg p-3 text-xs font-medium text-status-down ring-1 ring-inset ring-status-down-border"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
              )}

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

          <p className="mt-6 text-center text-xs text-ink-muted lg:hidden">
            Diskominfosantik Kabupaten Bekasi
          </p>
        </div>
      </main>
    </div>
  );
}
