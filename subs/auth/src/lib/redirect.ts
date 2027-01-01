/**
 * Redirect allowlist for the post-login `?redirect=` target (ported from #737).
 * Pure function: only https://spookydecs.com and *.spookydecs.com are accepted;
 * localhost is accepted only when the login page itself is on localhost.
 * Anything else (lookalikes, javascript:, userinfo tricks, relative URLs) falls
 * back to `fallback` (the caller passes config ADMIN_URL; the admin dashboard
 * literal is the last resort).
 */
export const DEFAULT_REDIRECT = 'https://admin.spookydecs.com';

export function safeRedirect(
  raw: string | null,
  pageHost: string = location.hostname,
  fallback: string = DEFAULT_REDIRECT,
): string {
  if (!raw) return fallback;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return fallback;
  }
  if (u.username || u.password) return fallback;
  const h = u.hostname;
  const isSpooky =
    u.protocol === 'https:' && (h === 'spookydecs.com' || h.endsWith('.spookydecs.com'));
  const isLocal =
    pageHost === 'localhost' && h === 'localhost' && (u.protocol === 'http:' || u.protocol === 'https:');
  return isSpooky || isLocal ? u.href : fallback;
}
