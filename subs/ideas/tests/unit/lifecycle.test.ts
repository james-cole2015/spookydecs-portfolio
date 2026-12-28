import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LEGACY_TO_STAGE,
  STAGES,
  STAGE_COLOR,
  carryOverYear,
  pendingCount,
  pendingProposals,
  readUpdatedAt,
  planDraftState,
  reasonText,
  ideaStageFraction,
  readinessFraction,
  readyToBuild,
  GAP_LABELS,
  READY_HEADING,
  seasonState,
  targetYearOptions,
  toStage,
  workLoggedMin,
  type Idea,
  type Proposal,
} from '../../src/config/lifecycle';
import { ApiError, buildPutBody, getEndpoint, normalizeReasons, putIdea, updateIdeaFull } from '../../src/api/ideasApi';

const d = (iso: string) => new Date(iso);

describe('stages', () => {
  it('has a color for every stage; Passed is secondary', () => {
    for (const s of STAGES) expect(STAGE_COLOR[s]).toBeTruthy();
    expect(STAGE_COLOR.Passed).toBe('secondary');
  });
  it('maps legacy names', () => {
    expect(LEGACY_TO_STAGE).toEqual({ Considering: 'Idea', Workbench: 'Building', Abandoned: 'Passed' });
    expect(toStage('Workbench')).toBe('Building');
    expect(toStage('Planning')).toBe('Planning');
    expect(toStage('nope')).toBeUndefined();
  });
});

describe('seasonState (UTC)', () => {
  it('Feb 28 closed, Mar 1 open', () => {
    expect(seasonState(d('2027-02-28T23:59:59Z')).open).toBe(false);
    expect(seasonState(d('2027-03-01T00:00:00Z')).open).toBe(true);
  });
  it('Sep 30 open, Oct 1 closed', () => {
    expect(seasonState(d('2027-09-30T23:59:59Z')).open).toBe(true);
    expect(seasonState(d('2027-10-01T00:00:00Z')).open).toBe(false);
  });
  it('reports next opening', () => {
    expect(seasonState(d('2026-12-26T12:00:00Z'))).toEqual({ open: false, opensOn: '2027-03-01', closesOn: '2027-09-30' });
    expect(seasonState(d('2027-01-10T00:00:00Z')).opensOn).toBe('2027-03-01');
    expect(seasonState(d('2027-05-01T00:00:00Z')).closesOn).toBe('2027-09-30');
  });
});

describe('readinessFraction (7 content criteria)', () => {
  it('counts criteria absent from gaps; the steps check is the seventh', () => {
    expect(readinessFraction([], 3)).toEqual({ met: 6, total: 7, fraction: 6 / 7 });
    expect(readinessFraction([], 3, { stepsGateOk: true })).toEqual({ met: 7, total: 7, fraction: 1 });
    expect(readinessFraction([{ code: 'MATERIALS_UNSET' }, { code: 'TARGET_YEAR_MISSING' }], 3).met).toBe(4);
  });
  it('duplicate gap codes count once', () => {
    expect(readinessFraction([{ code: 'STEP_NEEDS_EST' }, { code: 'STEP_NEEDS_EST' }], 3).met).toBe(5);
  });
  it('fewer than 3 steps: the steps criterion is unmet', () => {
    expect(readinessFraction([{ code: 'STEPS_MIN', count: 2, min: 3 }], 2).met).toBe(5);
  });
  it('no steps: the three per-step criteria are unmet too', () => {
    expect(readinessFraction([{ code: 'STEPS_MIN', count: 0, min: 3 }], 0).met).toBe(2);
  });
  it('tolerates missing gaps; stepsGateOk must be exactly true', () => {
    expect(readinessFraction(undefined, 3).met).toBe(6);
    expect(readinessFraction(undefined, 3, { stepsGateOk: undefined }).met).toBe(6);
  });
});

