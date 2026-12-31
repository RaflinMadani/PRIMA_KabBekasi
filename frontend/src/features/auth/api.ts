import { apiClient } from '../../lib/api-client';
import type { AuthUser, ChangePasswordPayload, LoginPayload } from './types';

export function loginRequest(payload: LoginPayload) {
  return apiClient.post<AuthUser>('/auth/login', payload);
}

export function changePasswordRequest(payload: ChangePasswordPayload) {
  return apiClient.post<AuthUser>('/auth/change-password', payload);
}

export function logoutRequest() {
  return apiClient.post<null>('/auth/logout');
}

export function fetchMe(signal?: AbortSignal) {
  return apiClient.get<AuthUser>('/auth/me', { signal });
}
