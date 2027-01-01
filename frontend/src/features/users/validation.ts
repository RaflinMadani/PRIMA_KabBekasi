export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_BYTES = 72;

export const ALLOWED_EMAIL_DOMAINS = ['bekasikab.go.id', 'gmail.com'] as const;

export const PASSWORD_RULES_HINT =
  'Minimal 12 karakter, wajib mengandung huruf besar (A-Z), huruf kecil (a-z), angka (0-9), simbol, dan tanpa spasi.';

export const EMAIL_DOMAIN_HINT =
  'Hanya menerima email berdomain @bekasikab.go.id atau @gmail.com.';

export function validatePassword(password: string, username?: string): string | null {
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) {
    return `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }

  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return `Kata sandi maksimal ${MAX_PASSWORD_BYTES} byte.`;
  }

  if (/\s/.test(password)) {
    return 'Kata sandi tidak boleh mengandung spasi.';
  }

  const missing: string[] = [];
  if (!/[a-z]/.test(password)) {
    missing.push('huruf kecil (a-z)');
  }
  if (!/[A-Z]/.test(password)) {
    missing.push('huruf besar (A-Z)');
  }
  if (!/[0-9]/.test(password)) {
    missing.push('angka (0-9)');
  }
  if (!/[\p{P}\p{S}]/u.test(password)) {
    missing.push('simbol');
  }
  if (missing.length > 0) {
    return `Kata sandi wajib mengandung ${missing.join(', ')}.`;
  }

  const cleanUser = username?.trim().toLowerCase() ?? '';
  if (cleanUser.length >= 3 && password.toLowerCase().includes(cleanUser)) {
    return 'Kata sandi tidak boleh sama dengan atau mengandung username.';
  }

  return null;
}

export function validateAllowedEmail(rawEmail: string): string | null {
  const trimmed = rawEmail.trim().toLowerCase();
  if (!trimmed) {
    return null;
  }

  if (trimmed.length > 160) {
    return 'Email maksimal 160 karakter.';
  }

  if (/\s/.test(trimmed)) {
    return 'Format email tidak valid.';
  }

  const parts = trimmed.split('@');
  if (
    parts.length !== 2 ||
    !parts[0] ||
    !parts[1] ||
    !parts[1].includes('.') ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
  ) {
    return 'Format email tidak valid.';
  }

  if (!ALLOWED_EMAIL_DOMAINS.includes(parts[1] as (typeof ALLOWED_EMAIL_DOMAINS)[number])) {
    return 'Email harus menggunakan domain @bekasikab.go.id atau @gmail.com.';
  }

  return null;
}