describe('ideaStageFraction and readyToBuild', () => {
  it('Idea meter is target year + robust description', () => {
    expect(ideaStageFraction({})).toEqual({ met: 0, total: 2, fraction: 0 });
    expect(ideaStageFraction({ target_year: 2027 })).toMatchObject({ met: 1 });
    expect(ideaStageFraction({ target_year: 2027, description_robust: true })).toMatchObject({ met: 2, fraction: 1 });
  });
  it('readyToBuild needs plan_ready AND steps_gate_ok', () => {
    expect(readyToBuild({ plan_ready: true, steps_gate_ok: true })).toBe(true);
    expect(readyToBuild({ plan_ready: true, steps_gate_ok: false })).toBe(false);
    expect(readyToBuild({ plan_ready: true })).toBe(false);
    expect(readyToBuild({ plan_ready: false, steps_gate_ok: true })).toBe(false);
  });
});

describe('proposals and sessions', () => {
  const p = (status: Proposal['status'], similar = false): Proposal =>
    ({ proposal_id: status, kind: 'step', source: 'igor', payload: {}, status, created_at: 'x', similar_to: similar ? { kind: 'step', ref: 'a', score: 1 } : null }) as Proposal;
  it('pendingProposals keeps only pending', () => {
    expect(pendingProposals({ proposals: [p('pending'), p('accepted'), p('outdated'), p('pending', true)] })).toHaveLength(2);
    expect(pendingProposals({})).toEqual([]);
  });
  it('proposal_counts absent = zero', () => {
    expect(pendingCount({})).toBe(0);
    expect(pendingCount({ proposal_counts: { pending: 3, outdated: 0, flagged: 1 } })).toBe(3);
  });
  it('workLoggedMin sums durations', () => {
    expect(workLoggedMin({ build_sessions: [{ duration_min: 30 }, { duration_min: 45 }, {}] as any })).toBe(75);
    expect(workLoggedMin({})).toBe(0);
  });
});

describe('carryOverYear', () => {
  it('target 2026 in Dec 2026 -> 2027', () => expect(carryOverYear({ target_year: 2026 }, d('2026-12-26Z'))).toBe(2027));
  it('target 2028 in 2026 -> 2029', () => expect(carryOverYear({ target_year: 2028 }, d('2026-12-26Z'))).toBe(2029));
  it('missing target -> current + 1', () => expect(carryOverYear({}, d('2026-12-26Z'))).toBe(2027));
  it('past target -> current + 1', () => expect(carryOverYear({ target_year: 2024 }, d('2026-06-01Z'))).toBe(2027));
});

describe('targetYearOptions', () => {
  it('Dec 2026 -> 2026..2028', () => expect(targetYearOptions(d('2026-12-26Z'))).toEqual([2026, 2027, 2028]));
  it('default 2030 in 2027 is added', () => expect(targetYearOptions(d('2027-03-01Z'), [2030])).toEqual([2027, 2028, 2029, 2030]));
  it('record year 2025 in 2026 kept first', () => expect(targetYearOptions(d('2026-03-01Z'), [2025])).toEqual([2025, 2026, 2027, 2028]));
  it('collapses duplicates and ignores nullish', () => expect(targetYearOptions(d('2026-03-01Z'), [2026, 2027, undefined, null])).toEqual([2026, 2027, 2028]));
});

describe('planDraftState', () => {
  const now = d('2026-12-26T12:00:00Z');
  it('idle when absent', () => expect(planDraftState({}, now)).toBe('idle'));
  it('running within 15 minutes', () =>
    expect(planDraftState({ plan_draft: { status: 'in_progress', started_at: '2026-12-26T11:50:00Z' } }, now)).toBe('running'));
  it('stale after 15 minutes', () =>
    expect(planDraftState({ plan_draft: { status: 'in_progress', started_at: '2026-12-26T11:44:00Z' } }, now)).toBe('stale'));
  it('complete / failed', () => {
    expect(planDraftState({ plan_draft: { status: 'complete', started_at: 'x' } }, now)).toBe('complete');
    expect(planDraftState({ plan_draft: { status: 'failed', started_at: 'x' } }, now)).toBe('failed');
  });
});

describe('reasonText', () => {
  it('interpolates params and falls back to message', () => {
    expect(reasonText({ code: 'SEASON_CLOSED', opens_on: '2027-03-01' })).toBe('Builds open on 2027-03-01.');
    expect(reasonText({ code: 'WHATEVER', message: 'server says' })).toBe('server says');
  });
});

