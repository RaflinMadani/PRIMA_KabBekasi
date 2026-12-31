export type UserRole = 'admin_kominfo' | 'tim_csirt' | 'operator_opd';
export type AuthProvider = 'local' | 'sso';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  email?: string | null;
  role: UserRole;
  opd_name: string | null;
  auth_provider?: AuthProvider;
  must_change_password?: boolean;
  last_login_at: string | null;
}

export interface LoginPayload {
  username: string;
  password: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin_kominfo: 'Admin Kominfo',
  tim_csirt: 'Tim CSIRT',
  operator_opd: 'Operator OPD',
};

/** Menampilkan nama pengguna yang bersih tanpa duplikasi label peran (mis. Administrator Diskominfosantik + Admin Kominfo). */
export function formatUserIdentity(fullName: string, role: UserRole): string {
  const cleanName = fullName.trim();
  const roleLabel = ROLE_LABELS[role];
  if (!cleanName) return roleLabel;
  const lower = cleanName.toLowerCase();
  if (role === 'admin_kominfo' && (lower.includes('admin') || lower.includes('kominfo'))) {
    return cleanName;
  }
  if (lower.includes(roleLabel.toLowerCase())) {
    return cleanName;
  }
  return `${cleanName} · ${roleLabel}`;
}
