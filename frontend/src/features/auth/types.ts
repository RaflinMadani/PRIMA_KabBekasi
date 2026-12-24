export type UserRole = 'admin_kominfo' | 'tim_csirt' | 'operator_opd';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  opd_name: string | null;
  last_login_at: string | null;
}

export interface LoginPayload {
  username: string;
  password: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin_kominfo: 'Admin Kominfo',
  tim_csirt: 'Tim CSIRT',
  operator_opd: 'Operator OPD',
};
