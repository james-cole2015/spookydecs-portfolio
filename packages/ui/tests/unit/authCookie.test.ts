import { describe, expect, it } from 'vitest';
import {
  authCookieSettings,
  buildClearAuthCookie,
  DEFAULT_AUTH_COOKIE_DOMAIN,
  DEFAULT_AUTH_COOKIE_NAME,
} from '../../src/lib/authCookie';

const PAST = 'expires=Thu, 01 Jan 1970 00:00:00 GMT';

describe('authCookieSettings', () => {
  it('defaults when the keys are absent, empty or not strings', () => {
    const want = { name: DEFAULT_AUTH_COOKIE_NAME, domain: DEFAULT_AUTH_COOKIE_DOMAIN };
    expect(authCookieSettings({}, 'admin.spookydecs.com')).toEqual(want);
    expect(authCookieSettings({ AUTH_COOKIE_NAME: '', AUTH_COOKIE_DOMAIN: 3 }, 'admin.spookydecs.com')).toEqual(want);
  });

  it('never applies a domain on localhost', () => {
    expect(authCookieSettings({ AUTH_COOKIE_DOMAIN: '.example.com' }, 'localhost').domain).toBeNull();
  });
});

// CD4 logout row, verbatim. AppHeader writes exactly this string.
describe('buildClearAuthCookie (CD4 golden table)', () => {
  it('is byte-identical to the previous logout string with defaults', () => {
    expect(buildClearAuthCookie(authCookieSettings({}, 'admin.spookydecs.com'))).toBe(
      `spookydecs_auth=; domain=.spookydecs.com; path=/; ${PAST}; secure; samesite=lax`,
    );
  });

  it('omits the domain on localhost', () => {
    expect(buildClearAuthCookie(authCookieSettings({}, 'localhost'))).toBe(
      `spookydecs_auth=; path=/; ${PAST}; secure; samesite=lax`,
    );
  });

  it('uses the configured name and domain', () => {
    const config = { AUTH_COOKIE_NAME: 'spookydecs_auth_dev', AUTH_COOKIE_DOMAIN: '.example.com' };
    expect(buildClearAuthCookie(authCookieSettings(config, 'admin.example.com'))).toBe(
      `spookydecs_auth_dev=; domain=.example.com; path=/; ${PAST}; secure; samesite=lax`,
    );
  });

  it('needs nothing from window.SpookyAuth, so today\'s CDN shape is enough', () => {
    // Today's global has no clearAuthCookie/cookieName; the builder must not read it.
    const g = globalThis as { window?: unknown };
    const before = g.window;
    g.window = {
      SpookyAuth: new Proxy({}, { get: () => { throw new Error('SpookyAuth must not be read'); } }),
    };
    try {
      expect(buildClearAuthCookie(authCookieSettings({}, 'admin.spookydecs.com'))).toContain('spookydecs_auth=;');
    } finally {
      g.window = before;
    }
  });
});
