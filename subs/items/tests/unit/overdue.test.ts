/**
 * L1 - overdue maintenance helper (#843, contracts C5/C6).
 * Fixtures follow the C6 shape: records is a map keyed by violation id.
 */
import { describe, it, expect } from 'vitest';
import {
  getOverdueSummary, overdueChipLabel, daysOverdue, countOverdueItems, FILTER_OPTIONS,
} from '../../src/config/itemsConfig';

const entry = (id: string, bucket: string, end: string) => ({
  record_id: id, bucket, bucket_end: end, record_type: 'inspection', criticality: 'standard',
});

describe('getOverdueSummary', () => {
  it('returns null when overdue_data or records is missing or empty', () => {
    expect(getOverdueSummary({ status: 'Packed' })).toBeNull();
    expect(getOverdueSummary({ status: 'Packed', maintenance: {} })).toBeNull();
    expect(getOverdueSummary({ status: 'Packed', maintenance: { overdue_data: {} } })).toBeNull();
    expect(getOverdueSummary({ status: 'Packed', maintenance: { overdue_data: { records: {} } } })).toBeNull();
  });

  it('returns null for Retired items even with stale entries', () => {
    const item = { status: 'Retired', maintenance: { overdue_data: { records: { v1: entry('MR-1', '2026 Off-Season', '2026-08-31') } } } };
    expect(getOverdueSummary(item)).toBeNull();
  });

  it('counts one entry', () => {
    const s = getOverdueSummary({ status: 'Packed', maintenance: { overdue_data: { records: { v1: entry('MR-1', '2026 Off-Season', '2026-08-31') } } } });
    expect(s).toMatchObject({ overdue: true, count: 1, oldestBucket: '2026 Off-Season', oldestBucketEnd: '2026-08-31' });
  });

  it('counts many entries and picks the oldest bucket_end, sorted oldest first', () => {
    const s = getOverdueSummary({
      status: 'Deployed',
      maintenance: { overdue_data: { records: {
        a: entry('MR-A', '2026 Halloween', '2026-10-31'),
        b: entry('MR-B', '2025 Halloween', '2025-10-31'),
        c: entry('MR-C', '2026 Off-Season', '2026-08-31'),
        d: entry('MR-D', '2026 Off-Season', '2026-08-31'),
      } } },
    })!;
    expect(s.count).toBe(4);
    expect(s.oldestBucket).toBe('2025 Halloween');
    expect(s.oldestBucketEnd).toBe('2025-10-31');
    expect(s.entries.map((e) => e.record_id)[0]).toBe('MR-B');
    expect(s.entries[3].record_id).toBe('MR-A');
  });

  it('tolerates entries without bucket_end (sorted last)', () => {
    const s = getOverdueSummary({ status: 'Packed', maintenance: { overdue_data: { records: {
      a: { record_id: 'MR-A' }, b: entry('MR-B', '2026 Off-Season', '2026-08-31'),
    } } } })!;
    expect(s.oldestBucket).toBe('2026 Off-Season');
    expect(s.entries[1].record_id).toBe('MR-A');
  });
});

describe('overdue helpers', () => {
  it('chip label: Overdue for one, N Overdue for several', () => {
    expect(overdueChipLabel(1)).toBe('Overdue');
    expect(overdueChipLabel(3)).toBe('3 Overdue');
  });

  it('daysOverdue is whole days from bucket_end, never negative', () => {
    const today = new Date(2026, 11, 19);
    expect(daysOverdue('2026-12-09', today)).toBe(10);
    expect(daysOverdue('2027-01-01', today)).toBe(0);
    expect(daysOverdue(undefined, today)).toBe(0);
    expect(daysOverdue('garbage', today)).toBe(0);
  });

  it('countOverdueItems counts items, not records, and skips Retired', () => {
    const two = { v1: entry('MR-1', 'b', '2026-08-31'), v2: entry('MR-2', 'b', '2026-08-31') };
    const items = [
      { status: 'Packed', maintenance: { overdue_data: { records: two } } },
      { status: 'Packed', maintenance: { overdue_data: { records: { v3: entry('MR-3', 'b', '2026-08-31') } } } },
      { status: 'Retired', maintenance: { overdue_data: { records: two } } },
      { status: 'Packed' },
    ];
    expect(countOverdueItems(items)).toBe(2);
  });

  it('filter option exists with label Overdue', () => {
    expect(FILTER_OPTIONS.maintenance).toContainEqual({ value: 'overdue', label: 'Overdue' });
  });
});
