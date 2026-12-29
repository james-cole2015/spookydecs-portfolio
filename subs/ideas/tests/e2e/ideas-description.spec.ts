import type { Page, Route } from '@playwright/test';
import { test, expect, createIdeaV2, getIdeaV2, LONG_DESC, seedSteps } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// #945: description block on the detail page, Evaluate / Confirm checklist on the edit page, verdict display, stale gating.
// NO MODEL CALLS and no dependency on the (Wave 5b) route being live: POST /ideas/{id}/description-check is ALWAYS
// fulfilled by `page.route`, and every field the server derives for DR11 (description_check_state, description_eval,
// ...) is patched onto the real GET/PUT responses from a mutable per-test state. A PUT carrying
// `description_check_confirm` is fulfilled locally (the field may not exist on dev yet). Seeds are sentinel ideas
// (createIdeaV2 / seedPlanReadyIdea); the six real Planning ideas are never read or written. The real route is
// exercised once, by hand, on dev after #944's Wave 5b deploys.

type State = Record<string, unknown>;
const ALL = { what: true, size: true, where: true, look: true };
const REASONS = {
  what: 'It is an animated reaper that rises from a coffin.',
  size: 'Eight feet tall with a 3 x 7 ft footprint.',
  where: 'Front porch, left of the door.',
  look: 'Weathered black robe and chipped bone-white paint.',
};
const MISSING = { size: 'No size is given. Say how tall or wide it is.', where: 'Does not say where it goes.' };
const KEYS = ['what', 'size', 'where', 'look'] as const;

/** The server-derived fields for a verdict just produced by the evaluator (DR11 wire contract). */
function evaluated(met: Partial<Record<(typeof KEYS)[number], boolean>>, at = '2026-12-28T10:00:00Z'): State {
  const flags = Object.fromEntries(KEYS.map((k) => [k, met[k] === true]));
  const prompts = Object.fromEntries(
    KEYS.map((k) => [k, { met: met[k] === true, reason: met[k] === true ? REASONS[k] : (MISSING as Record<string, string>)[k] ?? 'Not covered.' }]),
  );
  const robust = KEYS.every((k) => met[k] === true);
  return {
    description_eval: { prompts, robust, model_id: 'us.anthropic.claude-haiku-4-5', evaluated_at: at, input_hash: 'a1b2c3d4e5f60718' },
    description_check: { ...flags, attested_at: at },
    description_check_source: 'evaluator',
    description_check_state: 'evaluated',
    description_check_current: true,
    description_eval_current: true,
    description_check_overridden: false,
    description_robust: robust,
    description_unmet: KEYS.filter((k) => met[k] !== true),
  };
}

const staleState = (s: State): State => ({
  ...s,
  description_check_state: 'stale',
  description_check_current: false,
  description_eval_current: false,
  description_robust: false,
  description_unmet: ['what', 'size', 'where', 'look'],
});

/**
 * Patch the idea inside GET /ideas/{id} and inside the PUT /ideas response with `state()`, and fulfil a PUT that carries
 * `description_check_confirm` locally. `onPut` sees every PUT body for this idea first (so a test can model what the
 * server would derive from it).
 */
async function patchIdea(
  page: Page,
  api: any,
  idea: { id: string },
  state: () => State,
  onPut?: (body: Record<string, unknown>) => void,
) {
  await page.route(
    (url) => new RegExp(`/ideas/${idea.id}$`).test(url.pathname),
    async (route: Route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const resp = await route.fetch();
      const json = await resp.json();
      Object.assign(json?.data?.item ?? json?.data ?? json, state());
      await route.fulfill({ response: resp, json });
    },
  );
  await page.route(
    (url) => /\/ideas$/.test(url.pathname),
    async (route: Route) => {
      if (route.request().method() !== 'PUT') return route.continue();
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (body?.id !== idea.id) return route.continue();
      onPut?.(body);
      if (body.description_check_confirm === true) {
        const base = await getIdeaV2(api, idea.id);
        return route.fulfill({ status: 200, json: { success: true, data: { item: { ...base, ...state() } } } });
      }
      const resp = await route.fetch();
      const json = await resp.json();
      Object.assign(json?.data?.item ?? json?.data ?? json, state());
      await route.fulfill({ response: resp, json });
    },
  );
}

