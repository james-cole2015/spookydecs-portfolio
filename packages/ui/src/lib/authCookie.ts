/**
 * Auth cookie settings from runtime config (CD2/CD4). Pure, no React import.
 * The clear string is owned here (not taken from the CDN) so logout never
 * depends on the CDN version.
 */
export const DEFAULT_AUTH_COOKIE_NAME = 'spookydecs_auth';
export const DEFAULT_AUTH_COOKIE_DOMAIN = '.spookydecs.com';

export interface AuthCookieSettings {
  name: string;
  /** null = omit the domain attribute (localhost). */
  domain: string | null;
}

// An empty or non-string value falls back to the default (never a nameless cookie).
const pick = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v : fallback);

export function authCookieSettings(
  config: Record<string, unknown>,
  hostname: string = location.hostname,
): AuthCookieSettings {
  return {
    name: pick(config.AUTH_COOKIE_NAME, DEFAULT_AUTH_COOKIE_NAME),
    domain: hostname === 'localhost' ? null : pick(config.AUTH_COOKIE_DOMAIN, DEFAULT_AUTH_COOKIE_DOMAIN),
  };
}

export function buildClearAuthCookie(s: AuthCookieSettings): string {
  return `${s.name}=; ${s.domain ? `domain=${s.domain}; ` : ''}path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; secure; samesite=lax`;
}
