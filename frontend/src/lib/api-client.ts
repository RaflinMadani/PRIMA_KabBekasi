import { env } from '../config/env';
import type { ApiResponse, ApiSuccess } from '../types/api';

const DEFAULT_TIMEOUT_MS = 10_000;

type UnauthorizedHandler = () => void;
let onUnauthorizedHandler: UnauthorizedHandler | null = null;

/** Mendaftarkan callback global saat server mengembalikan HTTP 401. */
export function setOnUnauthorized(handler: UnauthorizedHandler | null) {
  onUnauthorizedHandler = handler;
}

/** Kode error sisi klien (melengkapi kode error dari backend). */
export const ClientErrorCode = {
  Network: 'NETWORK_ERROR',
  Timeout: 'TIMEOUT',
  InvalidResponse: 'INVALID_RESPONSE',
} as const;

/** Error terstruktur untuk semua kegagalan pemanggilan API. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, unknown>;
  readonly requestId?: string;

  constructor(
    code: string,
    message: string,
    status: number,
    details?: Record<string, unknown>,
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.requestId = requestId;
  }
}

function appendRequestRef(message: string, requestId?: string): string {
  if (!requestId) return message;
  if (message.includes(requestId)) return message;
  return `${message} (Ref: ${requestId})`;
}

interface RequestOptions {
  signal?: AbortSignal;
  body?: unknown;
  timeoutMs?: number;
}

function isApiResponse(value: unknown): value is ApiResponse<unknown> {
  if (typeof value !== 'object' || value === null || !('success' in value)) return false;
  const v = value as { success: unknown; error?: { code?: unknown; message?: unknown } };
  if (v.success === true) return 'data' in value;
  if (v.success === false) return typeof v.error?.code === 'string' && typeof v.error?.message === 'string';
  return false;
}

async function request<T, M = unknown>(
  method: string,
  path: string,
  { signal, body, timeoutMs = DEFAULT_TIMEOUT_MS }: RequestOptions = {},
): Promise<ApiSuccess<T, M>> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET' && method !== 'HEAD') {
    headers['X-PRIMA-CSRF'] = '1';
  }
  if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${env.apiBaseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
      credentials: 'include', // kirim HttpOnly cookie auth
      signal: combinedSignal,
    });
  } catch (err) {
    // Pembatalan oleh pemanggil (mis. komponen unmount) diteruskan apa adanya.
    if (signal?.aborted) throw err;
    if (timeoutSignal.aborted) {
      throw new ApiError(ClientErrorCode.Timeout, 'Server API tidak merespons tepat waktu', 0);
    }
    throw new ApiError(ClientErrorCode.Network, 'Tidak dapat terhubung ke server API', 0);
  }

  const headerRequestId = response.headers.get('X-Request-Id')?.trim() || undefined;
  const payload: unknown = await response.json().catch(() => null);
  const isAuthEndpoint = path === '/auth/login' || path === '/auth/me';
  if (!isApiResponse(payload)) {
    if (response.status === 401 && !isAuthEndpoint && onUnauthorizedHandler) onUnauthorizedHandler();
    throw new ApiError(
      ClientErrorCode.InvalidResponse,
      appendRequestRef(`Format respons server tidak dikenali (HTTP ${response.status})`, headerRequestId),
      response.status,
      undefined,
      headerRequestId,
    );
  }
  if (!payload.success) {
    if (response.status === 401 && !isAuthEndpoint && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    const rawDetails = payload.error.details;
    const details =
      typeof rawDetails === 'object' && rawDetails !== null && !Array.isArray(rawDetails)
        ? (rawDetails as Record<string, unknown>)
        : undefined;
    const requestId =
      typeof payload.error.request_id === 'string' && payload.error.request_id.trim() !== ''
        ? payload.error.request_id.trim()
        : headerRequestId;
    const message =
      response.status >= 500
        ? appendRequestRef(payload.error.message, requestId)
        : payload.error.message;
    throw new ApiError(payload.error.code, message, response.status, details, requestId);
  }
  return payload as ApiSuccess<T, M>;
}

/** API client terpusat. Semua pemanggilan backend wajib melalui objek ini. */
export const apiClient = {
  get: <T, M = unknown>(path: string, opts?: Omit<RequestOptions, 'body'>) => request<T, M>('GET', path, opts),
  post: <T, M = unknown>(path: string, body?: unknown, opts?: RequestOptions) =>
    request<T, M>('POST', path, { ...opts, body }),
  put: <T, M = unknown>(path: string, body?: unknown, opts?: RequestOptions) =>
    request<T, M>('PUT', path, { ...opts, body }),
  patch: <T, M = unknown>(path: string, body?: unknown, opts?: RequestOptions) =>
    request<T, M>('PATCH', path, { ...opts, body }),
  delete: <T, M = unknown>(path: string, opts?: Omit<RequestOptions, 'body'>) => request<T, M>('DELETE', path, opts),
};
