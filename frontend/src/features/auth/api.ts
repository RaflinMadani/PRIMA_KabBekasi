import { apiClient } from '../../lib/api-client';
import type { AuthUser, LoginPayload } from './types';

export function loginRequest(payload: LoginPayload) {
  return apiClient.post<AuthUser>('/auth/login', payload);
}

export function logoutRequest() {
  return apiClient.post<null>('/auth/logout');
}

export function fetchMe(signal?: AbortSignal) {
  return apiClient.get<AuthUser>('/auth/me', { signal });
}
