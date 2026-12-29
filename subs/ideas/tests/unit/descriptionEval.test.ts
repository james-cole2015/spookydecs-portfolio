import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/api/ideasApi';
import {
  confirmDescriptionCheck,
  descriptionCheckErrorText,
  evaluateDescription,
  readDescriptionVerdict,
  unchangedInfo,
} from '../../src/api/descriptionCheckApi';
import { checklistFor, descriptionTodo } from '../../src/config/gates';
import { MIN_DESCRIPTION_CHARS, type Idea } from '../../src/config/lifecycle';
import {
  canEvaluate,
  charsToGo,
  isStalePending,
  isStaleSaved,
  normalizeDescription,
  promptState,
} from '../../src/lib/descriptionEval';

const mk = (o: Partial<Idea>): Idea => ({ id: 'x', title: 't', season: 'Halloween', status: 'Planning', ...o }) as Idea;
const ALL = { what: true, size: true, look: true };
const NONE = { what: false, size: false, look: false };

describe('Evaluate gate (UC14)', () => {
  it('MIN_DESCRIPTION_CHARS mirrors the server floor', () => expect(MIN_DESCRIPTION_CHARS).toBe(120));
  it('uses the TRIMMED length: 119 no, 120 yes, trailing whitespace does not count, whitespace-only no', () => {
    expect(canEvaluate('a'.repeat(119))).toBe(false);
    expect(canEvaluate('a'.repeat(120))).toBe(true);
    expect(canEvaluate('a'.repeat(119) + '   \n')).toBe(false);
    expect(canEvaluate('  ' + 'a'.repeat(120) + '  ')).toBe(true);
    expect(canEvaluate(' '.repeat(300))).toBe(false);
    expect(canEvaluate(undefined)).toBe(false);
  });
  it('charsToGo counts down and floors at 0', () => {
    expect(charsToGo('a'.repeat(64))).toBe(56);
    expect(charsToGo('a'.repeat(200))).toBe(0);
    expect(charsToGo('')).toBe(120);
  });
});

describe('server normalization mirror', () => {
  it('lowercases and collapses whitespace', () => {
    expect(normalizeDescription('  A  Big\n Ghost ')).toBe('a big ghost');
    expect(normalizeDescription(undefined)).toBe('');
  });
});

describe('stale detection', () => {
  const saved = { status: 'Planning', description: 'A big ghost', description_check: ALL, description_check_state: 'evaluated' } as const;
  it('server stale only in Idea/Planning', () => {
    expect(isStaleSaved({ status: 'Planning', description_check_state: 'stale' })).toBe(true);
    expect(isStaleSaved({ status: 'Idea', description_check_state: 'stale' })).toBe(true);
    expect(isStaleSaved({ status: 'Building', description_check_state: 'stale' })).toBe(false);
    expect(isStaleSaved({ status: 'Planning', description_check_state: 'evaluated' })).toBe(false);
  });
  it('pending: a real text change with unchanged ticks', () => {
    expect(isStalePending(saved, 'A big ghost with a lantern', ALL)).toBe(true);
  });
  it('pending: a case-only or whitespace-only edit is not stale (server normalization)', () => {
    expect(isStalePending(saved, 'a BIG   ghost', ALL)).toBe(false);
  });
  it('pending: a changed tick in the same Save rebinds, so it will not be stale', () => {
    expect(isStalePending(saved, 'A big ghost with a lantern', { ...ALL, size: false })).toBe(false);
  });
  it('pending: nothing to stale when there is no check, when already stale, or outside Idea/Planning', () => {
    expect(isStalePending({ ...saved, description_check_state: 'none' }, 'changed', ALL)).toBe(false);
    expect(isStalePending({ ...saved, description_check_state: 'stale' }, 'changed', ALL)).toBe(false);
    expect(isStalePending({ ...saved, status: 'Building' }, 'changed', ALL)).toBe(false);
  });
  it('pending: a manual (and legacy grandfathered) check goes stale too', () => {
    expect(isStalePending({ ...saved, description_check_state: 'manual' }, 'changed', ALL)).toBe(true);
  });
});

