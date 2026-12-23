import { describe, expect, it } from 'vitest';
import { hasLegacySessions } from '../../src/lib/legacyStats';

describe('hasLegacySessions', () => {
  it('is false for missing stats', () => {
    expect(hasLegacySessions(undefined)).toBe(false);
    expect(hasLegacySessions(null)).toBe(false);
    expect(hasLegacySessions({})).toBe(false);
  });
  it('is false for zero', () => {
    expect(hasLegacySessions({ total_sessions: 0 })).toBe(false);
  });
  it('is true for positive counts', () => {
    expect(hasLegacySessions({ total_sessions: 3 })).toBe(true);
    expect(hasLegacySessions({ total_sessions: '2' as unknown as number })).toBe(true);
  });
});
