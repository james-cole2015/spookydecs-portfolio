import { test, expect, sentinelName } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// #929: Start build / Send back on the detail header. The season is closed (UTC Oct-Feb) outside Mar-Sep, so
// seeds use the dev-only per-request clock `_test_today` (D27). The Start build SUCCESS path is API-only until March.
// Gate seeds (#941/#942): at least 3 open steps with est_min and location, then the steps override. The override
// (`steps_attested: true`) is stamped ONLY by PUT (stamp_override binds it to the hash of the merged description +
// steps, and only while the stored stage is Idea/Planning). Sending it on POST stores the bool with no stamp, so the
// gate reads `missing` and Start build fails STEPS_CHECK_MISSING. So `attest()` runs last, after the final steps are
// in place. No model is ever called. Needs a free bench slot on dev.

const YEAR = new Date().getUTCFullYear();
const TEST_TODAY = `${YEAR}-04-15`;
const LONG_DESC =
  'A six foot tall foam tombstone with a carved weathered face, standing near the front walk, painted charcoal grey with moss green accents and a faint glow at night.';
const STEPS = ['Cut foam', 'Carve face', 'Paint'].map((title) => ({ title, status: 'pending', est_min: 30, location: 'indoor' }));

const unwrap = (res: any) => {
  const d = res.data ?? res.body?.data ?? res.body;
  return d?.item ?? d;
};