describe('ApiError reasons normalization (X-03)', () => {
  it('ideas-model shape', () => {
    const e = new ApiError('Cannot start build', 400, {
      code: 'GATE_FAILED',
      transition: 'Planning->Building',
      reasons: [{ code: 'SEASON_CLOSED', message: 'closed', opens_on: '2027-03-01' }, { code: 'NO_SLOT' }],
    });
    expect(e.status).toBe(400);
    expect(e.code).toBe('GATE_FAILED');
    expect(e.reasons.map((r) => r.code)).toEqual(['SEASON_CLOSED', 'NO_SLOT']);
  });
  it('drafting flat shape', () => {
    const e = new ApiError('Description not robust', 400, { code: 'DESCRIPTION_NOT_ROBUST', unmet: ['what', 'size'] });
    expect(e.reasons).toEqual([
      { code: 'DESCRIPTION_NOT_ROBUST', unmet: ['what', 'size'], message: 'Description not robust' },
    ]);
  });
  it('one-element reasons[] wins', () => {
    const e = new ApiError('m', 400, {
      code: 'DESCRIPTION_NOT_ROBUST',
      unmet: ['look'],
      reasons: [{ code: 'DESCRIPTION_NOT_ROBUST', message: 'm', unmet: ['look'] }],
    });
    expect(e.reasons).toHaveLength(1);
  });
  it('no details = no reasons', () => expect(normalizeReasons('x', undefined)).toEqual([]));
});

describe('putIdea body (N-10)', () => {
  const cur = { id: 'a', title: 'T', season: 'Halloween' };
  it('echoes id, title, season', () => {
    expect(buildPutBody(cur, { status: 'Passed' })).toEqual({ status: 'Passed', id: 'a', title: 'T', season: 'Halloween' });
  });
  it('patch cannot override identity keys', () => {
    const b = buildPutBody(cur, { id: 'z', title: 'X', season: 'Christmas', status: 'Idea' });
    expect(b).toMatchObject({ id: 'a', title: 'T', season: 'Halloween', status: 'Idea' });
  });
  it('expected_updated_at only when asked', () => {
    expect('expected_updated_at' in buildPutBody(cur, {})).toBe(false);
    expect(buildPutBody(cur, {}, { expectedUpdatedAt: '2026-01-01T00:00:00Z' }).expected_updated_at).toBe('2026-01-01T00:00:00Z');
  });
});

describe('API layer with a stubbed window/fetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const stub = (response: { ok: boolean; status: number; json: unknown }) => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: response.ok,
      status: response.status,
      statusText: '',
      headers: { get: () => 'application/json' },
      json: async () => response.json,
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {
      SpookyConfig: { get: async () => ({ API_ENDPOINT: 'https://api.test' }) },
      SpookyAuth: { buildHeaders: () => ({}), redirectToLogin: async () => {} },
    });
    return fetchMock;
  };

  it('getEndpoint appends ?schema=2 once, after any sub-path', async () => {
    stub({ ok: true, status: 200, json: {} });
    expect(await getEndpoint()).toBe('https://api.test/ideas?schema=2');
    expect(await getEndpoint('/abc/tidy')).toBe('https://api.test/ideas/abc/tidy?schema=2');
  });

  it('updateIdeaFull reads top-level warnings', async () => {
    const f = stub({
      ok: true,
      status: 200,
      json: { success: true, data: { item: { id: 'a' } }, warnings: [{ code: 'TARGET_YEAR_MISMATCH', target_year: 2027, planning_year: 2026 }] },
    });
    const r = await putIdea({ id: 'a', title: 'T', season: 'Halloween' }, { status: 'Building' });
    expect(r.data).toEqual({ id: 'a' });
    expect(r.warnings[0].code).toBe('TARGET_YEAR_MISMATCH');
    expect(f.mock.calls[0][0]).toBe('https://api.test/ideas?schema=2');
    expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({ id: 'a', title: 'T', season: 'Halloween', status: 'Building' });
  });

  it('missing warnings = empty array', async () => {
    stub({ ok: true, status: 200, json: { success: true, data: { item: { id: 'a' } } } });
    expect((await updateIdeaFull({ id: 'a' })).warnings).toEqual([]);
  });

  it('omits target_year:null from the PUT body', async () => {
    const f = stub({ ok: true, status: 200, json: { success: true, data: { item: { id: 'a' } } } });
    await putIdea({ id: 'a', title: 'T', season: 'Halloween' }, { target_year: null });
    expect('target_year' in JSON.parse(f.mock.calls[0][1].body)).toBe(false);
  });

  it('409 STALE_WRITE exposes the current token (snake or camel)', async () => {
    stub({ ok: false, status: 409, json: { success: false, error: 'stale', details: { code: 'STALE_WRITE', updated_at: 'T1' } } });
    await expect(updateIdeaFull({ id: 'a' })).rejects.toMatchObject({ status: 409, code: 'STALE_WRITE', currentUpdatedAt: 'T1' });
    stub({ ok: false, status: 409, json: { success: false, error: 'stale', details: { code: 'STALE_WRITE', updatedAt: 'T2' } } });
    await expect(updateIdeaFull({ id: 'a' })).rejects.toMatchObject({ currentUpdatedAt: 'T2' });
  });

  it('a gate refusal surfaces details.reasons through ApiError', async () => {
    stub({
      ok: false,
      status: 400,
      json: { success: false, error: 'Cannot start build: x', details: { code: 'GATE_FAILED', reasons: [{ code: 'NO_SLOT', count: 3, max: 3 }] } },
    });
    await expect(updateIdeaFull({ id: 'a' })).rejects.toMatchObject({ status: 400, reasons: [{ code: 'NO_SLOT' }] });
  });
});

