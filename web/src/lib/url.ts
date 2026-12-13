/**
 * Validates a redirect path so only relative in-app paths are permitted.
 * Rejects protocol-relative URLs (e.g. //evil.com), backslash prefixes, and full URLs.
 */
export function getSafeRedirectPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }
  return trimmed;
}

/**
 * Validates an external URL and allows only http: or https: protocols.
 * Blocks javascript:, data:, vbscript:, and malformed URLs.
 */
export function getSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
