/**
 * classifyRecord (C3) and getOverdueChip (C5a). Unplaceable values use 'garbage'/''
 * and ISO strings (unplaceable after #877 Phase B).
 *   npx vitest run subs/maintenance
 */
import { describe, it, expect } from 'vitest';
import { bucketRank, classifyRecord, formatScheduledDate, getOverdueChip } from '../../src/config/maintenanceConfig';

const cur = bucketRank('2026 Halloween');
const rec = (status: string, date_scheduled?: string) =>
  ({ status, date_scheduled }) as Parameters<typeof classifyRecord>[0];

describe('classifyRecord', () => {
  it('current bucket scheduled -> current', () => expect(classifyRecord(rec('scheduled', '2026 Halloween'), cur)).toBe('current'));
  it('current bucket in_progress -> current', () => expect(classifyRecord(rec('in_progress', '2026 Halloween'), cur)).toBe('current'));
  it('past bucket (grace/overdue) stays current', () => expect(classifyRecord(rec('scheduled', '2026 Off-Season'), cur)).toBe('current'));
  it('cross-year past bucket is current', () => expect(classifyRecord(rec('scheduled', '2025 Christmas'), cur)).toBe('current'));
  it('future bucket scheduled -> upcoming', () => expect(classifyRecord(rec('scheduled', '2026 Christmas'), cur)).toBe('upcoming'));
  it('future bucket in_progress -> upcoming', () => expect(classifyRecord(rec('in_progress', '2027 Off-Season'), cur)).toBe('upcoming'));
  it('no date_scheduled -> unscheduled', () => expect(classifyRecord(rec('scheduled'), cur)).toBe('unscheduled'));
  it.each(['garbage', '', '2026-08-15', '2026-08-15T00:00:00', '2026 halloween'])('unplaceable %j -> unscheduled', (v) => expect(classifyRecord(rec('scheduled', v), cur)).toBe('unscheduled'));
  it('completed wins regardless of bucket', () => {
    expect(classifyRecord(rec('completed', '2026 Halloween'), cur)).toBe('completed');
    expect(classifyRecord(rec('completed'), cur)).toBe('completed');
  });
  it('cancelled is never current/upcoming', () => {
    expect(classifyRecord(rec('cancelled', '2026 Halloween'), cur)).toBe('cancelled');
    expect(classifyRecord(rec('cancelled', '2027 Halloween'), cur)).toBe('cancelled');
  });
  it('null currentRank -> unscheduled for open work', () => expect(classifyRecord(rec('scheduled', '2026 Halloween'), null)).toBe('unscheduled'));
});

describe('bucketRank / formatScheduledDate (#877 Phase B)', () => {
  it('ranks strict buckets', () => expect(bucketRank('2026 Christmas')).toBe(2026 * 3 + 2));
  it.each(['2026-08-15', '2026-08-15T00:00:00', '2026 halloween', ' 2026 Halloween', '2026 Foo', ''])('unplaceable %j -> null', (v) => expect(bucketRank(v)).toBeNull());
  it('undefined -> null', () => expect(bucketRank(undefined)).toBeNull());
  it('formatScheduledDate: empty -> Not scheduled', () => expect(formatScheduledDate('')).toBe('Not scheduled'));
  it('formatScheduledDate: value as-is', () => {
    expect(formatScheduledDate('2026 Halloween')).toBe('2026 Halloween');
    expect(formatScheduledDate('2026-08-15')).toBe('2026-08-15');
  });
});

describe('getOverdueChip', () => {
  it('null/undefined -> null', () => {
    expect(getOverdueChip(null)).toBeNull();
    expect(getOverdueChip(undefined)).toBeNull();
  });
  it('plural days, danger', () => expect(getOverdueChip({ days_overdue: 112 })).toEqual({ label: 'Overdue (112 days)', color: 'danger' }));
  it('singular day', () => expect(getOverdueChip({ days_overdue: 1 })?.label).toBe('Overdue (1 day)'));
});