describe('promptState: ticks against the verdict (the override)', () => {
  it('covers all five states', () => {
    expect(promptState(true, true)).toBe('met');
    expect(promptState(false, false)).toBe('unmet');
    expect(promptState(true, false)).toBe('confirmed_by_you');
    expect(promptState(false, true)).toBe('unticked_by_you');
    expect(promptState(true, undefined)).toBe('unchecked');
    expect(promptState(false, undefined)).toBe('unchecked');
  });
});

describe('readDescriptionVerdict adapter', () => {
  const full = {
    prompts: {
      what: { met: true, reason: 'a reaper' },
      size: { met: false, reason: 'no size' },
      where: { met: true, reason: 'porch' },
      look: { met: true, reason: 'weathered' },
    },
    evaluated_at: '2026-12-28T10:00:00Z',
    model_id: 'us.anthropic.claude-haiku-4-5',
  };
  it('reads a full verdict', () => {
    const v = readDescriptionVerdict({ description_eval: full as never, description_eval_current: true });
    expect(v?.prompts).not.toHaveProperty('where'); // a stored where verdict from old data is ignored
    expect(v?.prompts.size).toEqual({ met: false, reason: 'no size' });
    expect(v?.current).toBe(true);
    expect(v?.evaluatedAt).toBe('2026-12-28T10:00:00Z');
  });
  it('returns null when missing or unreadable', () => {
    expect(readDescriptionVerdict({})).toBeNull();
    expect(readDescriptionVerdict({ description_eval: {} as never })).toBeNull();
    expect(readDescriptionVerdict({ description_eval: { prompts: 'x' } as never })).toBeNull();
    expect(readDescriptionVerdict({ description_eval: { prompts: { what: { met: 'yes' } } } as never })).toBeNull();
  });
  it('tolerates a partial verdict and a missing reason; current defaults to false', () => {
    const v = readDescriptionVerdict({ description_eval: { prompts: { what: { met: true }, look: { met: false, reason: 'x' } } } as never });
    expect(Object.keys(v!.prompts)).toEqual(['what', 'look']);
    expect(v!.prompts.what!.reason).toBe('');
    expect(v!.current).toBe(false);
  });
});

describe('error copy', () => {
  const err = (status: number, details?: Record<string, unknown>, msg = 'm') => new ApiError(msg, status, details as never);
  it('maps every refusal to plain language, never a status code', () => {
    expect(descriptionCheckErrorText(err(429))).toBe('Igor is busy. Try again in a minute.');
    expect(descriptionCheckErrorText(err(503, { code: 'MODEL_NOT_CONFIGURED' }))).toContain('not set up here yet');
    expect(descriptionCheckErrorText(err(422, { code: 'GUARDRAIL_INTERVENED' }))).toContain('safety filter');
    expect(descriptionCheckErrorText(err(502, { code: 'DESCRIPTION_CHECK_FAILED' }))).toContain('Nothing was changed');
    expect(descriptionCheckErrorText(err(400, { code: 'DESCRIPTION_TOO_SHORT', length: 118, min: 120 }))).toContain('at least 120 characters (you have 118)');
    expect(descriptionCheckErrorText(err(400, { code: 'DESCRIPTION_TOO_LARGE', max: 4000 }))).toContain('4000');
    expect(descriptionCheckErrorText(err(409, { code: 'STAGE_NOT_ALLOWED' }))).toContain('Idea or Planning');
    expect(descriptionCheckErrorText(err(400, { code: 'DESCRIPTION_CONFIRM_NOT_ALLOWED' }))).toContain('can only be confirmed');
  });
  it('an unknown code falls back to the server message; a route that is not live reads plainly', () => {
    expect(descriptionCheckErrorText(err(400, { code: 'SOMETHING_NEW' }, 'Server said no'))).toBe('Server said no');
    expect(descriptionCheckErrorText(err(403, undefined, 'Missing Authentication Token'))).toContain('not available here yet');
    expect(descriptionCheckErrorText(err(404, undefined, 'Idea not found'))).toBe('This idea no longer exists.');
    expect(descriptionCheckErrorText(new Error('boom'))).toBe('boom');
  });
  it('detects the 409 DESCRIPTION_UNCHANGED (flat or reasons shape) and carries evaluated_at', () => {
    expect(unchangedInfo(err(409, { code: 'DESCRIPTION_UNCHANGED', evaluated_at: '2026-12-28T10:00:00Z' }))).toEqual({ evaluatedAt: '2026-12-28T10:00:00Z' });
    expect(unchangedInfo(err(409, { code: 'GATE_FAILED', reasons: [{ code: 'DESCRIPTION_UNCHANGED' }] }))).toEqual({ evaluatedAt: undefined });
    expect(unchangedInfo(err(409, { code: 'STAGE_NOT_ALLOWED' }))).toBeNull();
    expect(unchangedInfo(new Error('x'))).toBeNull();
  });
});

