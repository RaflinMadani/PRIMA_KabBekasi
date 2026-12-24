import { apiClient } from '../../lib/api-client';
import type {
  AssigneeOption,
  CreateTicketPayload,
  TicketCommentPayload,
  TicketDetail,
  TicketItem,
  TicketListMeta,
  TicketListQuery,
  TicketLogItem,
  UpdateTicketStatusPayload,
} from './types';

function toQueryString(query: TicketListQuery): string {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.per_page) params.set('per_page', String(query.per_page));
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

export function fetchTickets(query: TicketListQuery = {}, signal?: AbortSignal) {
  return apiClient.get<TicketItem[], TicketListMeta>(`/tickets${toQueryString(query)}`, { signal });
}

export function fetchTicketById(id: number, signal?: AbortSignal) {
  return apiClient.get<TicketDetail>(`/tickets/${id}`, { signal });
}

export function fetchTicketAssignees(signal?: AbortSignal) {
  return apiClient.get<AssigneeOption[]>('/tickets/assignees', { signal });
}

export function createTicket(payload: CreateTicketPayload) {
  return apiClient.post<TicketDetail>('/tickets', payload);
}

export function updateTicketStatus(id: number, payload: UpdateTicketStatusPayload) {
  return apiClient.patch<TicketDetail>(`/tickets/${id}/status`, payload);
}

export function addTicketComment(id: number, payload: TicketCommentPayload) {
  return apiClient.post<TicketLogItem>(`/tickets/${id}/comments`, payload);
}
