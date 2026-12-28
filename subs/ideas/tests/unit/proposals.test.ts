import { describe, expect, it } from 'vitest';
import { MAX_PROPOSAL_IDS, selectAcceptAllIds } from '../../src/lib/proposalSelection';
import type { Proposal } from '../../src/config/lifecycle';

const p = (id: string, o: Partial<Proposal> = {}): Proposal => ({
  proposal_id: id,
  kind: 'step',
  source: 'tidy',
  payload: {},
  status: 'pending',
  created_at: '2026-12-28T00:00:00Z',
  ...o,
});

describe('selectAcceptAllIds (UC10)', () => {
  it('returns pending, unflagged, not-outdated ids in order', () => {
    const ids = selectAcceptAllIds({
      proposals: [
        p('a'),
        p('b', { similar_to: { kind: 'step', ref: 's1', score: 0.9 } }),
        p('c', { status: 'outdated', outdated_reason: 'description_changed' }),
        p('d', { status: 'accepted' }),
        p('e', { status: 'rejected' }),
        p('f', { kind: 'material' }),
        p('g', { outdated_reason: 'superseded' }),
      ],
    });
    expect(ids).toEqual(['a', 'f']);
  });

  it('restricts to kinds', () => {
    const idea = { proposals: [p('a'), p('b', { kind: 'step_attrs' }), p('c', { kind: 'material' })] };
    expect(selectAcceptAllIds(idea, { kinds: ['step_attrs'] })).toEqual(['b']);
    expect(selectAcceptAllIds(idea, { kinds: ['step', 'material'] })).toEqual(['a', 'c']);
    expect(selectAcceptAllIds(idea, { kinds: [] })).toEqual(['a', 'b', 'c']);
  });

  it('handles absent proposals and caps at 100', () => {
    expect(selectAcceptAllIds({})).toEqual([]);
    const many = Array.from({ length: 130 }, (_, i) => p(`p${i}`));
    const ids = selectAcceptAllIds({ proposals: many });
    expect(ids).toHaveLength(MAX_PROPOSAL_IDS);
    expect(ids[0]).toBe('p0');
  });
});