const checkUrl = (idea: { id: string }) => (url: URL) => url.pathname.endsWith(`/ideas/${idea.id}/description-check`);
const ok = (data: Record<string, unknown>) => ({ status: 200, json: { success: true, data } });
const refuse = (status: number, code: string | undefined, error: string, extra: Record<string, unknown> = {}) => ({
  status,
  json: { success: false, error, ...(code ? { details: { code, reasons: [{ code, message: error, ...extra }], ...extra } } : {}) },
});

/** Screenshots for the visual check (light/dark/390): only when D945_SHOTS points at a directory. */
async function shot(page: Page, name: string) {
  if (process.env.D945_SHOTS) await page.screenshot({ path: `${process.env.D945_SHOTS}/${name}.png`, fullPage: true });
}

const desc = (page: Page) => page.locator('#description textarea');
const text = (n: number) => 'x'.repeat(n);

test('detail: description block sits above the checklist with Update description; empty, Building and Passed states', async ({ page, ideas }) => {
  const { api } = ideas;
  const a = await createIdeaV2(api, 'DescBlock', { description: LONG_DESC, description_check: ALL, target_year: new Date().getUTCFullYear() });

  await test.step('long text, button, above the checklist, no Evaluate here', async () => {
    await page.goto(`/${a.id}`);
    const block = page.locator('#description-block');
    await expect(block).toContainText(LONG_DESC);
    await expect(block.getByTestId('update-description')).toHaveText('Update description');
    await expect(page.getByTestId('evaluate-description')).toHaveCount(0);
    const b = await block.boundingBox();
    const c = await page.getByTestId('ready-checklist').boundingBox();
    expect(b!.y).toBeLessThan(c!.y);
    await shot(page, 'detail-block');
  });

  await test.step('Update description opens the edit page scrolled to the description card', async () => {
    await page.getByTestId('update-description').click();
    await page.waitForURL(new RegExp(`/${a.id}/edit#description$`));
    await expect(page.locator('#description')).toBeInViewport();
  });

  await test.step('Building keeps the button but shows no Robust chip or caption; Passed hides the button', async () => {
    let status = 'Building';
    await patchIdea(page, api, a, () => ({ status }));
    await page.goto(`/${a.id}`);
    await expect(page.getByTestId('update-description')).toBeVisible();
    await expect(page.getByTestId('description-chip')).toHaveCount(0);
    await expect(page.getByTestId('description-caption')).toHaveCount(0);
    status = 'Passed';
    await page.reload();
    await expect(page.locator('#description-block')).toContainText(LONG_DESC);
    await expect(page.getByTestId('update-description')).toHaveCount(0);
  });

  await test.step('empty description: muted text and "Add description"', async () => {
    const e = await createIdeaV2(api, 'DescEmpty');
    await page.goto(`/${e.id}`);
    await expect(page.getByTestId('description-text')).toHaveText('No description yet.');
    await expect(page.getByTestId('update-description')).toHaveText('Add description');
    await expect(page.getByTestId('description-chip')).toHaveText('Not robust yet');
    await expect(page.getByTestId('description-caption')).toContainText('Still needed');
  });
});

test('edit: Evaluate is hidden outside Idea/Planning and gated at 120 trimmed characters with a visible count', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescGate', { description: text(64) });
  await page.goto(`/${idea.id}/edit`);
  const evalBtn = page.getByTestId('evaluate-description');
  await expect(evalBtn).toBeDisabled();
  await expect(page.getByTestId('evaluate-hint')).toHaveText('Write at least 120 characters to evaluate (56 to go).');

  await desc(page).fill(text(119));
  await expect(evalBtn).toBeDisabled();
  await expect(page.getByTestId('evaluate-hint')).toContainText('(1 to go)');
  await desc(page).fill(text(119) + '   ');
  await expect(evalBtn, 'trailing whitespace does not count').toBeDisabled();
  await desc(page).fill(text(120));
  await expect(evalBtn).toBeEnabled();
  await expect(page.getByTestId('evaluate-hint')).toHaveCount(0);
  await expect(page.getByTestId('evaluate-saves-first')).toHaveText('Your changes are saved first.');
  await shot(page, 'edit-evaluate-enabled');

  await test.step('hidden in Building (and Built): no Evaluate, no verdict', async () => {
    await patchIdea(page, api, idea, () => ({ status: 'Building' }));
    await page.reload();
    await expect(page.getByTestId('description-evaluate')).toHaveCount(0);
    await expect(page.getByTestId('evaluate-description')).toHaveCount(0);
  });
});

