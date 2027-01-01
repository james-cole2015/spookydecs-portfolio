import { afterEach, describe, expect, it, vi } from 'vitest';

// The package entry pulls in React components; only the accessor is needed here.
vi.mock('@spookydecs/ui', async () => await import('../../../../packages/ui/src/lib/environment'));

import { setLoadedConfig } from '../../../../packages/ui/src/lib/environment';
import { getEnvironment, getRecords } from '../../src/api/auditApi';

afterEach(() => vi.unstubAllGlobals());

describe('audit environment', () => {
  it('queries with the config ENV, not the hostname stage', async () => {
    const urls: string[] = [];
    vi.stubGlobal('window', {
      SpookyConfig: { get: async () => ({ API_ENDPOINT: 'https://api.example', ENV: 'demo' }) },
    });
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ data: { records: [] } }));
    });
    await getRecords({ entityType: 'item' });
    expect(new URL(urls[0]).searchParams.get('environment')).toBe('demo');
  });

  it('exposes the loaded ENV to synchronous callers', () => {
    setLoadedConfig({ ENV: 'dev' });
    expect(getEnvironment()).toBe('dev');
    setLoadedConfig({});
    expect(getEnvironment()).toBe('');
  });
});
