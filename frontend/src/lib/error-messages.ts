import { ApiError, ClientErrorCode } from './api-client';

export const FRIENDLY_ERROR_MESSAGES = {
  network: 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi.',
  timeout: 'Permintaan memakan waktu terlalu lama. Silakan coba lagi beberapa saat lagi.',
  invalidResponse:
    'Sistem menerima respons yang tidak valid dari server. Silakan muat ulang halaman atau coba lagi.',
  generic: 'Terjadi kendala saat memproses permintaan Anda. Silakan coba lagi.',
  status: {
    400: 'Permintaan tidak dapat diproses. Periksa kembali data yang Anda masukkan.',
    401: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
    403: 'Anda tidak memiliki izin untuk mengakses fitur atau melakukan tindakan ini.',
    404: 'Data yang Anda cari tidak ditemukan atau mungkin sudah dihapus.',
    409: 'Data tidak dapat disimpan karena bertabrakan dengan data yang sudah ada.',
    413: 'Ukuran data atau berkas yang dikirim terlalu besar.',
    422: 'Beberapa isian belum sesuai ketentuan. Periksa kembali formulir Anda.',
    429: 'Terlalu banyak percobaan dalam waktu singkat. Mohon tunggu sebentar lalu coba lagi.',
    500: 'Terjadi gangguan sementara pada sistem. Silakan coba lagi beberapa saat lagi atau hubungi administrator.',
  },
} as const;

const NETWORK_ERROR_PATTERN =
  /failed to fetch|networkerror|load failed|network request failed|fetch failed|econnrefused|err_network|err_internet_disconnected|network error/i;

const TIMEOUT_ERROR_PATTERN =
  /timeout|timed out|deadline exceeded|the operation was aborted|signal timed out/i;

const JSON_PARSE_ERROR_PATTERN =
  /unexpected token|unexpected end of json|json\.parse|is not valid json|format respons server tidak dikenali/i;

const TECHNICAL_LEAK_PATTERNS: RegExp[] = [
  /\bsqlstate\b/i,
  /\bpq:/i,
  /\bpgx\b/i,
  /\bjson:/i,
  /cannot unmarshal/i,
  /invalid character/i,
  /runtime error/i,
  /nil pointer/i,
  /\bpanic\b/i,
  /\beconnrefused\b/i,
  /\betimedout\b/i,
  /\benotfound\b/i,
  /failed to fetch/i,
  /networkerror/i,
  /\btypeerror\b/i,
  /\bsyntaxerror\b/i,
  /\breferenceerror\b/i,
  /context deadline exceeded/i,
  /context canceled/i,
  /dial tcp/i,
  /connection refused/i,
  /broken pipe/i,
  /\bunexpected eof\b|\beof\b/i,
  /\(http\s+\d{3}\)/i,
  /x-prima-csrf|sec-fetch-site|content-type harus/i,
  /validator sesi server/i,
  /format respons server tidak dikenali/i,
];

const GENERIC_SERVER_5XX_MESSAGES = new Set([
  'terjadi kesalahan pada server',
  'terjadi kesalahan pada server.',
  'internal server error',
]);

function stripLegacyRefSuffix(message: string): string {
  return message.replace(/\s*\(Ref:\s*[^)]+\)\s*$/i, '').trim();
}

export function isTechnicalErrorMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;
  return TECHNICAL_LEAK_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function getHttpStatusFriendlyMessage(status: number): string | null {
  if (status >= 500) {
    return FRIENDLY_ERROR_MESSAGES.status[500];
  }
  switch (status) {
    case 400:
      return FRIENDLY_ERROR_MESSAGES.status[400];
    case 401:
      return FRIENDLY_ERROR_MESSAGES.status[401];
    case 403:
      return FRIENDLY_ERROR_MESSAGES.status[403];
    case 404:
      return FRIENDLY_ERROR_MESSAGES.status[404];
    case 409:
      return FRIENDLY_ERROR_MESSAGES.status[409];
    case 413:
      return FRIENDLY_ERROR_MESSAGES.status[413];
    case 422:
      return FRIENDLY_ERROR_MESSAGES.status[422];
    case 429:
      return FRIENDLY_ERROR_MESSAGES.status[429];
    default:
      return null;
  }
}

