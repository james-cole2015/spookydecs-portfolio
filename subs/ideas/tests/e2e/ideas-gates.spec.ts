import type { Page, Route } from '@playwright/test';
import { test, expect, getIdeaV2, putIdeaV2, seedGroupedGapIdea, seedPlanReadyIdea, seedSteps } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';
import { GATES, allRequirements } from '../../src/config/gates';

test.use({ storageState: STORAGE_STATE_PATH });

// #943: workflow page, gate checklist, Check my steps panel, accept-all-estimates, Start build refusal rendering.
// NO MODEL CALLS: POST /ideas/{id}/steps-check is always fulfilled by `page.route` here (the real route costs a model
// call and is exercised once, by hand, elsewhere). The override is the real PUT of `steps_attested`, which is free.
// Seeds are sentinel ideas, never the six real Planning ideas.

/** Patch the idea object inside a GET /ideas/{id} response, whichever envelope the server used. */
async function patchIdeaGet(page: Page, idea: { id: string }, patch: () => Record<string, unknown>) {
  await page.route(
    (url) => new RegExp(`/ideas/${idea.id}$`).test(url.pathname),
    async (route: Route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const resp = await route.fetch();
      const json = await resp.json();
      const target = json?.data?.item ?? json?.data ?? json;
      Object.assign(target, patch());
      await route.fulfill({ response: resp, json });
    },
  );
}

const stepsCheckUrl = (idea: { id: string }) => (url: URL) => url.pathname.endsWith(`/ideas/${idea.id}/steps-check`);

const ok = (data: Record<string, unknown>) => ({ status: 200, json: { success: true, data } });
const refuse = (status: number, code: string | undefined, error: string, extra: Record<string, unknown> = {}) => ({
  status,
  json: { success: false, error, ...(code ? { details: { code, reasons: [{ code, message: error, ...extra }], ...extra } } : {}) },
});

