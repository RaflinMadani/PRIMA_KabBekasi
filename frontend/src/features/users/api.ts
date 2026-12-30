import { apiClient } from '../../lib/api-client';
import type {
  CreateUserPayload,
  ResetPasswordPayload,
  UpdateUserPayload,
  UpdateUserStatusPayload,
  UserListMeta,
  UserListQuery,
  UserRecord,
} from './types';

function buildUsersQueryString(query: UserListQuery): string {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.role) params.set('role', query.role);
  if (query.opd?.trim()) params.set('opd', query.opd.trim());
  if (query.is_active) params.set('is_active', query.is_active);
  if (query.auth_provider) params.set('auth_provider', query.auth_provider);
  if (query.page) params.set('page', String(query.page));
  if (query.per_page) params.set('per_page', String(query.per_page));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchUsers(query: UserListQuery = {}, signal?: AbortSignal) {
  return apiClient.get<UserRecord[], UserListMeta>(`/users${buildUsersQueryString(query)}`, { signal });
}

export async function createUser(payload: CreateUserPayload) {
  const res = await apiClient.post<UserRecord>('/users', payload);
  return res.data;
}

export async function updateUser(id: number, payload: UpdateUserPayload) {
  const res = await apiClient.put<UserRecord>(`/users/${id}`, payload);
  return res.data;
}

export async function updateUserStatus(id: number, payload: UpdateUserStatusPayload) {
  const res = await apiClient.patch<UserRecord>(`/users/${id}/status`, payload);
  return res.data;
}

export async function resetUserPassword(id: number, payload: ResetPasswordPayload) {
  const res = await apiClient.post<{ reset: boolean }>(`/users/${id}/reset-password`, payload);
  return res.data;
}