function appendAdminReference(message: string, requestId?: string): string {
  const cleanId = requestId?.trim();
  if (!cleanId) return message;
  if (message.includes(cleanId)) return message;
  return `${message} Kode referensi untuk admin: ${cleanId}.`;
}

/**
 * Menerjemahkan error API, jaringan, timeout, atau exception JS menjadi pesan
 * bahasa Indonesia yang ramah pengguna akhir tanpa membocorkan detail teknis.
 */
export function getFriendlyErrorMessage(error: unknown, fallbackMessage?: string): string {
  const safeFallback =
    fallbackMessage && fallbackMessage.trim() !== '' && !isTechnicalErrorMessage(fallbackMessage)
      ? fallbackMessage.trim()
      : FRIENDLY_ERROR_MESSAGES.generic;

  if (error instanceof ApiError) {
    if (error.code === ClientErrorCode.Network) {
      return FRIENDLY_ERROR_MESSAGES.network;
    }
    if (error.code === ClientErrorCode.Timeout) {
      return FRIENDLY_ERROR_MESSAGES.timeout;
    }
    if (error.code === ClientErrorCode.InvalidResponse) {
      if (error.status >= 500) {
        return appendAdminReference(FRIENDLY_ERROR_MESSAGES.status[500], error.requestId);
      }
      if (error.status === 413 || error.status === 429 || error.status === 401 || error.status === 403) {
        return getHttpStatusFriendlyMessage(error.status) ?? FRIENDLY_ERROR_MESSAGES.invalidResponse;
      }
      return FRIENDLY_ERROR_MESSAGES.invalidResponse;
    }

    const rawMessage = stripLegacyRefSuffix(error.message ?? '');
    const statusMessage = getHttpStatusFriendlyMessage(error.status);

    if (error.status >= 500) {
      const normalized = rawMessage.toLowerCase();
      const useCustom5xx =
        rawMessage !== '' &&
        !GENERIC_SERVER_5XX_MESSAGES.has(normalized) &&
        !isTechnicalErrorMessage(rawMessage);
      const baseMessage = useCustom5xx ? rawMessage : FRIENDLY_ERROR_MESSAGES.status[500];
      return appendAdminReference(baseMessage, error.requestId);
    }

    if (rawMessage !== '' && !isTechnicalErrorMessage(rawMessage)) {
      return rawMessage;
    }

    return statusMessage ?? safeFallback;
  }

  if (error instanceof DOMException) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return FRIENDLY_ERROR_MESSAGES.timeout;
    }
  }

  if (error instanceof TypeError) {
    if (NETWORK_ERROR_PATTERN.test(error.message) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return FRIENDLY_ERROR_MESSAGES.network;
    }
    return safeFallback;
  }

  if (error instanceof SyntaxError && JSON_PARSE_ERROR_PATTERN.test(error.message)) {
    return FRIENDLY_ERROR_MESSAGES.invalidResponse;
  }

  if (error instanceof Error) {
    const raw = stripLegacyRefSuffix(error.message ?? '');
    if (NETWORK_ERROR_PATTERN.test(raw)) {
      return FRIENDLY_ERROR_MESSAGES.network;
    }
    if (TIMEOUT_ERROR_PATTERN.test(raw)) {
      return FRIENDLY_ERROR_MESSAGES.timeout;
    }
    if (JSON_PARSE_ERROR_PATTERN.test(raw)) {
      return FRIENDLY_ERROR_MESSAGES.invalidResponse;
    }
    if (raw !== '' && !isTechnicalErrorMessage(raw)) {
      return raw;
    }
    return safeFallback;
  }

  if (typeof error === 'string') {
    const raw = stripLegacyRefSuffix(error);
    if (NETWORK_ERROR_PATTERN.test(raw)) {
      return FRIENDLY_ERROR_MESSAGES.network;
    }
    if (TIMEOUT_ERROR_PATTERN.test(raw)) {
      return FRIENDLY_ERROR_MESSAGES.timeout;
    }
    if (JSON_PARSE_ERROR_PATTERN.test(raw)) {
      return FRIENDLY_ERROR_MESSAGES.invalidResponse;
    }
    if (raw !== '' && !isTechnicalErrorMessage(raw)) {
      return raw;
    }
  }

  return safeFallback;
}