test('workflow page: a route (not admin-only) rendered from GATES; lifecycle, transition cards, alternatives, collapsed reference; linked from landing and detail', async ({ page }) => {
  await page.goto('/workflow');
  await expect(page.getByTestId('workflow-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How ideas move' })).toBeVisible();
  await expect(page.getByText('Understand what an idea needs before it can advance to the next stage.')).toBeVisible();

  await test.step('lifecycle: four primary nodes with taglines, Passed as a separate dashed branch', async () => {
    const strip = page.getByTestId('stage-strip');
    for (const [stage, tag] of [['Idea', 'Capture'], ['Planning', 'Prepare'], ['Building', 'Execute'], ['Built', 'Complete']]) {
      await expect(strip.getByTestId(`stage-node-${stage}`)).toContainText(stage);
      await expect(strip.getByTestId(`stage-node-${stage}`)).toContainText(tag);
    }
    await expect(page.getByTestId('passed-branch').getByTestId('stage-node-Passed')).toBeVisible();
    await expect(page.getByTestId('passed-connector')).toHaveCount(1);
    await expect(page.getByTestId('passed-note')).toContainText('passed at any stage and restored later');
    const built = await page.getByTestId('stage-node-Built').boundingBox();
    const passed = await page.getByTestId('stage-node-Passed').boundingBox();
    expect(passed!.y, 'Passed sits beneath the primary row').toBeGreaterThan(built!.y + built!.height);
  });

  await test.step('three transition cards with counts; every GATES row is on its card', async () => {
    await expect(page.getByTestId('gate-Idea->Planning-count')).toHaveText(`${GATES['Idea->Planning'].requirements.length} requirements`);
    await expect(page.getByTestId('gate-Planning->Building-count')).toHaveText(`${GATES['Planning->Building'].requirements.length} requirements`);
    await expect(page.getByTestId('gate-Building->Built-count')).toHaveText('No prerequisites');
    for (const key of ['Idea->Planning', 'Planning->Building'] as const) {
      const section = page.getByTestId(`gate-${key}`);
      for (const r of GATES[key].requirements) await expect(section.getByTestId(`gate-row-${r.id}`), `${key}: ${r.id}`).toBeVisible();
    }
    await expect(page.getByTestId('gate-Idea->Planning').getByRole('heading', { name: 'Ready to plan' })).toBeVisible();
    await expect(page.getByTestId('gate-Planning->Building').getByRole('heading', { name: 'Ready for the workbench' })).toBeVisible();
    await expect(page.getByTestId('gate-Building->Built').getByRole('heading', { name: 'Finish your build' })).toBeVisible();
    await expect(page.getByTestId('gate-Idea->Planning').getByTestId('gate-row-steps_min')).toHaveCount(0);
    await expect(page.getByTestId('gate-Building->Built').getByTestId('no-prerequisites')).toContainText('no prerequisites');
    await expect(page.getByText('Add at least one step')).toHaveCount(0);
  });

  await test.step('card B separates project readiness (6) from system requirements (2); plausibility note is informational', async () => {
    const b = page.getByTestId('gate-Planning->Building');
    await expect(b.getByTestId('group-project-readiness').getByTestId('gate-rows').locator('li')).toHaveCount(6);
    const system = b.getByTestId('group-system-requirements');
    await expect(system.locator('li')).toHaveCount(2);
    await expect(system.getByTestId('gate-row-window')).toContainText('March 1 \u2013 September 30');
    await expect(system.getByTestId('gate-row-window')).toContainText('Automatically checked');
    await expect(b.getByTestId('override-note')).toContainText('Manual plausibility confirmation');
    await expect(b.getByTestId('override-note')).toContainText('recorded with the date');
  });

  await test.step('requirement rows are static: no buttons, links or inputs', async () => {
    for (const key of ['Idea->Planning', 'Planning->Building'] as const) {
      const section = page.getByTestId(`gate-${key}`);
      await expect(section.locator('button, a, input, [role="button"], [role="checkbox"]')).toHaveCount(0);
    }
  });

  await test.step('other ways to move an idea: one container, three informational rows', async () => {
    const alt = page.getByTestId('gate-informational');
    await expect(alt.getByRole('heading', { name: 'Other ways to move an idea' })).toBeVisible();
    await expect(alt.locator('li')).toHaveCount(3);
    for (const name of ['Send back', 'Pass', 'Restore']) await expect(alt).toContainText(name);
    await expect(alt.locator('button, a')).toHaveCount(0);
  });

  await test.step('requirements reference is collapsed by default and expands', async () => {
    await expect(page.getByText('Compare requirements across stages.')).toBeVisible();
    await expect(page.getByTestId('gate-table')).toHaveCount(0);
    const toggle = page.getByRole('button', { name: /Requirements reference/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('gate-table')).toBeVisible();
    for (const r of allRequirements()) await expect(page.getByTestId(`gate-table-row-${r.id}`)).toBeVisible();
    await expect(page.getByTestId('gate-table-row-description')).toContainText('Required');
    await expect(page.getByTestId('gate-table-row-description')).toContainText('Already met');
    await expect(page.getByTestId('gate-table-row-steps_min')).toContainText('Not needed');
  });

  await test.step('landing links to it', async () => {
    await page.goto('/');
    await page.getByRole('button', { name: /How stages work/ }).click();
    await page.waitForURL(/\/workflow$/);
  });

  await test.step('390px: no horizontal page scroll, with the reference expanded', async () => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/workflow');
    await expect(page.getByTestId('workflow-page')).toBeVisible();
    await page.getByRole('button', { name: /Requirements reference/ }).click();
    await expect(page.getByTestId('gate-table')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test('checklist: a 13-step Planning idea shows grouped gap lines, a real bench count, and not-checked-yet', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedGroupedGapIdea(api, 'GroupedGaps', { steps: 13 });
  const server = await getIdeaV2(api, idea.id);
  expect(server.steps_gate_state).toBe('missing');
  expect(server.steps_gate_ok).toBe(false);

  await page.goto(`/${idea.id}`);
  const list = page.getByTestId('ready-checklist');
  await expect(list.getByRole('heading', { name: 'Ready for the workbench' })).toBeVisible();
  await expect(list.getByTestId('how-stages-work')).toHaveAttribute('href', '/workflow');

  await test.step('one grouped line instead of 26 rows', async () => {
    const lines = list.getByTestId('gap-line-est_location');
    await expect(lines).toHaveCount(1);
    await expect(lines).toContainText('13 steps need an estimate and a location');
    await expect(lines.getByRole('link', { name: 'Fix steps' })).toHaveAttribute('href', `/${idea.id}/edit#steps`);
    await expect(list.locator('li')).toHaveCount(8);
  });

  await test.step('met and unmet rows; the steps check reads not checked yet', async () => {
    await expect(list.getByTestId('check-steps_min')).toHaveAttribute('data-met', 'true');
    await expect(list.getByTestId('check-steps_min')).toContainText('13 steps');
    await expect(list.getByTestId('check-est_location')).toHaveAttribute('data-met', 'false');
    await expect(list.getByTestId('check-steps_check')).toContainText('Not checked yet');
    // target year, 13 steps, dependencies, materials: 4 of 7 (est and location count as two, the check as one)
    await expect(list.getByTestId('ready-counter')).toHaveText('4 of 7');
    await expect(list.getByTestId('check-window')).toContainText('not counted');
    // The bench count is real once the page holds it (one listIdeas call).
    await expect(list.getByTestId('check-slot')).toContainText(/\d of 3 bench slots used/);
  });

  await test.step('no est/location proposals: the banner points to the edit page', async () => {
    await expect(page.getByTestId('accept-estimates-none')).toContainText('Fill these in on the edit page');
    await expect(page.getByTestId('accept-estimates-none').getByRole('link', { name: 'Open Drafts' })).toHaveAttribute('href', `/${idea.id}/edit#drafts`);
  });

  await test.step('the edit page card renders the same model read-only', async () => {
    await page.goto(`/${idea.id}/edit`);
    const card = page.locator('#ready');
    await expect(card.getByText('Ready for the workbench').first()).toBeVisible();
    await expect(card.getByTestId('gap-line-est_location')).toContainText('13 steps need an estimate and a location');
    await expect(card.getByText('As of last save')).toBeVisible();
  });
});

test('checklist: a plan-ready idea with the override reads Ready to start; the list meter reads 7/7', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedPlanReadyIdea(api, 'ReadyToStart', { attested: true });

  await page.goto(`/${idea.id}`);
  const list = page.getByTestId('ready-checklist');
  await expect(list.getByTestId('ready-chip')).toHaveText('Ready to start');
  await expect(list.getByTestId('check-steps_check')).toContainText('Confirmed by you on');
  await expect(list.getByTestId('check-est_location')).toHaveAttribute('data-met', 'true');

  await page.goto(`/list?status=Planning&search=${encodeURIComponent(idea.title)}`);
  await expect(page.getByTestId('idea-row').filter({ hasText: idea.title })).toContainText('7/7');
  // Landing "Needs a plan" uses readyToBuild: this idea is ready, so it is not in the needs filter.
  await page.goto(`/list?status=Planning&plan=needs&search=${encodeURIComponent(idea.title)}`);
  await expect(page.getByText(idea.title)).toHaveCount(0);
});

test('steps check panel: the mocked route drives verdict, reasons, unchanged, and error states (no model call)', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedPlanReadyIdea(api, 'CheckPanel', { attested: false });
  const server = await getIdeaV2(api, idea.id);
  const [s1, s2] = server.build_instructions.map((s: any) => s.step_id);

  // What GET /ideas/{id} returns after the (mocked) check stored a verdict.
  let stored: Record<string, unknown> | null = null;
  await patchIdeaGet(page, idea, () => stored ?? {});
  const verdict = {
    verdict: 'implausible',
    reasons: [
      { code: 'ORDERING', step_ref: s2, message: 'Paint comes before the cut.' },
      { code: 'MISSING_PREREQ', message: 'Nothing says where it is mounted.' },
    ],
    model_id: 'us.anthropic.claude-sonnet-4-6',
    evaluated_at: '2026-12-28T12:00:00Z',
    input_hash: 'abc',
  };
  const calls: any[] = [];
  let mode: 'implausible' | 'unchanged' | 'force' | '429' | '503' | '422' | '502' = 'implausible';
  await page.route(stepsCheckUrl(idea), async (route) => {
    calls.push(route.request().postDataJSON());
    if (mode === 'implausible') {
      stored = { steps_check: verdict, steps_check_current: true, steps_gate_state: 'not_plausible', steps_gate_ok: false, steps_override_current: false };
      return route.fulfill(ok({ steps_check: verdict, steps_check_current: true, steps_gate_ok: false, steps_gate_state: 'not_plausible', model_id: verdict.model_id }));
    }
    if (mode === 'unchanged') return route.fulfill(refuse(409, 'STEPS_UNCHANGED', 'unchanged'));
    if (mode === 'force') {
      const plausible = { ...verdict, verdict: 'plausible', reasons: [] };
      stored = { steps_check: plausible, steps_check_current: true, steps_gate_state: 'ok_verdict', steps_gate_ok: true };
      return route.fulfill(ok({ steps_check: plausible, steps_check_current: true, steps_gate_ok: true, steps_gate_state: 'ok_verdict', model_id: verdict.model_id }));
    }
    if (mode === '429') return route.fulfill({ status: 429, json: { success: false, error: 'Too many requests' } });
    if (mode === '503') return route.fulfill(refuse(503, 'MODEL_NOT_CONFIGURED', 'not configured'));
    if (mode === '422') return route.fulfill(refuse(422, 'GUARDRAIL_INTERVENED', 'blocked'));
    return route.fulfill(refuse(502, 'STEPS_CHECK_FAILED', 'failed'));
  });

  await page.goto(`/${idea.id}`);
  const panel = page.getByTestId('steps-check-panel');
  await expect(panel).toHaveAttribute('data-state', 'missing');
  await expect(panel.getByTestId('steps-check-chip')).toHaveText('Not checked');

  await test.step('implausible verdict: reasons by code, step link, override still offered', async () => {
    await panel.getByTestId('steps-check-btn').click();
    await expect(panel).toHaveAttribute('data-state', 'not_plausible');
    await expect(panel.getByTestId('steps-check-chip')).toHaveText('Found problems');
    await expect(panel.getByTestId('steps-reason')).toHaveCount(2);
    await expect(panel.getByTestId('steps-reason').first()).toContainText('Out of order');
    await expect(panel.getByTestId('steps-reason').first().getByRole('link')).toHaveAttribute('href', `/${idea.id}/edit#steps`);
    await expect(panel.getByTestId('steps-confirm-btn')).toBeVisible();
    await expect(page.getByTestId('check-steps_check')).toContainText('2 problems found');
    expect(calls).toEqual([{}]);
  });

  await test.step('409 STEPS_UNCHANGED offers Check again anyway, which sends force', async () => {
    mode = 'unchanged';
    await panel.getByTestId('steps-check-btn').click();
    await expect(panel.getByTestId('steps-unchanged')).toContainText('have not changed');
    mode = 'force';
    await panel.getByTestId('steps-check-force').click();
    await expect(panel).toHaveAttribute('data-state', 'ok_verdict');
    await expect(panel.getByTestId('steps-check-chip')).toHaveText('Plausible');
    expect(calls.at(-1)).toEqual({ force: true });
    await expect(page.getByTestId('ready-chip')).toHaveText('Ready to start');
  });

  for (const [m, text] of [
    ['429', 'Igor is busy'],
    ['503', 'not set up here yet'],
    ['422', 'safety filter'],
    ['502', 'did not finish'],
  ] as const) {
    await test.step(`error ${m} is shown inline`, async () => {
      mode = m;
      await panel.getByTestId('steps-check-btn').click();
      await expect(panel.getByTestId('steps-check-error')).toContainText(text);
    });
  }
  void s1;
});

test('steps check panel: the user override is a real PUT, shows "Confirmed by you on", goes out of date when the steps change, and can be removed', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedPlanReadyIdea(api, 'Override', { attested: false });

  await page.goto(`/${idea.id}`);
  const panel = page.getByTestId('steps-check-panel');
  const bodies: any[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT') bodies.push(r.postDataJSON());
  });

  await test.step('confirm dialog, then the attestation', async () => {
    await panel.getByTestId('steps-confirm-btn').click();
    await expect(page.getByRole('dialog')).toContainText('You are confirming the plan, not the model.');
    await page.getByTestId('steps-confirm-ok').click();
    await expect(panel.getByTestId('steps-confirmed')).toContainText('Confirmed by you on');
    await expect(panel.getByTestId('steps-check-chip')).toHaveText('Confirmed by you');
    await expect(page.getByTestId('check-steps_check')).toContainText('Confirmed by you on');
    await expect(page.getByTestId('ready-chip')).toHaveText('Ready to start');
    const put = bodies.find((b) => b.steps_attested === true);
    expect(put).toMatchObject({ steps_attested: true, id: idea.id, title: idea.title });
    expect(put.expected_updated_at, 'optimistic guard sent').toBeTruthy();
    expect((await getIdeaV2(api, idea.id)).steps_gate_state).toBe('ok_override');
  });

  await test.step('a later steps edit leaves the confirmation out of date (read as missing, not stale)', async () => {
    const cur = await getIdeaV2(api, idea.id);
    const steps = cur.build_instructions.map((s: any, i: number) => (i === 0 ? { ...s, title: 'Rewritten first step' } : s));
    expect((await putIdeaV2(api, idea, { build_instructions: steps })).status).toBeLessThan(300);
    const after = await getIdeaV2(api, idea.id);
    expect(after.steps_gate_state).toBe('missing');
    expect(after.steps_attested).toBe(true);
    expect(after.steps_override_current).toBe(false);
    await page.reload();
    await expect(panel.getByTestId('steps-attest-outdated')).toContainText('then changed them');
    await expect(panel.getByTestId('steps-check-chip')).toHaveText('Confirmation out of date');
    await expect(page.getByTestId('check-steps_check')).toContainText('Your confirmation is out of date');
  });

  await test.step('remove the old confirmation', async () => {
    await panel.getByTestId('steps-remove-btn').click();
    await expect(panel.getByTestId('steps-check-chip')).toHaveText('Not checked');
    const after = await getIdeaV2(api, idea.id);
    expect(after.steps_override ?? null).toBeNull();
    expect(after.steps_attested).toBe(false);
  });
});

