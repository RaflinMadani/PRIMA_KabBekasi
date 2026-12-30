/**
 * Validates that a URL uses an explicit http: or https: scheme.
 * Returns the normalized URL string or null for invalid or disallowed schemes
 * (e.g. javascript:, data:, vbscript:).
 */
export function toSafeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}