describe('Idea type', () => {
  it('compiles with v2 fields', () => {
    const i: Idea = { id: 'a', title: 't', season: 'Shared', status: 'Idea' };
    expect(i.proposal_counts).toBeUndefined();
  });
});

describe('readUpdatedAt', () => {
  it('prefers camelCase, falls back to snake_case', () => {
    expect(readUpdatedAt({ updatedAt: 'a', updated_at: 'b' })).toBe('a');
    expect(readUpdatedAt({ updated_at: 'b' })).toBe('b');
    expect(readUpdatedAt({})).toBeUndefined();
  });
});

describe('drafting reason copy', () => {
  it('has plain copy for drafting codes', () => {
    for (const c of ['STAGE_NOT_ALLOWED', 'ALREADY_PROCESSED', 'PROPOSAL_LIMIT', 'MODEL_NOT_CONFIGURED', 'DRAFT_IN_PROGRESS', 'DESCRIPTION_NOT_ROBUST', 'SCRATCHPAD_EMPTY', 'SCRATCHPAD_TOO_LONG', 'TIDY_FAILED', 'NOTHING_ACCEPTED', 'NOTHING_REJECTED', 'GUARDRAIL_INTERVENED', 'DRAFT_WORKER_INVOKE_FAILED', 'MODEL_CALL_FAILED']) {
      expect(reasonText({ code: c, message: 'fallback' })).not.toBe('fallback');
    }
  });
});

describe('amend 3 copy', () => {
  it('has the steps-check and gate copy, and STEP_REQUIRED is gone', () => {
    for (const c of ['STEPS_MIN', 'STEPS_CHECK_MISSING', 'STEPS_CHECK_STALE', 'STEPS_NOT_PLAUSIBLE', 'PLAN_TOO_THIN', 'STEPS_UNCHANGED', 'STEPS_CHECK_FAILED', 'STEP_NEEDS_EST', 'STEP_NEEDS_LOCATION', 'DEP_UNRESOLVED', 'MATERIALS_UNSET', 'TARGET_YEAR_MISSING']) {
      expect(reasonText({ code: c, message: 'fallback' })).not.toBe('fallback');
    }
    expect(reasonText({ code: 'STEP_REQUIRED', message: 'server' })).toBe('server');
    expect(reasonText({ code: 'STEPS_MIN', count: 2, min: 3 })).toBe('Add at least 3 steps (you have 2).');
    expect(GAP_LABELS.STEPS_MIN).toBe('Add at least 3 steps');
  });
  it('has the seven per-row accept failure codes (moved from the Drafts panel)', () => {
    for (const c of ['NOT_FOUND', 'NOT_PENDING', 'OUTDATED', 'UNRESOLVED_DEPENDENCY', 'ATTR_CONFLICT', 'TARGET_STEP_NOT_FOUND', 'INVALID']) {
      expect(reasonText({ code: c, message: 'fallback' })).not.toBe('fallback');
    }
  });
  it('heading text lives in one constant', () => {
    expect(READY_HEADING).toBe('Ready for the workbench');
  });
});
