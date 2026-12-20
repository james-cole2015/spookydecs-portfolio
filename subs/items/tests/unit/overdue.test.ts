/**
 * L1 - overdue maintenance helper (#843, #875; contract C1).
 * Fixtures follow the C1 summary shape: items.by_item keyed by item id (ids may contain '#').
 */
import { describe, it, expect } from 'vitest';
import {
  getOverdueSummary, overdueChipLabel, daysOverdue, countOverdueItems, FILTER_OPTIONS,
} from '../../src/config/itemsConfig';
import type { OverdueSummaryResponse } from '../../src/api/types';

const rec = (id: string, bucket: string, end: string) => ({
  record_id: id, title: `Title ${id}`, record_type: 'inspection', status: 'scheduled',
  criticality: 'standard', bucket, bucket_end: end, days_overdue: 10,
});

function summary(byItem: OverdueSummaryResponse['items']['by_item']): OverdueSummaryResponse {
  return { as_of: '2026-12-20', grace_days: 0, items: { count: Object.keys(byItem).length, by_item: byItem } };
}

const one = summary({
  'ITEM#1': { count: 1, oldest_bucket: '2026 Off-Season', oldest_bucket_end: '2026-08-31', records: [rec('MR-1', '2026 Off-Season', '2026-08-31')] },
});

describe('getOverdueSummary', () => {
  it('returns null when the summary is null/undefined, empty, or lacks the item', () => {
    expect(getOverdueSummary({ id: 'X', status: 'Packed' }, null)).toBeNull();
    expect(getOverdueSummary({ id: 'X', status: 'Packed' }, undefined)).toBeNull();
    expect(getOverdueSummary({ id: 'X', status: 'Packed' }, summary({}))).toBeNull();
    expect(getOverdueSummary({ id: 'X', status: 'Packed' }, one)).toBeNull();
    expect(getOverdueSummary({ id: 'ITEM#1', status: 'Packed' }, summary({ 'ITEM#1': { count: 0, records: [] } }))).toBeNull();
  });

  it('returns null for Retired items even if present in the summary', () => {
    expect(getOverdueSummary({ id: 'ITEM#1', status: 'Retired' }, one)).toBeNull();
  });

  it('looks up ids containing # by raw key', () => {
    expect(getOverdueSummary({ id: 'ITEM#1', status: 'Packed' }, one))
      .toMatchObject({ overdue: true, count: 1, oldestBucket: '2026 Off-Season', oldestBucketEnd: '2026-08-31' });
  });

  it('uses server count/oldest and sorts entries oldest first', () => {
    const s = getOverdueSummary({ id: 'A', status: 'Deployed' }, summary({
      A: {
        count: 3, oldest_bucket: '2025 Halloween', oldest_bucket_end: '2025-10-31',
        records: [rec('MR-A', '2026 Halloween', '2026-10-31'), rec('MR-B', '2025 Halloween', '2025-10-31'), rec('MR-C', '2026 Off-Season', '2026-08-31')],
      },
    }))!;
    expect(s.count).toBe(3);
    expect(s.oldestBucket).toBe('2025 Halloween');
    expect(s.entries.map((e) => e.record_id)).toEqual(['MR-B', 'MR-C', 'MR-A']);
  });

  it('tolerates records without bucket_end (sorted last)', () => {
    const s = getOverdueSummary({ id: 'A', status: 'Packed' }, summary({
      A: { count: 2, records: [{ record_id: 'MR-A' }, rec('MR-B', '2026 Off-Season', '2026-08-31')] },
    }))!;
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

  it('countOverdueItems counts items present in the summary, skips Retired, and is 0 without a summary', () => {
    const s = summary({
      A: { count: 2, records: [rec('MR-1', 'b', '2026-08-31'), rec('MR-2', 'b', '2026-08-31')] },
      B: { count: 1, records: [rec('MR-3', 'b', '2026-08-31')] },
      C: { count: 1, records: [rec('MR-4', 'b', '2026-08-31')] },
    });
    const items = [
      { id: 'A', status: 'Packed' }, { id: 'B', status: 'Packed' },
      { id: 'C', status: 'Retired' }, { id: 'D', status: 'Packed' },
    ];
    expect(countOverdueItems(items, s)).toBe(2);
    expect(countOverdueItems(items, null)).toBe(0);
  });

  it('filter option exists with label Overdue', () => {
    expect(FILTER_OPTIONS.maintenance).toContainEqual({ value: 'overdue', label: 'Overdue' });
  });
});
