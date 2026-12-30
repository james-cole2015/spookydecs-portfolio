import { describe, expect, it } from 'vitest';
import { normalizeMaterials } from '../../src/lib/format';

describe('normalizeMaterials (N-2)', () => {
  it('round-trips status, needed_for and unknown keys', () => {
    const input = [{ name: 'Kilz', status: 'to_buy', needed_for: ['a1', 'b2'], sku: 'K-1' }];
    const out = normalizeMaterials(input as never);
    expect(out).toEqual([{ name: 'Kilz', done: false, status: 'to_buy', needed_for: ['a1', 'b2'], sku: 'K-1' }]);
  });

  it('keeps done when set and coerces to boolean', () => {
    expect(normalizeMaterials([{ name: 'Nails', done: true }])[0].done).toBe(true);
  });

  it('upgrades a bare string without touching sibling objects', () => {
    const out = normalizeMaterials(['Glue', { name: 'Tape', status: 'have', needed_for: ['x'] }]);
    expect(out[0]).toEqual({ name: 'Glue', done: false });
    expect(out[1]).toEqual({ name: 'Tape', done: false, status: 'have', needed_for: ['x'] });
  });

  it('is safe for undefined and null', () => {
    expect(normalizeMaterials(undefined)).toEqual([]);
    expect(normalizeMaterials(null)).toEqual([]);
  });
});
