import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md rounded-xl border border-line bg-surface px-6 py-12 text-center">
      <p className="font-display text-5xl font-extrabold tabular-nums text-ink-muted">404</p>
      <h1 className="mt-3 font-display text-lg font-bold text-ink">Halaman tidak ditemukan</h1>
      <p className="mt-1.5 text-sm text-ink-muted">
        Alamat yang Anda buka tidak tersedia pada konsol PRIMA Kabupaten Bekasi.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-brand-hover active:bg-brand-hover"
      >
        Kembali ke Dashboard
      </Link>
    </div>
  );
}