describe('description-check client (UC13)', () => {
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

  it('POSTs {} to /ideas/{id}/description-check?schema=2 and reads the data (no item)', async () => {
    const f = stub(200, { success: true, data: { description_check_state: 'evaluated', description_robust: true, model_id: 'm' } });
    const r = await evaluateDescription('idea 1');
    expect(f.mock.calls[0][0]).toBe('https://api.test/ideas/idea%201/description-check?schema=2');
    expect(f.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{}' });
    expect(r).toMatchObject({ description_check_state: 'evaluated', description_robust: true, model_id: 'm' });
  });
  it('force sends {force:true}', async () => {
    const f = stub(200, { success: true, data: {} });
    await evaluateDescription('a', { force: true });
    expect(f.mock.calls[0][1].body).toBe('{"force":true}');
  });
  it('throws ApiError with the envelope on a refusal', async () => {
    stub(400, { error: 'short', details: { code: 'DESCRIPTION_TOO_SHORT', length: 5, min: 120 } });
    await expect(evaluateDescription('a')).rejects.toMatchObject({ status: 400, code: 'DESCRIPTION_TOO_SHORT' });
  });
  it('confirm is a PUT of description_check_confirm:true with id/title/season and the version token', async () => {
    const f = stub(200, { success: true, data: { item: { id: 'a' } } });
    await confirmDescriptionCheck({ id: 'a', title: 'T', season: 'Halloween' }, '2026-12-28T00:00:00Z');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.test/ideas?schema=2');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({
      description_check_confirm: true,
      id: 'a',
      title: 'T',
      season: 'Halloween',
      expected_updated_at: '2026-12-28T00:00:00Z',
    });
  });
});

describe('checklist description row (945#7, display only)', () => {
  it('names Evaluate and reads "out of date" instead of four missing prompts while stale', () => {
    const idea = mk({
      status: 'Idea',
      target_year: 2027,
      description_robust: false,
      description_unmet: ['what', 'size', 'look'],
      description_check_state: 'stale',
    });
    const row = checklistFor(idea).find((i) => i.id === 'description')!;
    expect(row.met).toBe(false);
    expect(row.todo).toContain('Out of date');
    expect(row.hrefLabel).toBe('Edit and evaluate');
    expect(row.detail).toContain('Evaluate');
  });
  it('not stale keeps the existing to-do from description_unmet', () => {
    const idea = mk({ status: 'Idea', description_robust: false, description_unmet: ['size'], description_check_state: 'none' });
    expect(checklistFor(idea).find((i) => i.id === 'description')!.todo).toBe(descriptionTodo(['size']));
  });
});
