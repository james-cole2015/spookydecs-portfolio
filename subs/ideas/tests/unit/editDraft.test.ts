import { describe, expect, it } from 'vitest';
import type { Idea } from '../../src/config/lifecycle';
import { buildPatch, cardFor, canAutoReapply, dropStepRefs, mergeBuildingSteps, overlayMine, seedDraft } from '../../src/components/edit/draft';

const idea = (over: Partial<Idea> = {}): Idea =>
  ({
    id: 'i1', title: 'Skull', season: 'Halloween', status: 'Planning',
    description_check: { what: true, size: false, look: false, attested_at: '2026-01-01' },
    description_robust: false, proposals: [], proposals_rev: 3, plan_gaps: [], igor_description: 'x', tidy_last: undefined,
    build_instructions: [{ step_id: 'a', title: 'Cut', status: 'done', completed_at: 't', source_proposal_id: 'p1' }],
    materials: ['Glue', { name: 'Kilz', status: 'to_buy', needed_for: ['a'], sku: 's' }],
    ...over,
  }) as Idea;

describe('buildPatch', () => {
  it('never contains server-managed or derived fields, or attested_at / identity', () => {
    const i = idea();
    const patch = buildPatch(seedDraft(i), i);
    for (const k of ['proposals', 'proposals_rev', 'plan_draft', 'tidy_last', 'igor_description', 'description_robust', 'description_unmet', 'plan_gaps', 'last_touched_at', 'id', 'title', 'season']) {
      expect(patch).not.toHaveProperty(k);
    }
    expect(patch.description_check).toEqual({ what: true, size: false, look: false });
  });
  it('never sends a legacy where flag from old data', () => {
    const i = idea({ description_check: { what: true, size: true, look: true, where: true } as never });
    expect(buildPatch(seedDraft(i), i).description_check).toEqual({ what: true, size: true, look: true });
  });
  it('round-trips step unknown keys and material keys; never sends target_year null/undefined', () => {
    const i = idea();
    const patch = buildPatch(seedDraft(i), i) as any;
    expect(patch.build_instructions[0]).toMatchObject({ step_id: 'a', source_proposal_id: 'p1', step: 1 });
    expect(patch.materials[0]).toEqual({ name: 'Glue', done: false });
    expect(patch.materials[1]).toMatchObject({ status: 'to_buy', needed_for: ['a'], sku: 's' });
    expect(patch).not.toHaveProperty('target_year');
  });
  it('omits unset step fields (defaults never sent)', () => {
    const i = idea();
    const d = seedDraft(i);
    d.steps.push({ step_id: 'n'.repeat(32), title: 'New', est_min: undefined, location: undefined, depends_on: [] });
    const out = (buildPatch(d, i) as any).build_instructions[1];
    expect(Object.keys(out).sort()).toEqual(['step', 'step_id', 'title']);
  });
  it('clears cost only when the record had one', () => {
    const d = seedDraft(idea({ estimated_cost: 5 }));
    d.estimated_cost = '';
    expect(buildPatch(d, { estimated_cost: 5 })).toHaveProperty('estimated_cost', null);
    expect(buildPatch(d, {})).not.toHaveProperty('estimated_cost');
  });
});

describe('Building merge and conflicts', () => {
  it('keeps a step the assistant marked done', () => {
    const stale = [{ step_id: 'a', title: 'Cut', status: 'pending' as const }];
    const out = mergeBuildingSteps(stale, [{ step_id: 'a', title: 'Cut', status: 'done', completed_at: 't' }]);
    expect(out[0]).toMatchObject({ status: 'done', completed_at: 't' });
  });
  it('auto-reapplies only when changed fields are disjoint', () => {
    const base = seedDraft(idea());
    const mine = { ...base, notes: 'mine' };
    expect(canAutoReapply(base, mine, { ...base, link: 'http://x' })).toBe(true);
    expect(canAutoReapply(base, mine, { ...base, notes: 'theirs' })).toBe(false);
    expect(overlayMine(base, mine, { ...base, link: 'http://x' })).toMatchObject({ notes: 'mine', link: 'http://x' });
  });
  it('deleting a step drops references', () => {
    const d = seedDraft(idea());
    d.steps.push({ step_id: 'b', title: 'B', depends_on: ['a'] });
    const out = dropStepRefs(d, 'a');
    expect(out.steps.map((s) => s.step_id)).toEqual(['b']);
    expect(out.steps[0].depends_on).toEqual([]);
    expect(out.materials[1].needed_for).toEqual([]);
  });
});

describe('scratchpad in the draft', () => {
  it('seeds from the record, is sent with Save, and is omitted when the record has none', () => {
    const i = idea({ scratchpad: 'notes to tidy' });
    const d = seedDraft(i);
    expect(d.scratchpad).toBe('notes to tidy');
    expect(buildPatch(d, i)).toHaveProperty('scratchpad', 'notes to tidy');
    expect(buildPatch(seedDraft(idea()), idea())).not.toHaveProperty('scratchpad');
  });
  it('an edit makes the draft dirty against the base and is sent', () => {
    const i = idea({ scratchpad: 'a' });
    const base = seedDraft(i);
    const d = { ...base, scratchpad: 'a b' };
    expect(canAutoReapply(base, d, { ...base, notes: 'x' })).toBe(true);
    expect(buildPatch(d, i)).toHaveProperty('scratchpad', 'a b');
  });
});

describe('cardFor', () => {
  it('routes materials needed_for before steps', () => {
    expect(cardFor('materials[0].needed_for references unknown step_id')).toBe('materials');
  });
  it('routes the other areas', () => {
    expect(cardFor('build_instructions[1].depends_on invalid')).toBe('steps');
    expect(cardFor('description too short')).toBe('description');
    expect(cardFor('title is required')).toBe('basics');
    expect(cardFor('boom')).toBeUndefined();
  });
});