test('edit: a dirty page saves first (PUT, then the mocked description-check), adopts the verdict, ticks, Robust chip and Draft button', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescEval', { description: text(100) });
  let S: State = {};
  await patchIdea(page, api, idea, () => S);

  const order: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && /\/ideas(\?|$)/.test(r.url()) && r.postDataJSON()?.id === idea.id) order.push('PUT');
  });
  await page.route(checkUrl(idea), async (route) => {
    order.push('POST description-check');
    expect(route.request().postDataJSON()).toEqual({});
    S = evaluated({ what: true, size: false, where: false, look: true });
    await route.fulfill(ok({ ...S, model_id: 'us.anthropic.claude-haiku-4-5' }));
  });

  await page.goto(`/${idea.id}/edit`);
  await expect(page.getByTestId('igor-draft')).toBeDisabled();
  await desc(page).fill(`${LONG_DESC} It goes on the porch.`);
  await expect(page.getByTestId('dirty-state')).toHaveText('Unsaved changes');
  await page.getByTestId('evaluate-description').click();

  await test.step('partial verdict: reasons, ticks adopted, not robust', async () => {
    await expect(page.getByTestId('description-verdict')).toBeVisible();
    expect(order, 'save first, then evaluate').toEqual(['PUT', 'POST description-check']);
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
    await expect(page.getByTestId('verdict-size')).toContainText('Not met');
    await expect(page.getByTestId('verdict-size')).toContainText(MISSING.size);
    await expect(page.getByTestId('verdict-what')).toContainText('Met');
    await expect(page.getByTestId('verdict-what')).toContainText(REASONS.what);
    await expect(page.getByTestId('attest-what')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('attest-size')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('attest-look')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('desc-unmet')).toContainText('Size');
    await expect(page.getByTestId('verdict-source')).toContainText('Set by Igor');
    await expect(page.getByTestId('igor-draft')).toBeDisabled();
    await shot(page, 'verdict-partial');
  });

  await test.step('evaluate again with everything met: Robust chip and Draft steps with Igor enable without a reload', async () => {
    await page.route(checkUrl(idea), async (route) => {
      order.push('POST description-check');
      S = evaluated({ what: true, size: true, where: true, look: true });
      await route.fulfill(ok({ ...S }));
    });
    await page.getByTestId('evaluate-description').click();
    await expect(page.locator('#description').getByText('Robust', { exact: true })).toBeVisible();
    await expect(page.getByTestId('igor-draft')).toBeEnabled();
    for (const k of KEYS) await expect(page.getByTestId(`attest-${k}`)).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('description-verdict').locator('[data-state="met"]')).toHaveCount(4);
    expect(order.filter((o) => o === 'PUT'), 'a clean page does not save again').toHaveLength(1);
  });

  await test.step('the next Save does not 409 (the refetch adopted the version token)', async () => {
    await desc(page).fill(`${LONG_DESC} It goes on the porch. More.`);
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
    await expect(page.getByTestId('edit-conflict')).toHaveCount(0);
  });
});

test('edit: a failed save-first aborts with a message and makes no description-check call', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescSaveFail', { description: text(130) });
  let called = 0;
  await page.route(checkUrl(idea), async (route) => {
    called += 1;
    await route.fulfill(ok({}));
  });
  await page.goto(`/${idea.id}/edit`);
  await page.getByLabel('Title').fill('');
  await page.getByTestId('evaluate-description').click();
  await expect(page.getByTestId('evaluate-error')).toHaveText('Fix the errors above, then evaluate.');
  expect(called).toBe(0);
});

test('edit: ticks are the override: confirmed / unticked by you are derived against the verdict and saved by the normal PUT', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescOverride', { description: LONG_DESC });
  let S: State = evaluated({ what: true, size: false, where: false, look: true });
  const puts: Array<Record<string, any>> = [];
  await patchIdea(page, api, idea, () => S, (body) => {
    puts.push(body);
    // What the server derives from a PUT whose flags differ from the stored ones (DR11 rule 2).
    const f = body.description_check as Record<string, boolean>;
    S = {
      ...S,
      description_check: { ...f, attested_at: '2026-12-28T11:00:00Z' },
      description_check_source: 'manual',
      description_check_state: 'manual',
      description_check_overridden: true,
      description_robust: KEYS.every((k) => f[k]),
      description_unmet: KEYS.filter((k) => !f[k]),
    };
  });
  await page.goto(`/${idea.id}/edit`);
  await expect(page.getByTestId('description-verdict')).toBeVisible();

  await page.getByTestId('attest-size').click(); // tick against a "not met" verdict
  await page.getByTestId('attest-what').click(); // untick against a "met" verdict
  await expect(page.getByTestId('verdict-size')).toHaveAttribute('data-state', 'confirmed_by_you');
  await expect(page.getByTestId('verdict-tag-size')).toContainText('Confirmed by you (the check said this is not covered)');
  await expect(page.getByTestId('verdict-what')).toHaveAttribute('data-state', 'unticked_by_you');
  await expect(page.getByTestId('verdict-tag-what')).toContainText('Unticked by you (the check said this is covered)');
  await expect(page.getByTestId('verdict-where')).toHaveAttribute('data-state', 'unmet');
  await expect(page.getByTestId('verdict-look')).toHaveAttribute('data-state', 'met');
  await shot(page, 'verdict-override');

  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
  expect(puts).toHaveLength(1);
  expect(puts[0].description_check).toEqual({ what: false, size: true, where: false, look: true });
  expect(puts[0].description_check).not.toHaveProperty('attested_at');
  await expect(page.getByTestId('verdict-overridden')).toHaveText('You changed the verdict');
  await expect(page.getByTestId('verdict-source')).toContainText('Set by you');
});

