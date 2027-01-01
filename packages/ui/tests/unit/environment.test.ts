import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLoadedEnv, isDemoEnv, setLoadedConfig } from '../../src/lib/environment';

const claims = (env?: string) =>
  vi.stubGlobal('window', { SpookyAuth: { getTokenClaims: () => (env ? { 'custom:env': env } : null) } });

afterEach(() => {
  setLoadedConfig({});
  vi.unstubAllGlobals();
});

describe('environment accessor', () => {
  it('returns null until a config with ENV is recorded', () => {
    expect(getLoadedEnv()).toBeNull();
    setLoadedConfig({ ENV: 'dev' });
    expect(getLoadedEnv()).toBe('dev');
    setLoadedConfig({ ENV: '' });
    expect(getLoadedEnv()).toBeNull();
  });

  it('is demo when the config ENV says so', () => {
    claims();
    setLoadedConfig({ ENV: 'demo' });
    expect(isDemoEnv()).toBe(true);
  });

  it('is demo from the token claim as a fall-through', () => {
    claims('demo');
    expect(isDemoEnv()).toBe(true);
  });

  it('is not demo otherwise, including on a demo- hostname', () => {
    vi.stubGlobal('window', { location: { hostname: 'demo-items.spookydecs.com' } });
    setLoadedConfig({ ENV: 'prod' });
    expect(isDemoEnv()).toBe(false);
  });
});
