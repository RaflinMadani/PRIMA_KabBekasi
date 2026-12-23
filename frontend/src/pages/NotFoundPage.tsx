import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-5xl font-bold text-slate-300">404</p>
      <p className="mt-3 text-slate-600">Halaman yang Anda cari tidak ditemukan.</p>
      <Link to="/" className="mt-6 inline-block text-sm font-medium text-sky-700 hover:underline">
        Kembali ke Dashboard
      </Link>
    </div>
  );
}