test('stale: unsaved edit warns at once (server normalization), a saved edit holds the gated actions, Confirm checklist and Evaluate release them', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescStale', { description: LONG_DESC });
  let S: State = evaluated(Object.fromEntries(KEYS.map((k) => [k, true])));
  const puts: Array<Record<string, any>> = [];
  await patchIdea(page, api, idea, () => S, (body) => {
    puts.push(body);
    if (body.description_check_confirm === true) {
      S = { ...S, description_check_state: 'manual', description_check_source: 'manual', description_check_current: true, description_eval_current: false, description_robust: true, description_unmet: [] };
    } else if (typeof body.description === 'string' && body.description !== LONG_DESC) {
      S = staleState(S); // description edited, flags unchanged: stale (DR11 rule 3)
    }
  });
  await page.route(checkUrl(idea), async (route) => {
    S = evaluated(Object.fromEntries(KEYS.map((k) => [k, true])), '2026-12-29T09:00:00Z');
    await route.fulfill(ok({ ...S }));
  });

  await page.goto(`/${idea.id}/edit`);
  await expect(page.getByTestId('igor-draft')).toBeEnabled();

  await test.step('case-only and whitespace-only edits do not read as stale (same normalization as the server)', async () => {
    await desc(page).fill(LONG_DESC.toUpperCase().replace(/ /g, '  '));
    await expect(page.getByTestId('description-stale')).toHaveCount(0);
  });

  await test.step('a real edit shows the banner before Save; the chip and ticks are unchanged until saved', async () => {
    await desc(page).fill(`${LONG_DESC} Now also with a smoke effect.`);
    await expect(page.getByTestId('description-stale')).toContainText('Once saved, your ticks stop counting');
    await expect(page.getByTestId('attest-what')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('confirm-checklist')).toHaveCount(0);
  });

  await test.step('after Save the check is out of date: muted rows, kept ticks, Confirm checklist, Draft held with a reason', async () => {
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
    await expect(page.getByTestId('description-stale')).toContainText('do not count');
    await expect(page.getByTestId('description-verdict')).toHaveAttribute('data-stale', 'true');
    await expect(page.getByTestId('verdict-what')).toContainText('(old check)');
    await expect(page.getByTestId('verdict-what')).toContainText(REASONS.what); // reasons stay visible, muted
    await expect(page.getByTestId('attest-what')).toHaveAttribute('aria-checked', 'true'); // kept, not counting
    await expect(page.getByTestId('attest-what')).toContainText('kept, not counting');
    await expect(page.locator('#description').getByText('Out of date').first()).toBeVisible();
    await expect(page.getByTestId('desc-unmet'), 'the server lists all four unmet while stale: not a to-do list').toHaveCount(0);
    await expect(page.getByTestId('confirm-checklist')).toBeVisible();
    await expect(page.getByTestId('igor-draft')).toBeDisabled();
    await expect(page.getByTestId('igor-hint')).toHaveText('Held: your description check is out of date. Evaluate it or confirm the checklist.');
    await shot(page, 'stale-edit');
  });

  await test.step('Confirm checklist: PUT description_check_confirm (with id/title/season), no model call, releases the hold', async () => {
    await page.getByTestId('confirm-checklist').click();
    await expect(page.getByTestId('confirm-checklist')).toHaveCount(0);
    const last = puts[puts.length - 1];
    expect(last).toMatchObject({ description_check_confirm: true, id: idea.id, title: idea.title, season: 'Halloween' });
    await expect(page.getByTestId('igor-draft')).toBeEnabled();
  });

  await test.step('stale again, then Evaluate re-enables it', async () => {
    await desc(page).fill(`${LONG_DESC} Now also with a smoke effect and a fan.`);
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
    await expect(page.getByTestId('igor-hint')).toContainText('Held: your description check is out of date');
    await page.getByTestId('evaluate-description').click();
    await expect(page.getByTestId('igor-draft')).toBeEnabled();
    await expect(page.getByTestId('description-stale')).toHaveCount(0);
  });
});

