import { describe, expect, it } from 'vitest';
import { applyListFilters, isDefaultParam, parseListParams, sortIdeas, targetLabel } from '../../src/lib/listFilters';
import { rowProgress } from '../../src/components/ideaRowMeta';
import type { Idea } from '../../src/config/lifecycle';

const mk = (o: Partial<Idea>): Idea => ({ id: 'x', title: 't', season: 'Halloween', status: 'Idea', ...o }) as Idea;
const parse = (qs: string) => parseListParams(new URLSearchParams(qs));

describe('parseListParams', () => {
  it('defaults', () => {
    expect(parse('')).toMatchObject({ stage: 'active', season: 'all', sort: 'newest', search: '', showStale: false });
  });
  it('maps legacy statuses', () => {
    expect(parse('status=Workbench').stage).toBe('Building');
    expect(parse('status=Considering').stage).toBe('Idea');
    expect(parse('status=Abandoned').stage).toBe('Passed');
    expect(parse('status=bogus').stage).toBe('active');
  });
  it('reads flags', () => {
    const p = parse('status=Planning&plan=needs&ready=1&drafts=1&stale=show&sort=target&season=Shared');
    expect(p).toMatchObject({ stage: 'Planning', planNeeds: true, ready: true, drafts: true, showStale: true, sort: 'target', season: 'Shared' });
  });
  it('drops defaults from the URL', () => {
    expect(isDefaultParam('status', 'active')).toBe(true);
    expect(isDefaultParam('sort', 'newest')).toBe(true);
    expect(isDefaultParam('season', 'all')).toBe(true);
    expect(isDefaultParam('stale', '')).toBe(true);
    expect(isDefaultParam('stale', 'show')).toBe(false);
    expect(isDefaultParam('status', 'Building')).toBe(false);
  });
});

describe('applyListFilters', () => {
  const ideas = [
    mk({ id: 'a', status: 'Idea' }),
    mk({ id: 'b', status: 'Planning', plan_ready: false }),
    mk({ id: 'c', status: 'Planning', plan_ready: true }),
    mk({ id: 'd', status: 'Building', ready_to_complete: true, proposal_counts: { pending: 2, outdated: 0, flagged: 0 } }),
    mk({ id: 'e', status: 'Built' }),
    mk({ id: 'f', status: 'Passed' }),
    mk({ id: 'g', status: 'Idea', stale: true }),
  ];
  const ids = (p: string) => applyListFilters(ideas, parse(p)).rows.map((i) => i.id).sort();
  it('active excludes Built/Passed and stale', () => {
    expect(ids('')).toEqual(['a', 'b', 'c', 'd']);
  });
  it('stale toggle reveals and counts', () => {
    expect(ids('stale=show')).toEqual(['a', 'b', 'c', 'd', 'g']);
    expect(applyListFilters(ideas, parse('')).staleHidden).toBe(1);
  });
  it('tabs and flags', () => {
    expect(ids('status=Built')).toEqual(['e']);
    expect(ids('status=Passed')).toEqual(['f']);
    expect(ids('status=Planning&plan=needs')).toEqual(['b']);
    expect(ids('status=Building&ready=1')).toEqual(['d']);
    expect(ids('drafts=1')).toEqual(['d']);
    expect(ids('status=Workbench')).toEqual(['d']);
  });
  it('season and search', () => {
    expect(applyListFilters([mk({ id: 'z', season: 'Christmas', title: 'Reindeer' })], parse('season=Halloween')).rows).toEqual([]);
    expect(applyListFilters([mk({ id: 'z', title: 'Reindeer' })], parse('search=reind')).rows).toHaveLength(1);
  });
});

describe('sort and labels', () => {
  it('target sorts ascending, missing last', () => {
    const out = sortIdeas([mk({ id: 'n' }), mk({ id: 'y27', target_year: 2027 }), mk({ id: 'y26', target_year: 2026 })], 'target');
    expect(out.map((i) => i.id)).toEqual(['y26', 'y27', 'n']);
  });
  it('newest/oldest by camelCase createdAt', () => {
    const l = [mk({ id: 'o', createdAt: '2025-01-01' }), mk({ id: 'n', createdAt: '2026-01-01' })];
    expect(sortIdeas(l, 'newest')[0].id).toBe('n');
    expect(sortIdeas(l, 'oldest')[0].id).toBe('o');
  });
  it('targetLabel', () => {
    expect(targetLabel(2027)).toBe('2027 offseason');
    expect(targetLabel(undefined)).toBe('—');
  });
});

describe('rowProgress', () => {
  it('Planning uses plan_gaps; Building uses steps; Built none', () => {
    expect(rowProgress(mk({ status: 'Planning', plan_gaps: [{ code: 'NO_STEPS' }, { code: 'TARGET_YEAR_MISSING' }] }))?.label).toBe('1/6');
    const b = rowProgress(mk({ status: 'Building', build_instructions: [{ status: 'done' }, { status: 'pending' }] }));
    expect(b).toMatchObject({ label: '1/2 steps', fraction: 0.5 });
    expect(rowProgress(mk({ status: 'Built' }))).toBeNull();
  });
});
