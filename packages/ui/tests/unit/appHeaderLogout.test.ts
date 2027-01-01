/**
 * Runs AppHeader's real logout handler: the component is server-rendered with the
 * HeroUI primitives stubbed so the Logout button's onPress can be captured.
 */
import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  presses: [] as Array<() => void>,
}));

vi.mock('@heroui/react', () => {
  const Pass = ({ children }: { children?: unknown }) => (typeof children === 'function' ? null : (children ?? null));
  const Button = ({ onPress }: { onPress?: () => void }) => {
    if (onPress) state.presses.push(onPress);
    return null;
  };
  const names = [
    'Navbar', 'NavbarBrand', 'NavbarContent', 'NavbarItem', 'NavbarMenu', 'NavbarMenuItem', 'NavbarMenuToggle',
    'Dropdown', 'DropdownTrigger', 'DropdownMenu', 'DropdownItem', 'Avatar', 'Chip',
  ];
  return { ...Object.fromEntries(names.map((n) => [n, Pass])), Button };
});
vi.mock('../../src/providers/ConfigProvider', () => ({ useConfig: () => state.config }));
vi.mock('../../src/hooks/useAuth', () => ({ useAuth: () => ({ claims: null }) }));
vi.mock('../../src/components/ThemeSwitch', () => ({ ThemeSwitch: () => null }));
vi.mock('../../src/components/DemoResetBanner', () => ({ DemoResetBanner: () => null }));
vi.mock('../../src/components/chips', () => ({ roleChipColor: () => 'default' }));
vi.mock('../../src/components/LogoMark', () => ({ LogoMark: (): ReactNode => null }));

import { AppHeader } from '../../src/components/AppHeader';

afterEach(() => {
  vi.unstubAllGlobals();
  state.presses.length = 0;
});

function logout(config: Record<string, unknown>) {
  state.config = config;
  const written: string[] = [];
  const location = { hostname: 'admin.spookydecs.com', origin: 'https://admin.spookydecs.com', href: '' };
  // Today's CDN global: no clearAuthCookie, cookieName or cookieDomain.
  const SpookyAuth = {
    getAuthToken: () => null,
    buildHeaders: () => ({}),
    redirectToLogin: async () => {},
    endDemoSession: () => {},
    getTokenClaims: () => null,
    hasMinRole: () => false,
    hasEnvAccess: () => true,
    enforceEnvAccess: () => true,
  };
  vi.stubGlobal('location', location);
  vi.stubGlobal('window', { location, SpookyAuth });
  vi.stubGlobal('document', {
    set cookie(v: string) {
      written.push(v);
    },
  });
  renderToString(createElement(AppHeader, { pageTitle: 'Admin' }));
  state.presses[0]();
  return { written, href: location.href };
}

describe('AppHeader logout', () => {
  it("writes CD4's logout string and redirects, with today's SpookyAuth members only", () => {
    const { written, href } = logout({ AUTH_URL: 'https://auth.spookydecs.com' });
    expect(written).toEqual([
      'spookydecs_auth=; domain=.spookydecs.com; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; secure; samesite=lax',
    ]);
    expect(href).toBe('https://auth.spookydecs.com?redirect=https%3A%2F%2Fadmin.spookydecs.com');
  });

  it('clears the configured cookie name', () => {
    const { written } = logout({ AUTH_URL: 'https://auth.spookydecs.com', AUTH_COOKIE_NAME: 'spookydecs_auth_dev' });
    expect(written[0].startsWith('spookydecs_auth_dev=; domain=.spookydecs.com;')).toBe(true);
  });
});
