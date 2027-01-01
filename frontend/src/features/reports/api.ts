import { env } from '../../config/env';
import { apiClient, ApiError, ClientErrorCode } from '../../lib/api-client';
import type { ServiceListQuery } from '../services/types';
import type { SimilarityPairFilter } from '../similarity/types';
import type { TicketItem, TicketListQuery, TicketSummary } from '../tickets/types';

export interface TicketsExportMeta {
  total: number;
  scoped_opd?: string | null;
  summary: TicketSummary;
}

function extractFilename(contentDisposition: string | null, fallback: string): string {
  if (!contentDisposition) return fallback;
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return match?.[1] ? match[1].trim() : fallback;
}

async function downloadCsv(path: string, fallbackFilename: string): Promise<void> {
  const signal = AbortSignal.timeout(20_000);
  let response: Response;
  try {
    response = await fetch(`${env.apiBaseUrl}${path}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'text/csv, application/json' },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new ApiError(
        ClientErrorCode.Timeout,
        'Permintaan memakan waktu terlalu lama. Silakan coba lagi beberapa saat lagi.',
        0,
      );
    }
    throw new ApiError(
      ClientErrorCode.Network,
      'Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi.',
      0,
    );
  }

  if (!response.ok) {
    const headerRequestId = response.headers.get('X-Request-Id')?.trim() || undefined;
    const payload = (await response.json().catch(() => null)) as {
      error?: {
        code?: string;
        message?: string;
        details?: Record<string, unknown>;
        request_id?: string;
      };
    } | null;
    const requestId =
      typeof payload?.error?.request_id === 'string' && payload.error.request_id.trim() !== ''
        ? payload.error.request_id.trim()
        : headerRequestId;
    throw new ApiError(
      payload?.error?.code ?? ClientErrorCode.InvalidResponse,
      payload?.error?.message ?? '',
      response.status,
      payload?.error?.details,
      requestId,
    );
  }

  const blob = await response.blob();
  const filename = extractFilename(response.headers.get('Content-Disposition'), fallbackFilename);

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function downloadServicesReportCsv(query: Omit<ServiceListQuery, 'page' | 'per_page'> = {}) {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.category) params.set('category', query.category);
  if (query.opd) params.set('opd', query.opd);
  if (query.lifecycle_status) params.set('lifecycle_status', query.lifecycle_status);
  if (query.health_status) params.set('health_status', query.health_status);
  if (query.include_archived) params.set('include_archived', 'true');
  const qs = params.toString();
  return downloadCsv(`/reports/services.csv${qs ? `?${qs}` : ''}`, 'prima-services.csv');
}

export function downloadSimilarityReportCsv(query: Omit<SimilarityPairFilter, 'page' | 'per_page'> = {}) {
  const params = new URLSearchParams();
  if (query.category) params.set('category', query.category);
  if (query.review_status) params.set('review_status', query.review_status);
  if (query.search) params.set('search', query.search);
  const qs = params.toString();
  return downloadCsv(`/reports/similarity.csv${qs ? `?${qs}` : ''}`, 'prima-similarity.csv');
}

function buildTicketsReportParams(query: Omit<TicketListQuery, 'page' | 'per_page'> = {}): string {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.priority) params.set('priority', query.priority);
  if (query.category) params.set('category', query.category);
  if (query.source) params.set('source', query.source);
  if (query.escalated_csirt) params.set('escalated_csirt', query.escalated_csirt);
  if (query.opd_name) params.set('opd_name', query.opd_name);
  if (query.service_id) params.set('service_id', String(query.service_id));
  if (query.search) params.set('search', query.search);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function downloadTicketsReportCsv(query: Omit<TicketListQuery, 'page' | 'per_page'> = {}) {
  return downloadCsv(`/reports/tickets.csv${buildTicketsReportParams(query)}`, 'prima-tickets.csv');
}

export async function fetchTicketsReportJson(query: Omit<TicketListQuery, 'page' | 'per_page'> = {}) {
  return apiClient.get<TicketItem[], TicketsExportMeta>(
    `/reports/tickets.json${buildTicketsReportParams(query)}`,
    { timeoutMs: 25_000 },
  );
}
