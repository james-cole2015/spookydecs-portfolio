import { test, expect } from 'vitest';
import { safeRedirect, DEFAULT_REDIRECT as D } from './redirect';

const cases: [string, string | null, string, string][] = [
  ['null', null, 'admin.spookydecs.com', D],
  ['empty', '', 'admin.spookydecs.com', D],
  ['evil', 'https://evil.example', 'auth.spookydecs.com', D],
  ['suffix lookalike', 'https://spookydecs.com.evil.com', 'auth.spookydecs.com', D],
  ['prefix lookalike', 'https://evil-spookydecs.com', 'auth.spookydecs.com', D],
  ['javascript', 'javascript:alert(1)', 'auth.spookydecs.com', D],
  ['data', 'data:text/html,hi', 'auth.spookydecs.com', D],
  ['userinfo', 'https://admin.spookydecs.com@evil.com', 'auth.spookydecs.com', D],
  ['userinfo2', 'https://user:pw@admin.spookydecs.com', 'auth.spookydecs.com', D],
  ['relative', '/x', 'auth.spookydecs.com', D],
  ['http spooky', 'http://admin.spookydecs.com', 'auth.spookydecs.com', D],
  ['localhost on prod page', 'http://localhost:3000/', 'auth.spookydecs.com', D],
  ['valid dev sub', 'https://dev-items.spookydecs.com/foo?x=1', 'auth.spookydecs.com', 'https://dev-items.spookydecs.com/foo?x=1'],
  ['valid demo', 'https://demo-admin.spookydecs.com/', 'auth.spookydecs.com', 'https://demo-admin.spookydecs.com/'],
  ['apex', 'https://spookydecs.com/', 'auth.spookydecs.com', 'https://spookydecs.com/'],
  ['localhost on localhost', 'http://localhost:3000/a', 'localhost', 'http://localhost:3000/a'],
];
for (const [name, raw, host, want] of cases) {
  test(name, () => expect(safeRedirect(raw, host)).toBe(want));
}

test('no redirect parameter returns the config ADMIN_URL fallback', () => {
  const admin = 'https://admin.spookydecs.com';
  expect(safeRedirect(null, 'auth.spookydecs.com', admin)).toBe(admin);
});
test('every rejection uses the fallback', () => {
  const fb = 'https://dev-admin.spookydecs.com';
  for (const raw of [null, '', '/x', 'https://evil.example', 'https://u:p@admin.spookydecs.com']) {
    expect(safeRedirect(raw, 'auth.spookydecs.com', fb)).toBe(fb);
  }
});
