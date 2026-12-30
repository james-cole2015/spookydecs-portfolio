import { describe, expect, it } from 'vitest';
import {
  GATES,
  allRequirements,
  checklistCounter,
  checklistFor,
  estLocationLines,
  gapSummaryLines,
  groupStepGaps,
  requirementColumn,
} from '../../src/config/gates';
import {
  GAP_LABELS,
  KNOWN_SERVER_CODES,
  REASON_COPY,
  readinessFraction,
  type Idea,
  type PlanGap,
} from '../../src/config/lifecycle';

const mk = (o: Partial<Idea>): Idea => ({ id: 'i1', title: 't', season: 'Halloween', status: 'Planning', ...o }) as Idea;
const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ step_id: `s${i + 1}`, title: `Step ${i + 1}` }));
const gaps = (code: string, ids: string[]): PlanGap[] => ids.map((step_id) => ({ code, step_id }));

// Codes that are real server codes but not a user-fixable requirement row.
const NON_REQUIREMENT_CODES = ['SEND_BACK_NOT_CONFIRMED', 'STALE_WRITE', 'TRANSITION_NOT_ALLOWED', 'NOT_PLAN_READY'];

describe('drift guard (UC11)', () => {
  const rowCodes = new Set(allRequirements().flatMap((r) => r.codes));

  it('every known server code has a gate row or is explicitly not a requirement', () => {
    const orphans = KNOWN_SERVER_CODES.filter((c) => !rowCodes.has(c) && !NON_REQUIREMENT_CODES.includes(c));
    expect(orphans).toEqual([]);
  });
  it('every gate row names only known codes', () => {
    const unknown = [...rowCodes].filter((c) => !KNOWN_SERVER_CODES.includes(c));
    expect(unknown).toEqual([]);
  });
  it('every known code has copy (GAP_LABELS or REASON_COPY)', () => {
    const missing = KNOWN_SERVER_CODES.filter((c) => !(c in GAP_LABELS) && !(c in REASON_COPY));
    expect(missing).toEqual([]);
  });
  it('the retired step codes are gone', () => {
    expect(KNOWN_SERVER_CODES).not.toContain('STEP_REQUIRED');
    expect(KNOWN_SERVER_CODES).not.toContain('NO_STEPS');
    expect(REASON_COPY.STEP_REQUIRED).toBeUndefined();
  });
  it('requirement ids are unique per gate and the non-gated transitions have no rows', () => {
    for (const g of Object.values(GATES)) {
      const ids = g.requirements.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(GATES['Building->Built'].requirements).toEqual([]);
    expect(GATES['Planning->Building'].override).toBe('steps');
  });
});

describe('groupStepGaps / estLocationLines', () => {
  it('collects distinct step ids per gap code', () => {
    const idea = mk({
      plan_gaps: [...gaps('STEP_NEEDS_EST', ['s1', 's2', 's2']), ...gaps('STEP_NEEDS_LOCATION', ['s1']), ...gaps('DEP_UNRESOLVED', ['s3']), { code: 'MATERIALS_UNSET' }],
    });
    expect(groupStepGaps(idea)).toEqual({ needsEst: ['s1', 's2'], needsLocation: ['s1'], depUnresolved: ['s3'] });
  });
  it('equal id sets merge into one line (the 13-step case)', () => {
    const ids = Array.from({ length: 13 }, (_, i) => `s${i}`);
    const g = groupStepGaps(mk({ plan_gaps: [...gaps('STEP_NEEDS_EST', ids), ...gaps('STEP_NEEDS_LOCATION', ids)] }));
    expect(estLocationLines(g, '/i1/edit#steps')).toEqual([{ text: '13 steps need an estimate and a location', href: '/i1/edit#steps' }]);
  });
  it('different sets split, with singular and plural', () => {
    const g = groupStepGaps(mk({ plan_gaps: [...gaps('STEP_NEEDS_EST', ['a']), ...gaps('STEP_NEEDS_LOCATION', ['a', 'b', 'c'])] }));
    expect(estLocationLines(g).map((l) => l.text)).toEqual(['1 step needs an estimate', '3 steps need a location']);
  });
  it('no gaps -> no lines', () => expect(estLocationLines(groupStepGaps(mk({})))).toEqual([]));
  it('gapSummaryLines renders a NOT_PLAN_READY refusal (Start build)', () => {
    const lines = gapSummaryLines([
      { code: 'STEPS_MIN', count: 2, min: 3 },
      ...gaps('STEP_NEEDS_EST', ['a', 'b']),
      ...gaps('STEP_NEEDS_LOCATION', ['a', 'b']),
      ...gaps('DEP_UNRESOLVED', ['a']),
      { code: 'MATERIALS_UNSET' },
    ]);
    expect(lines).toEqual([
      'Add at least 3 steps (you have 2).',
      '2 steps need an estimate and a location',
      '1 step depends on a step that does not exist',
      GAP_LABELS.MATERIALS_UNSET,
    ]);
  });
});

describe('checklistFor', () => {
  it('Idea stage: two rows, no step row, to-dos from description_unmet', () => {
    const items = checklistFor(mk({ status: 'Idea', target_year: 2027, description_robust: false, description_unmet: ['size', 'look'] }));
    expect(items.map((i) => i.id)).toEqual(['target_year', 'description']);
    expect(items[0].met).toBe(true);
    expect(items[1]).toMatchObject({ met: false, todo: 'Still needed: how big, how it looks' });
    expect(checklistCounter(mk({ status: 'Idea', target_year: 2027 }))).toEqual({ met: 1, total: 2 });
  });

  it('Planning: the eight rows in order; window and slot are not counted', () => {
    const items = checklistFor(mk({ plan_gaps: [] }), { now: new Date('2026-12-28T00:00:00Z') });
    expect(items.map((i) => i.id)).toEqual(['target_year', 'steps_min', 'est_location', 'dependencies', 'materials', 'steps_check', 'window', 'slot']);
    expect(items.filter((i) => i.counts === 0).map((i) => i.id)).toEqual(['window', 'slot']);
    expect(items.find((i) => i.id === 'window')).toMatchObject({ met: false, value: 'Builds open on Mar 1, 2027' });
  });

  it('counted rows add up to the readinessFraction meter (est+location count as two)', () => {
    const idea = mk({
      build_instructions: steps(5),
      target_year: 2027,
      plan_gaps: [...gaps('STEP_NEEDS_EST', ['s1']), ...gaps('STEP_NEEDS_LOCATION', ['s1', 's2']), { code: 'MATERIALS_UNSET' }],
      steps_gate_ok: false,
    });
    const items = checklistFor(idea);
    const fromRows = items.filter((i) => i.met === true).reduce((n, i) => n + i.counts, 0);
    expect(fromRows).toBe(readinessFraction(idea.plan_gaps, 5, { stepsGateOk: false }).met);
    expect(checklistCounter(idea).total).toBe(7);
  });

  it('the sxe3 case: 13 steps, nothing filled in, never checked', () => {
    const ids = Array.from({ length: 13 }, (_, i) => `s${i}`);
    const idea = mk({
      target_year: 2027,
      build_instructions: ids.map((step_id) => ({ step_id })),
      plan_gaps: [...gaps('STEP_NEEDS_EST', ids), ...gaps('STEP_NEEDS_LOCATION', ids)],
      steps_gate_state: 'missing',
      steps_gate_ok: false,
    });
    const items = checklistFor(idea);
    expect(items.find((i) => i.id === 'est_location')?.lines).toEqual([{ text: '13 steps need an estimate and a location', href: '/i1/edit#steps' }]);
    expect(items.find((i) => i.id === 'steps_min')).toMatchObject({ met: true, value: '13 steps' });
    expect(items.find((i) => i.id === 'steps_check')).toMatchObject({ met: false, value: 'Not checked yet' });
    expect(checklistCounter(idea).met).toBe(4); // target, >=3 steps, deps, materials (est and location unmet, no check)
  });

  it('under 3 steps the steps-check row asks for steps first', () => {
    const items = checklistFor(mk({ build_instructions: steps(2), plan_gaps: [{ code: 'STEPS_MIN', count: 2, min: 3 }] }));
    expect(items.find((i) => i.id === 'steps_min')).toMatchObject({ met: false, value: 'You have 2' });
    expect(items.find((i) => i.id === 'steps_check')?.value).toBe('Add 3 steps before you can check them');
  });

  it('slot row: unknown without a bench count, a real count with one', () => {
    expect(checklistFor(mk({}), {}).find((i) => i.id === 'slot')).toMatchObject({ met: 'unknown', value: 'Checked when you start the build' });
    expect(checklistFor(mk({}), { buildingCount: 2, maxSlots: 3 }).find((i) => i.id === 'slot')).toMatchObject({ met: true, value: '2 of 3 bench slots used' });
    expect(checklistFor(mk({}), { buildingCount: 3, maxSlots: 3 }).find((i) => i.id === 'slot')?.met).toBe(false);
  });

  it('Building, Built and Passed have no checklist', () => {
    for (const status of ['Building', 'Built', 'Passed'] as const) expect(checklistFor(mk({ status }))).toEqual([]);
  });

  it('all met reads as seven', () => {
    const idea = mk({ build_instructions: steps(3), target_year: 2027, plan_gaps: [], plan_ready: true, steps_gate_ok: true, steps_gate_state: 'ok_override', steps_override: { attested_at: '2026-12-28T00:00:00Z', input_hash: 'h' } });
    expect(checklistCounter(idea)).toEqual({ met: 7, total: 7 });
    expect(checklistFor(idea).find((i) => i.id === 'steps_check')?.value).toBe('Confirmed by you on Dec 28, 2026');
  });
});

describe('workflow table', () => {
  it('rows are generated from the gates; earlier-gate rows read "Already met" later', () => {
    const rows = Object.fromEntries(allRequirements().map((r) => [r.id, r]));
    expect(requirementColumn(rows.description, 'Idea->Planning')).toBe('Required');
    expect(requirementColumn(rows.description, 'Planning->Building')).toBe('Already met');
    expect(requirementColumn(rows.steps_min, 'Idea->Planning')).toBe('Not needed');
    expect(requirementColumn(rows.steps_min, 'Planning->Building')).toBe('Required');
    expect(requirementColumn(rows.target_year, 'Planning->Building')).toBe('Required');
  });
});

describe('legacy where flag (#945)', () => {
  it('is ignored when an old server still lists it as unmet', () => {
    const items = checklistFor(mk({ status: 'Idea', target_year: 2027, description_robust: false, description_unmet: ['where', 'look'] as never }));
    expect(items[1].todo).toBe('Still needed: how it looks');
  });
});
