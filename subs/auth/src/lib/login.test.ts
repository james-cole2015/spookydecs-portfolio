import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { login } from './login';
import { authCookieSettings } from '../../../../packages/ui/src/lib/authCookie';

const NOW = Date.UTC(2026, 0, 1);
const EXPIRES = new Date(NOW + 3600 * 1000).toUTCString();
let written: string[] = [];

beforeEach(() => {
  written = [];
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('document', {
    set cookie(v: string) {
      written.push(v);
    },
  });
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ idToken: 'tok', expiresIn: 3600 })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function write(config: Record<string, unknown>, host: string) {
  await login('https://api.example', 'u', 'p', authCookieSettings(config, host));
  return written[0];
}

test('defaults on a deployed host are byte-identical to the previous write', async () => {
  expect(await write({}, 'auth.spookydecs.com')).toBe(
    `spookydecs_auth=tok; domain=.spookydecs.com; path=/; expires=${EXPIRES}; secure; samesite=lax`,
  );
});

test('defaults on localhost omit the domain, as before', async () => {
  expect(await write({}, 'localhost')).toBe(`spookydecs_auth=tok; path=/; expires=${EXPIRES}; secure; samesite=lax`);
});

test('AUTH_COOKIE_NAME from config is used', async () => {
  expect(await write({ AUTH_COOKIE_NAME: 'spookydecs_auth_dev' }, 'auth.spookydecs.com')).toBe(
    `spookydecs_auth_dev=tok; domain=.spookydecs.com; path=/; expires=${EXPIRES}; secure; samesite=lax`,
  );
});
