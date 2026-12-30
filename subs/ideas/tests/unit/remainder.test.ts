import { describe, expect, it } from 'vitest';
import { copyMaterialsForRemainder, copyStepsForRemainder, remainderTargetYear } from '../../src/lib/remainder';

const NOW = new Date('2027-05-01T12:00:00Z');

describe('copyStepsForRemainder', () => {
  it('keeps step_id, depends_on and status, without sharing references', () => {
    const src = [
      { step_id: 'a', title: 'Cut', status: 'done' },
      { step_id: 'b', title: 'Paint', status: 'pending', depends_on: ['a'] },
    ];
    const out = copyStepsForRemainder(src);
    expect(out).toEqual(src);
    expect(out[0]).not.toBe(src[0]);
  });
  it('tolerates missing steps', () => {
    expect(copyStepsForRemainder(undefined)).toEqual([]);
    expect(copyStepsForRemainder(null)).toEqual([]);
  });
});

describe('copyMaterialsForRemainder', () => {
  it('resets done, keeps needed_for, normalises strings', () => {
    expect(copyMaterialsForRemainder(['PVC', { name: 'Foam', done: true, needed_for: ['a'] }])).toEqual([
      { name: 'PVC', done: false },
      { name: 'Foam', done: false, needed_for: ['a'] },
    ]);
  });
});

describe('remainderTargetYear', () => {
  it('carries current and future years', () => {
    expect(remainderTargetYear(2027, NOW)).toEqual({ target_year: 2027 });
    expect(remainderTargetYear(2029, NOW)).toEqual({ target_year: 2029 });
  });
  it('omits past, null, missing and non-number values (never null)', () => {
    for (const v of [2026, null, undefined, '2028', NaN]) {
      expect(remainderTargetYear(v, NOW)).toEqual({});
    }
  });
});