test('steps check panel: a non-robust description disables Check but the override is still offered and is a real PUT (F1)', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedPlanReadyIdea(api, 'NotRobust', { attested: false });
  // The seed is robust server-side; present it as non-robust so the panel renders the DESCRIPTION_NOT_ROBUST state.
  await patchIdeaGet(page, idea, () => ({ description_robust: false, description_unmet: ['what', 'size'] }));
  const bodies: any[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT') bodies.push(r.postDataJSON());
  });

  await page.goto(`/${idea.id}`);
  const panel = page.getByTestId('steps-check-panel');
  await expect(panel.getByTestId('steps-check-btn')).toBeDisabled();
  await expect(panel.getByTestId('steps-check-not-robust')).toContainText('Check is unavailable until the description is robust');
  await expect(panel.getByTestId('steps-check-not-robust')).toContainText('You can still confirm the steps yourself');
  await expect(panel.getByTestId('steps-confirm-btn')).toBeEnabled();

  await panel.getByTestId('steps-confirm-btn').click();
  await page.getByTestId('steps-confirm-ok').click();
  await expect.poll(() => bodies.find((b) => b.steps_attested === true)).toBeTruthy();
  await expect.poll(async () => (await getIdeaV2(api, idea.id)).steps_gate_state).toBe('ok_override');
  await expect(panel.getByTestId('steps-check-chip')).toHaveText('Confirmed by you');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('steps check panel: below 3 steps the check is disabled with the count, and there is no override', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedPlanReadyIdea(api, 'Thin', { steps: seedSteps(2), attested: false });
  await page.goto(`/${idea.id}`);
  const panel = page.getByTestId('steps-check-panel');
  await expect(panel.getByTestId('steps-check-btn')).toBeDisabled();
  await expect(panel.getByTestId('steps-check-thin')).toContainText('Add at least 3 steps to run a check (you have 2)');
  await expect(panel.getByTestId('steps-confirm-btn')).toHaveCount(0);
  await expect(page.getByTestId('check-steps_check')).toContainText('Add 3 steps before you can check them');
  await expect(page.getByTestId('check-steps_min')).toHaveAttribute('data-met', 'false');
});

