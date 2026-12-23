/**
 * Konfigurasi environment frontend. Divalidasi sekali saat modul dimuat
 * agar kesalahan konfigurasi langsung terlihat, bukan gagal diam-diam saat request.
 */
function readApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL;
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new Error('VITE_API_BASE_URL belum diatur. Salin frontend/.env.example menjadi frontend/.env.');
  }
  const value = raw.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(value)) {
    throw new Error(`VITE_API_BASE_URL harus diawali http:// atau https:// (didapat "${value}")`);
  }
  return value;
}

export const env = {
  apiBaseUrl: readApiBaseUrl(),
} as const;
