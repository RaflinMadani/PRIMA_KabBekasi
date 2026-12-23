import { Info, Lock, ShieldCheck, User } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';

const USERNAME_PATTERN = /^[a-z0-9_.]{3,50}$/;

interface FieldErrors {
  username?: string;
  password?: string;
}

function validate(username: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!USERNAME_PATTERN.test(username)) {
    errors.username = 'Username 3–50 karakter: huruf kecil, angka, titik, atau garis bawah.';
  }
  if (password.length < 8) {
    errors.password = 'Password minimal 8 karakter.';
  }
  return errors;
}

/**
 * Halaman login Tahap 1. Validasi form sudah berjalan, namun belum ada endpoint
 * autentikasi; form TIDAK berpura-pura berhasil login.
 */
export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = validate(username.trim(), password);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setNotice(null);
      return;
    }
    setNotice('Endpoint autentikasi (POST /api/v1/auth/login) belum tersedia. Fitur login dibangun pada tahap berikutnya.');
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-sky-900 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <ShieldCheck className="mx-auto mb-3 h-12 w-12 text-sky-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold tracking-wide">PRIMA</h1>
          <p className="mt-1 text-sm text-slate-300">
            Pemantauan, Rasionalisasi, Inventaris, &amp; Monitoring Aplikasi
          </p>
          <p className="text-xs text-slate-400">Diskominfosantik Kabupaten Bekasi</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5 rounded-2xl bg-white p-8 shadow-xl">
          <div>
            <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-slate-700">
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={50}
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? 'username-error' : undefined}
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 aria-[invalid=true]:border-red-400"
              />
            </div>
            {errors.username && (
              <p id="username-error" className="mt-1 text-xs text-red-600">
                {errors.username}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={128}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'password-error' : undefined}
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 aria-[invalid=true]:border-red-400"
              />
            </div>
            {errors.password && (
              <p id="password-error" className="mt-1 text-xs text-red-600">
                {errors.password}
              </p>
            )}
          </div>

          {notice && (
            <div role="status" className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-sky-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-300"
          >
            Masuk
          </button>

          <p className="text-center text-xs text-slate-500">
            <Link to="/" className="font-medium text-sky-700 hover:underline">
              Kembali ke Dashboard
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