test('stale on the detail page: held banner, Confirm checklist, Igor tab, Check my steps and the checklist row all say out of date', async ({ page, ideas }) => {
  const { api } = ideas;
  // Idea stage with 3 steps: the checklist shows the description row and the Check my steps panel is offered.
  const idea = await createIdeaV2(api, 'DescStaleDetail', { description: LONG_DESC, description_check: ALL, build_instructions: seedSteps(3) });
  let S: State = staleState(evaluated(Object.fromEntries(KEYS.map((k) => [k, true]))));
  await patchIdea(page, api, idea, () => S, (body) => {
    if (body.description_check_confirm === true) {
      S = { ...S, description_check_state: 'manual', description_check_current: true, description_robust: true, description_unmet: [] };
    }
  });

  await page.goto(`/${idea.id}`);
  await expect(page.getByTestId('description-chip')).toHaveText('Out of date');
  await expect(page.getByTestId('description-caption')).toContainText('Evaluate it again on the edit page, or confirm the checklist here');
  await expect(page.getByTestId('description-held')).toContainText('Idea to Planning, Enrich, Check my steps and Draft steps with Igor');
  await expect(page.getByTestId('check-description')).toContainText('Out of date: you changed the description after the last check');
  await expect(page.getByTestId('check-description')).not.toContainText('what it is');
  await expect(page.getByTestId('steps-check-not-robust')).toContainText('its check is out of date');
  await shot(page, 'stale-detail');

  await page.getByRole('tab', { name: /^Igor/ }).click();
  await page.getByRole('button', { name: 'Ask Igor' }).first().click(); // the accordion trigger (collapsed until there is an enrichment)
  await expect(page.getByRole('button', { name: 'Ask Igor' }).last()).toBeDisabled();
  await expect(page.getByTestId('igor-gate-reason')).toContainText('Held: your description check is out of date');
  await page.getByRole('tab', { name: 'Plan' }).click();

  await page.getByTestId('confirm-checklist').click();
  await expect(page.getByTestId('description-held')).toHaveCount(0);
  await expect(page.getByTestId('description-chip')).toHaveText('Robust');
  await expect(page.getByTestId('description-caption')).toContainText('Ticked by you');
});

test('errors: plain-language copy for 429, 503, 422, 502, under-120 and 409 (force), never a status code; ticks stay editable', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescErrors', { description: LONG_DESC });
  let reply: () => { status: number; json: unknown } = () => refuse(429, undefined, 'Too many requests');
  const bodies: unknown[] = [];
  await page.route(checkUrl(idea), async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill(reply());
  });
  await page.goto(`/${idea.id}/edit`);
  const err = page.getByTestId('evaluate-error');
  const go = () => page.getByTestId('evaluate-description').click();

  const cases: Array<[string, () => { status: number; json: unknown }, string]> = [
    ['429', () => refuse(429, undefined, 'Too many requests'), 'Igor is busy. Try again in a minute.'],
    ['503', () => refuse(503, 'MODEL_NOT_CONFIGURED', 'Not configured'), 'Evaluation is not set up here yet. You can still tick the boxes yourself.'],
    ['422', () => refuse(422, 'GUARDRAIL_INTERVENED', 'Blocked'), 'A safety filter blocked this check.'],
    ['502', () => refuse(502, 'DESCRIPTION_CHECK_FAILED', 'Failed'), 'Igor could not check this. Nothing was changed.'],
    ['400 short', () => refuse(400, 'DESCRIPTION_TOO_SHORT', 'Too short', { length: 118, min: 120 }), 'at least 120 characters (you have 118)'],
    ['400 large', () => refuse(400, 'DESCRIPTION_TOO_LARGE', 'Too large', { max: 4000 }), 'The limit is 4000 characters.'],
    ['409 stage', () => refuse(409, 'STAGE_NOT_ALLOWED', 'Stage'), 'Evaluate is only available while an idea is in Idea or Planning.'],
    ['403 route not live', () => refuse(403, undefined, 'Missing Authentication Token'), 'Evaluate is not available here yet.'],
  ];
  for (const [name, r, copy] of cases) {
    await test.step(name, async () => {
      reply = r;
      await go();
      await expect(err).toContainText(copy);
      await expect(err).not.toContainText(/\b(429|503|422|502|403|400)\b/);
      await expect(page.getByTestId('attest-what')).toBeEnabled();
    });
  }
  await shot(page, 'errors');

  await test.step('409 DESCRIPTION_UNCHANGED offers "Evaluate again anyway", which sends force:true', async () => {
    reply = () => refuse(409, 'DESCRIPTION_UNCHANGED', 'Unchanged', { evaluated_at: '2026-12-28T10:00:00Z' });
    await go();
    await expect(page.getByTestId('evaluate-unchanged')).toContainText('has not changed since the last check (Dec 28, 2026)');
    reply = () => ok({});
    await page.getByTestId('evaluate-again').click();
    await expect(page.getByTestId('evaluate-unchanged')).toHaveCount(0);
    expect(bodies[bodies.length - 1]).toEqual({ force: true });
  });
});

