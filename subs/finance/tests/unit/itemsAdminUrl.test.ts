import { describe, expect, it } from 'vitest';
import { itemsAdminUrl } from '../../src/lib/itemsAdminUrl';

describe('itemsAdminUrl', () => {
  it('uses the configured URL without a trailing slash', () => {
    expect(itemsAdminUrl('https://dev-items.spookydecs.com')).toBe('https://dev-items.spookydecs.com');
    expect(itemsAdminUrl('https://items.spookydecs.com/')).toBe('https://items.spookydecs.com');
  });

  it('returns an empty string when the key is absent or not a string', () => {
    expect(itemsAdminUrl(undefined)).toBe('');
    expect(itemsAdminUrl('')).toBe('');
    expect(itemsAdminUrl(42)).toBe('');
  });
});
