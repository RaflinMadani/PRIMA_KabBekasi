import type { AuthProvider, UserRole } from '../auth/types';

export interface UserRecord {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  opd_name: string | null;
  auth_provider: AuthProvider;
  external_subject_id: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserSummary {
  total: number;
  active: number;
  inactive: number;
  admin_count: number;
  csirt_count: number;
  operator_count: number;
  sso_count: number;
}

export interface UserListMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
  summary: UserSummary;
}

export interface UserListQuery {
  search?: string;
  role?: UserRole | '';
  opd?: string;
  is_active?: 'true' | 'false' | '';
  auth_provider?: AuthProvider | '';
  page?: number;
  per_page?: number;
}

export interface CreateUserPayload {
  username: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  opd_name: string | null;
  auth_provider: AuthProvider;
  password?: string;
  external_subject_id?: string | null;
}

export interface UpdateUserPayload {
  full_name: string;
  email: string | null;
  role: UserRole;
  opd_name: string | null;
}

export interface UpdateUserStatusPayload {
  is_active: boolean;
}

export interface ResetPasswordPayload {
  new_password: string;
}

export const AUTH_PROVIDER_LABELS: Record<AuthProvider, string> = {
  local: 'Lokal',
  sso: 'SSO',
};