async function createIdea(api: any, label: string, extra: Record<string, unknown> = {}) {
  const title = sentinelName(label);
  const res = await api('POST', '/ideas?schema=2', {
    title,
    season: 'Halloween',
    tags: [],
    description: LONG_DESC,
    description_check: { what: true, size: true, where: true, look: true },
    target_year: YEAR,
    materials_none: true,
    build_instructions: STEPS,
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBeLessThan(300);
  const list = await api('GET', '/ideas?schema=2');
  const d = list.data ?? list.body?.data ?? list.body;
  const found = (Array.isArray(d) ? d : d?.ideas || []).find((i: any) => i.title === title);
  expect(found, 'seeded idea present').toBeTruthy();
  return found;
}

const put = (api: any, idea: any, patch: Record<string, unknown>) =>
  api('PUT', '/ideas?schema=2', { id: idea.id, title: idea.title, season: idea.season ?? 'Halloween', ...patch });

/** Create a Planning idea with 3 plan-ready steps; optionally stamp the steps override (PUT, after the steps are final). */
async function seedPlanning(api: any, label: string, opts: { attest: boolean }) {
  const idea = await createIdea(api, label);
  const toPlanning = await put(api, idea, { status: 'Planning', target_year: YEAR, _test_today: TEST_TODAY });
  expect(toPlanning.status, JSON.stringify(toPlanning.body).slice(0, 300)).toBeLessThan(300);
  if (opts.attest) {
    const att = await put(api, idea, { steps_attested: true, _test_today: TEST_TODAY });
    expect(att.status, JSON.stringify(att.body).slice(0, 300)).toBeLessThan(300);
    const got = unwrap(await api('GET', `/ideas/${encodeURIComponent(idea.id)}?schema=2`));
    expect(got.steps_gate_state, 'override is current').toBe('ok_override');
  }
  return idea;
}

test('stage actions: Start build succeeds via API with the override; Send back from the UI', async ({ page, ideas }) => {
  const { api } = ideas;

  const idea = await seedPlanning(api, 'StageActions', { attest: true });

  await test.step('Start build success path (API only, in-season _test_today)', async () => {
    const res = await put(api, idea, { status: 'Building', _test_today: TEST_TODAY });
    expect(res.status, `Building move -> ${JSON.stringify(res.body).slice(0, 300)} (is dev over the bench cap?)`).toBeLessThan(300);
  });

  await test.step('Send back from the UI frees the slot and returns to Planning', async () => {
    await page.goto(`/${idea.id}`);
    await page.getByTestId('send-back').click();
    const modal = page.getByRole('dialog');
    await modal.getByRole('button', { name: 'Send back', exact: true }).click();
    // Refetch swaps the header to the Planning actions; the success toast names the freed slot.
    await expect(page.getByTestId('send-back')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('start-build')).toBeVisible();
    await expect(page.getByText('Slot freed. Steps and work log kept.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const after = unwrap(await api('GET', `/ideas/${encodeURIComponent(idea.id)}?schema=2`));
    expect(after.status).toBe('Planning');
    expect((after.build_instructions ?? []).length).toBe(3);
  });

  await test.step('Start build is disabled with helper text when the season is closed (UTC Oct-Feb)', async () => {
    const month = new Date().getUTCMonth() + 1;
    test.skip(month >= 3 && month <= 9, 'season is open; disabled state not applicable');
    await page.goto(`/${idea.id}`);
    await expect(page.getByTestId('start-build')).toBeDisabled();
    await expect(page.getByTestId('start-build-helper')).toContainText('Builds open on');
  });

  await test.step('Forced Start build is refused by the server with SEASON_CLOSED', async () => {
    const res = await put(api, idea, { status: 'Building' });
    expect(res.status).toBe(400);
    const reasons = (res.body?.details?.reasons ?? []).map((r: any) => r.code);
    const month = new Date().getUTCMonth() + 1;
    if (!(month >= 3 && month <= 9)) expect(reasons).toContain('SEASON_CLOSED');
  });
});

test('stage actions: Start build on a Planning idea without a steps check is refused STEPS_CHECK_MISSING', async ({ ideas }) => {
  const { api } = ideas;
  const idea = await createIdea(api, 'NoStepsCheck');
  const toPlanning = await put(api, idea, { status: 'Planning', target_year: YEAR, _test_today: TEST_TODAY });
  expect(toPlanning.status, JSON.stringify(toPlanning.body).slice(0, 300)).toBeLessThan(300);

  const res = await put(api, idea, { status: 'Building', _test_today: TEST_TODAY });
  expect(res.status).toBe(400);
  const reasons = (res.body?.details?.reasons ?? []).map((r: any) => r.code);
  expect(reasons).toContain('STEPS_CHECK_MISSING');
});

test('stage actions: a stale expected_updated_at is refused 409 STALE_WRITE (guard the UI relies on)', async ({ ideas }) => {
  const { api } = ideas;
  const idea = await createIdea(api, 'StaleGuard');
  const res = await put(api, idea, { status: 'Planning', target_year: YEAR, _test_today: TEST_TODAY, expected_updated_at: '2000-01-01T00:00:00.000Z' });
  expect(res.status).toBe(409);
  expect(res.body?.details?.code).toBe('STALE_WRITE');
});

test('stage actions: Start build after a stale write shows the stale message and Reload recovers', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedPlanning(api, 'StaleReload', { attest: true });

  // The browser clock is pinned in-season so the button is enabled; the server clock is real (closed in Oct-Feb),
  // which is fine: the STALE_WRITE check must refuse before any gate is evaluated.
  await page.clock.setFixedTime(new Date(`${TEST_TODAY}T12:00:00Z`));
  await page.goto(`/${idea.id}`);
  await expect(page.getByTestId('start-build')).toBeEnabled();

  // Another writer moves updated_at after the page loaded (a human edit: scratchpad).
  const bump = await put(api, idea, { scratchpad: 'edited elsewhere after the page loaded' });
  expect(bump.status, JSON.stringify(bump.body).slice(0, 300)).toBeLessThan(300);

  await page.getByTestId('start-build').click();
  const refusal = page.getByTestId('start-build-refusal');
  await expect(refusal).toContainText('This idea changed elsewhere');
  await page.getByTestId('stale-reload').click();

  // Reload refetches and adopts the new updated_at: the stale refusal clears, the idea is still Planning.
  await expect(page.getByTestId('stale-reload')).toHaveCount(0);
  await expect(page.getByTestId('start-build')).toBeVisible();

  // The next attempt carries the fresh stamp, so any refusal is now a gate reason (never the stale message).
  await page.getByTestId('start-build').click();
  await expect(page.getByTestId('start-build')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByText('This idea changed elsewhere')).toHaveCount(0);
  const after = unwrap(await api('GET', `/ideas/${encodeURIComponent(idea.id)}?schema=2`));
  expect(['Planning', 'Building']).toContain(after.status);
});
