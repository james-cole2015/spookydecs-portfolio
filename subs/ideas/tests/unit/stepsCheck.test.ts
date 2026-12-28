import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/api/ideasApi';
import { checkSteps, isStepsUnchanged, setStepsAttested, stepsCheckErrorText } from '../../src/api/stepsCheckApi';
import { attestationOutOfDate, stepsCheckValue } from '../../src/config/gates';
import type { Idea } from '../../src/config/lifecycle';

const mk = (o: Partial<Idea>): Idea => ({ id: 'x', title: 't', season: 'Halloween', status: 'Planning', ...o }) as Idea;

describe('steps-check client (UC12)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = (status: number, body: unknown) => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: status < 400,
      status,
      statusText: '',
      headers: { get: () => 'application/json' },
      json: async () => body,
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {
      SpookyConfig: { get: async () => ({ API_ENDPOINT: 'https://api.test' }) },
      SpookyAuth: { buildHeaders: () => ({}), redirectToLogin: async () => {} },
    });
    return fetchMock;
  };

  it('checkSteps POSTs to /ideas/{id}/steps-check?schema=2 and returns the five keys (no item)', async () => {
    const f = stub(200, {
      success: true,
      data: {
        steps_check: { verdict: 'plausible', reasons: [] },
        steps_check_current: true,
        steps_gate_ok: true,
        steps_gate_state: 'ok_verdict',
        model_id: 'm',
      },
    });
    const r = await checkSteps('idea 1');
    expect(f.mock.calls[0][0]).toBe('https://api.test/ideas/idea%201/steps-check?schema=2');
    expect(f.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{}' });
    expect(r).toEqual({
      steps_check: { verdict: 'plausible', reasons: [] },
      steps_check_current: true,
      steps_gate_ok: true,
      steps_gate_state: 'ok_verdict',
      model_id: 'm',
    });
  });

  it('force sends {force:true}', async () => {
    const f = stub(200, { data: { steps_check: {}, steps_check_current: true } });
    await checkSteps('a', { force: true });
    expect(f.mock.calls[0][1].body).toBe('{"force":true}');
  });

  it('409 STEPS_UNCHANGED throws an ApiError the panel recognises', async () => {
    stub(409, { error: 'unchanged', details: { code: 'STEPS_UNCHANGED' } });
    const e = await checkSteps('a').catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(isStepsUnchanged(e)).toBe(true);
    expect(isStepsUnchanged(new ApiError('x', 409, { code: 'STAGE_NOT_ALLOWED' }))).toBe(false);
  });

  it('setStepsAttested is a PUT of the boolean with the optimistic guard (no new route)', async () => {
    const f = stub(200, { success: true, data: { item: { id: 'a', updatedAt: 'T2' } } });
    const r = await setStepsAttested({ id: 'a', title: 'T', season: 'Halloween', updatedAt: 'T1' }, true);
    expect(f.mock.calls[0][0]).toBe('https://api.test/ideas?schema=2');
    expect(f.mock.calls[0][1].method).toBe('PUT');
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ steps_attested: true, id: 'a', title: 'T', season: 'Halloween', expected_updated_at: 'T1' });
    expect(r.data.updatedAt).toBe('T2');
    await setStepsAttested({ id: 'a', title: 'T', season: 'Halloween' }, false);
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ steps_attested: false, id: 'a', title: 'T', season: 'Halloween' });
  });
});

describe('stepsCheckErrorText', () => {
  it('429 and code-less 400 are tolerated', () => {
    expect(stepsCheckErrorText(new ApiError('Too many', 429))).toBe('Igor is busy. Try again in a minute.');
    expect(stepsCheckErrorText(new ApiError('AI input too large', 400, { max_chars: 8000 }))).toBe('AI input too large');
  });
  it('coded refusals go through copy', () => {
    expect(stepsCheckErrorText(new ApiError('m', 503, { code: 'MODEL_NOT_CONFIGURED' }))).toMatch(/not set up here yet/);
    expect(stepsCheckErrorText(new ApiError('m', 422, { code: 'GUARDRAIL_INTERVENED' }))).toMatch(/safety filter/);
    expect(stepsCheckErrorText(new ApiError('m', 502, { code: 'STEPS_CHECK_FAILED' }))).toMatch(/did not finish/);
    expect(stepsCheckErrorText(new ApiError('m', 400, { code: 'PLAN_TOO_THIN', count: 2, min: 3 }))).toBe('Add at least 3 steps to run a check (you have 2).');
    expect(stepsCheckErrorText(new ApiError('m', 400, { code: 'PLAN_TOO_LARGE' }))).toMatch(/too long/);
    expect(stepsCheckErrorText(new ApiError('m', 400, { code: 'INVALID_STEPS_ATTESTED' }))).toMatch(/not valid/);
    expect(stepsCheckErrorText(new ApiError('m', 400, { code: 'STEPS_ATTEST_NOT_ALLOWED' }))).toMatch(/Idea or Planning/);
  });
});

describe('steps-check row states come from the server fields (no client derivation)', () => {
  const t = (o: Partial<Idea>) => stepsCheckValue(mk(o));
  it('ok_verdict', () => {
    const r = t({ steps_gate_state: 'ok_verdict', steps_gate_ok: true, steps_check: { verdict: 'plausible', reasons: [], evaluated_at: '2026-12-28T10:00:00Z' } });
    expect(r).toEqual({ met: true, value: 'Plausible, checked Dec 28, 2026' });
  });
  it('ok_override uses steps_override.attested_at and the user wording', () => {
    const r = t({ steps_gate_state: 'ok_override', steps_gate_ok: true, steps_override: { attested_at: '2026-12-27T09:00:00Z', input_hash: 'h' } });
    expect(r).toEqual({ met: true, value: 'Confirmed by you on Dec 27, 2026' });
  });
  it('not_plausible counts verdict reasons', () => {
    const reasons = [{ code: 'GAP' }, { code: 'ORDERING' }];
    expect(t({ steps_gate_state: 'not_plausible', steps_check: { verdict: 'implausible', reasons } })).toMatchObject({ met: false, value: '2 problems found' });
  });
  it('stale and missing; absent fields read as not checked yet', () => {
    expect(t({ steps_gate_state: 'stale' }).value).toMatch(/Out of date/);
    expect(t({ steps_gate_state: 'missing' }).value).toBe('Not checked yet');
    expect(t({})).toEqual({ met: false, value: 'Not checked yet' });
  });
  it('an attestation that no longer matches is shown as out of date, never inferred from "stale"', () => {
    // override-only idea whose steps changed reads `missing` (DR10 rule 3), not `stale`
    const idea = mk({ steps_gate_state: 'missing', steps_attested: true, steps_override_current: false });
    expect(attestationOutOfDate(idea)).toBe(true);
    expect(stepsCheckValue(idea).value).toBe('Your confirmation is out of date');
    expect(attestationOutOfDate(mk({ steps_attested: true, steps_override_current: true }))).toBe(false);
    expect(attestationOutOfDate(mk({ steps_gate_state: 'stale' }))).toBe(false);
  });
});
