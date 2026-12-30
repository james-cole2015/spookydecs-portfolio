import { describe, expect, it } from 'vitest';
import { REASON_ACTIONS, groupByReason, touchedText, whyText } from '../../src/components/review/reviewGroups';
import { carryOverYear } from '../../src/config/lifecycle';
import type { Idea } from '../../src/config/lifecycle';

const idea = (o: Partial<Idea>): Idea => ({ id: 'x', title: 't', season: 'Halloween', status: 'Idea', ...o }) as Idea;

describe('groupByReason', () => {
  it('buckets by server review_reason and drops unflagged', () => {
    const g = groupByReason([
      idea({ id: 'a', review_reason: 'stale' }),
      idea({ id: 'b', review_reason: 'carry_over' }),
      idea({ id: 'c', review_reason: 'target_passed' }),
      idea({ id: 'd', review_reason: null }),
      idea({ id: 'e' }),
    ]);
    expect(g.stale.map((i) => i.id)).toEqual(['a']);
    expect(g.carry_over.map((i) => i.id)).toEqual(['b']);
    expect(g.target_passed.map((i) => i.id)).toEqual(['c']);
  });
});

describe('REASON_ACTIONS (H-3)', () => {
  it('stale = keep/plan/pass', () => expect(REASON_ACTIONS.stale).toEqual(['keep', 'plan', 'pass']));
  it('carry-over = sendBack/pass, no keep', () => expect(REASON_ACTIONS.carry_over).toEqual(['sendBack', 'pass']));
  it('target passed = carry/plan/pass', () => expect(REASON_ACTIONS.target_passed).toEqual(['carry', 'plan', 'pass']));
});

describe('copy', () => {
  it('no touch recorded fallback', () => expect(touchedText(undefined, () => '')).toBe('No touch recorded'));
  it('touched date', () => expect(touchedText('2025-01-02', () => 'Jan 2, 2025')).toBe('Last touched Jan 2, 2025'));
  it('why shows the stored year', () => expect(whyText('target_passed', { target_year: 2024 })).toContain('2024'));
});

describe('carry year cases for #928', () => {
  const d = (s: string) => new Date(s);
  it('Building target 2027 in Oct 2027 -> 2028', () => expect(carryOverYear({ target_year: 2027 }, d('2027-10-02Z'))).toBe(2028));
  it('Planning target 2024 in 2026 -> 2027', () => expect(carryOverYear({ target_year: 2024 }, d('2026-06-01Z'))).toBe(2027));
  it('Building target 2029 in 2027 -> 2030', () => expect(carryOverYear({ target_year: 2029 }, d('2027-10-02Z'))).toBe(2030));
});