test('accept all estimates: one call for the step_attrs proposals, partial failures listed (mocked, no model call)', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedGroupedGapIdea(api, 'AcceptEstimates', { steps: 3 });
  const server = await getIdeaV2(api, idea.id);
  const stepIds: string[] = server.build_instructions.map((s: any) => s.step_id);
  const proposals = stepIds.map((sid, i) => ({
    proposal_id: `p${i}`,
    kind: 'step_attrs',
    source: 'igor',
    payload: { target_step_id: sid, est_min: 30, location: 'indoor' },
    status: 'pending',
    created_at: '2026-12-28T00:00:00Z',
  }));

  let current: Record<string, unknown> = { proposals, proposal_counts: { pending: 3, outdated: 0, flagged: 0 } };
  await patchIdeaGet(page, idea, () => current);
  const accepts: any[] = [];
  await page.route(
    (url) => url.pathname.endsWith(`/ideas/${idea.id}/proposals/accept`),
    async (route) => {
      accepts.push(route.request().postDataJSON());
      // p2 fails; p0 and p1 are accepted and the item no longer lists them.
      current = { proposals: [proposals[2]], proposal_counts: { pending: 1, outdated: 0, flagged: 0 } };
      await route.fulfill(
        ok({
          accepted: [{ proposal_id: 'p0' }, { proposal_id: 'p1' }],
          failed: [{ proposal_id: 'p2', code: 'OUTDATED', message: 'outdated' }],
          item: { ...server, ...current, updatedAt: 'adopted-token' },
        }),
      );
    },
  );

  await page.goto(`/${idea.id}`);
  const banner = page.getByTestId('accept-estimates');
  await expect(banner).toContainText('Igor suggested estimates and locations for 3 steps');
  await expect(banner.getByRole('link', { name: 'Review one by one' })).toHaveAttribute('href', `/${idea.id}/edit#drafts`);
  await banner.getByTestId('accept-estimates-btn').click();

  await expect(page.getByTestId('accept-estimates-result')).toContainText('2 of 3 accepted. 1 could not be applied.');
  await expect(page.getByTestId('accept-estimates-result')).toContainText('The description changed, so this draft is out of date.');
  expect(accepts).toEqual([{ proposal_ids: ['p0', 'p1', 'p2'] }]);
});