test('edit: the result is held, not adopted, when the page became dirty during the call', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescHeld', { description: LONG_DESC });
  let S: State = {};
  await patchIdea(page, api, idea, () => S);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(checkUrl(idea), async (route) => {
    await gate;
    S = evaluated(Object.fromEntries(KEYS.map((k) => [k, true])));
    await route.fulfill(ok({ ...S }));
  });
  await page.goto(`/${idea.id}/edit`);
  await page.getByTestId('evaluate-description').click();
  await expect(page.getByTestId('evaluate-running')).toBeVisible();
  await expect(desc(page), 'the judged text cannot change mid-call').toHaveAttribute('readonly', '');
  await shot(page, 'evaluate-running');
  // An edit elsewhere on the page while the call runs makes it dirty.
  await page.getByLabel('Link').fill('https://example.com/x');
  release();
  await expect(page.getByTestId('evaluate-held')).toContainText('The evaluation finished, but you have unsaved changes');
  await expect(page.getByTestId('description-verdict'), 'adopting would re-seed the editors over the edit').toHaveCount(0);
  await expect(page.getByLabel('Link')).toHaveValue('https://example.com/x');
});

test('Tidy accept: accepting a description proposal makes the checklist stale and offers Evaluate and Confirm checklist', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await createIdeaV2(api, 'DescTidy', { description: LONG_DESC });
  const proposal = {
    proposal_id: 'pd1',
    kind: 'description',
    source: 'tidy',
    payload: { text: `${LONG_DESC} Plus a small fog machine.` },
    status: 'pending',
    outdated_reason: null,
    similar_to: null,
    created_at: '2026-12-28T00:00:00Z',
  };
  let S: State = { ...evaluated(Object.fromEntries(KEYS.map((k) => [k, true]))), proposals: [proposal] };
  const puts: Array<Record<string, any>> = [];
  await patchIdea(page, api, idea, () => S, (body) => {
    puts.push(body);
    if (body.description_check_confirm === true) {
      S = { ...S, description_check_state: 'manual', description_check_source: 'manual', description_check_current: true, description_robust: true, description_unmet: [] };
    }
  });
  await page.route(new RegExp(`/ideas/${idea.id}/proposals/accept`), async (route) => {
    S = { ...staleState(S), proposals: [], description: proposal.payload.text };
    const base = await getIdeaV2(api, idea.id);
    await route.fulfill({ json: { success: true, data: { accepted: ['pd1'], failed: [], item: { ...base, ...S } } } });
  });

  await page.goto(`/${idea.id}/edit`);
  await expect(page.getByTestId('tidy-accept-alert')).toHaveCount(0);
  await page.getByTestId('accept-all').click();
  const alert = page.getByTestId('tidy-accept-alert');
  await expect(alert).toContainText('Description updated.');
  await expect(alert).toContainText('Your checklist is now out of date because the text changed.');
  await expect(alert.getByTestId('tidy-evaluate')).toBeEnabled();
  await shot(page, 'tidy-accept-alert');

  await alert.getByTestId('tidy-confirm').click();
  await expect(alert).toHaveCount(0);
  expect(puts[puts.length - 1]).toMatchObject({ description_check_confirm: true, id: idea.id });
  await expect(page.getByTestId('igor-draft')).toBeEnabled();
});
