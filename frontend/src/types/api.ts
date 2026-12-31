/** Envelope response standar backend PRIMA (lihat ARCHITECTURE.md §4). */

export interface ApiSuccess<T, M = unknown> {
  success: true;
  message: string;
  data: T;
  meta: M | null;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  request_id?: string;
  details?: Record<string, unknown>;
}

export interface ApiFailure {
  success: false;
  error: ApiErrorDetail;
}

export type ApiResponse<T, M = unknown> = ApiSuccess<T, M> | ApiFailure;