test('Start build refusal: gap detail, verdict reasons and the confirm-steps link render (mocked refusal)', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedPlanReadyIdea(api, 'Refusal', { attested: false });
  // The season is closed on dev outside Mar-Sep (UTC); freeze the page clock in-season so the button is enabled.
  await page.clock.setFixedTime(new Date(`${new Date().getUTCFullYear() + 1}-04-15T12:00:00Z`));

  const gate = (reasons: unknown[]) => ({
    status: 400,
    json: { success: false, error: 'Cannot start build: refused', details: { code: 'GATE_FAILED', transition: 'Planning->Building', reasons } },
  });
  let reply: ReturnType<typeof gate> = gate([]);
  await page.route(
    (url) => url.pathname.endsWith('/ideas') && url.search.includes('schema=2'),
    async (route) => {
      if (route.request().method() === 'PUT' && route.request().postDataJSON()?.status === 'Building') return route.fulfill(reply);
      return route.continue();
    },
  );

  await page.goto(`/${idea.id}`);
  const start = page.getByTestId('start-build');
  await expect(start).toBeEnabled();

  await test.step('NOT_PLAN_READY gaps (grouped) and a missing steps check, with the override link', async () => {
    reply = gate([
      { code: 'NOT_PLAN_READY', message: 'Plan is not ready', gaps: [{ code: 'STEPS_MIN', count: 2, min: 3 }, { code: 'STEP_NEEDS_EST', step_id: 'a' }, { code: 'STEP_NEEDS_LOCATION', step_id: 'a' }, { code: 'MATERIALS_UNSET' }] },
      { code: 'STEPS_CHECK_MISSING', message: 'The build steps have not been checked yet', can_override: true },
      { code: 'NO_SLOT', message: 'Active build limit reached (3)', count: 3, max: 3 },
    ]);
    await start.click();
    const refusal = page.getByTestId('start-build-refusal');
    await expect(refusal.getByTestId('refusal-gaps')).toContainText('Add at least 3 steps (you have 2).');
    await expect(refusal.getByTestId('refusal-gaps')).toContainText('1 step needs an estimate and a location');
    await expect(refusal.getByTestId('refusal-gaps')).toContainText('List the materials, or mark "no materials"');
    await expect(refusal).toContainText('Check your steps first, or confirm they are plausible.');
    await expect(refusal).toContainText('The bench is full (3 of 3 builds active).');
    await expect(refusal.getByTestId('see-missing')).toBeVisible();
    await expect(refusal.getByTestId('confirm-steps-instead')).toBeVisible();
  });

  await test.step('STEPS_NOT_PLAUSIBLE lists the verdict reasons', async () => {
    reply = gate([
      { code: 'STEPS_NOT_PLAUSIBLE', message: 'x', can_override: true, verdict_reasons: [{ code: 'ORDERING', message: 'Paint comes before the cut.' }] },
    ]);
    await start.click();
    await expect(page.getByTestId('refusal-verdict')).toContainText('Out of order: Paint comes before the cut.');
    await page.getByTestId('confirm-steps-instead').click();
    await expect(page.getByTestId('steps-check-panel')).toBeInViewport();
  });
});
