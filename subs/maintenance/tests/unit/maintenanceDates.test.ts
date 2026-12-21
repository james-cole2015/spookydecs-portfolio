/**
 * Parity with lambdas maint_dates.py (#837): same JSON fixture drives both. Keep
 * tests/unit/fixtures/maint_dates_parity.json identical to lambdas
 * shared/layers/tests/fixtures/maint_dates_parity.json.
 *
 *   npx vitest run subs/maintenance
 */
import { describe, it, expect } from 'vitest';
import fixture from './fixtures/maint_dates_parity.json';
import { bucketChoices, nextOffSeasonBucket, calculateNextDueDate, formatFrequency, getBucketForDate, getFrequencyOptions, isValidBucket } from '../../src/config/maintenanceConfig';

const local = (iso: string): Date => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const ymd = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

describe('next due date parity', () => {
  fixture.next_due.forEach((c) => {
    it(`${c.frequency} ${c.season} ${c.task_type} from ${c.from_date}`, () => {
      const got = calculateNextDueDate(c.frequency, local(c.from_date), c.season, c.task_type, local(fixture.today));
      expect(ymd(got)).toBe(c.expected);
    });
  });
});

describe('bucket parity', () => {
  fixture.bucket_for_date.forEach((c) => {
    it(`bucket for ${c.date}`, () => expect(getBucketForDate(local(c.date))).toBe(c.expected));
  });
});

describe('is_valid_bucket parity', () => {
  fixture.is_valid_bucket.valid.forEach((v) => {
    it(`accepts ${JSON.stringify(v)}`, () => expect(isValidBucket(v)).toBe(true));
  });
  (fixture.is_valid_bucket.invalid as unknown[]).forEach((v) => {
    it(`rejects ${JSON.stringify(v)}`, () => expect(isValidBucket(v)).toBe(false));
  });
  it('rejects a trailing newline (full-string match)', () => expect(isValidBucket('2026 Halloween\n')).toBe(false));
});

describe('next_off_season_bucket parity (#891)', () => {
  fixture.next_off_season_bucket.forEach((c) => {
    it(`next off-season for ${c.date}`, () => {
      expect(nextOffSeasonBucket(local(c.date))).toBe(c.expected);
      expect(nextOffSeasonBucket(c.date)).toBe(c.expected);
    });
  });
});

describe('bucket_choices parity (#891)', () => {
  fixture.bucket_choices.forEach((c) => {
    it(`choices for ${c.date}`, () => expect(bucketChoices(local(c.date), c.count)).toEqual(c.expected));
  });
});

describe('dropped frequencies (#862)', () => {
  it('no longer offers monthly or quarterly', () => {
    expect(getFrequencyOptions().map((o) => o.value)).toEqual(['annual', 'seasonal', 'pre_season', 'post_season']);
  });
  it('still renders legacy labels for existing records', () => {
    expect(formatFrequency('monthly')).toBe('Monthly');
    expect(formatFrequency('quarterly')).toBe('Quarterly');
  });
  it('treats legacy frequencies like annual', () => {
    const from = local('2026-03-01');
    const today = local(fixture.today);
    const annual = ymd(calculateNextDueDate('annual', from, null, 'cleaning', today));
    expect(ymd(calculateNextDueDate('monthly', from, null, 'cleaning', today))).toBe(annual);
    expect(ymd(calculateNextDueDate('quarterly', from, null, 'cleaning', today))).toBe(annual);
  });
});
