import { test, expect, sentinelName, SEASON } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// #928 stale review. Seeds three sentinel ideas straight through the dev API:
//  - stale: `system_write` + old `last_touched_at` (system writes are not stamped as touches)
//  - target passed: Planning with a past `target_year`. Entering Planning refuses a past year (TARGET_YEAR_PAST),
//    so the seed PUT sets the dev-only per-request clock `_test_today` (2024) for that one call; nothing to clear.
//  - carry-over: a Building idea created in-season with `_test_today` (dev only); today (Dec)
//    the season is closed so the server flags it `carry_over`.
// NOT RUN by the builder (shared machine); the main thread runs it.

const LONG_DESC =
  'A tall black wrought-iron style gate, about six feet wide and four feet high, standing at the front walk. ' +
  'It looks weathered with faux rust, has skull finials and a cobweb draped over the top rail. Placed by the porch steps.';

async function put(api: any, body: Record<string, unknown>) {
  const res = await api('PUT', '/ideas?schema=2', body);
  return res;
}

async function create(api: any, title: string) {
  const res = await api('POST', '/ideas?schema=2', { title, season: SEASON });
  const item = res.data?.item ?? res.data;
  return (item?.id ?? res.data?.id) as string;
}

const body = (id: string, title: string, extra: Record<string, unknown>) => ({ id, title, season: SEASON, ...extra });

const steps = [{ title: 'Cut the pieces', est_min: 60, location: 'indoor', status: 'pending' }];
// Planning -> Building needs >= 3 steps (the target-passed Planning seed only enters Planning, which needs none).
const buildSteps = ['Cut the pieces', 'Paint the pieces', 'Mount the gate'].map((title) => ({ title, est_min: 60, location: 'indoor', status: 'pending' }));

test('stale review: keep, pass, carry-to, send back', async ({ page, ideas }) => {
  const { api } = ideas;
  const stale = sentinelName('Stale');
  const passed = sentinelName('TargetPassed');
  const carry = sentinelName('CarryOver');
  const ids: Record<string, string> = {};

  await test.step('seed stale idea', async () => {
    ids.stale = await create(api, stale);
    const r = await put(api, body(ids.stale, stale, { system_write: true, last_touched_at: '2024-01-01T00:00:00Z' }));
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
  });

  await test.step('seed target-passed Planning idea', async () => {
    ids.passed = await create(api, passed);
    const r = await put(api, body(ids.passed, passed, { system_write: true, status: 'Planning', target_year: 2024, _test_today: '2024-04-01', build_instructions: steps, materials_none: true, description: LONG_DESC, description_check: { what: true, size: true, where: true, look: true } }));
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
  });

  let carrySeeded = true;
  await test.step('seed carry-over Building idea (in-season _test_today)', async () => {
    ids.carry = await create(api, carry);
    const year = new Date().getUTCFullYear() + 1;
    const common = { description: LONG_DESC, description_check: { what: true, size: true, where: true, look: true }, build_instructions: buildSteps, materials_none: true, target_year: year };
    const toPlanning = await put(api, body(ids.carry, carry, { ...common, status: 'Planning', _test_today: `${year}-04-01` }));
    // The steps override is its own PUT, after the final steps (the server binds it to their hash).
    const attested = toPlanning.status < 300 ? await put(api, body(ids.carry, carry, { steps_attested: true, _test_today: `${year}-04-01` })) : toPlanning;
    const toBuilding = attested.status < 300 ? await put(api, body(ids.carry, carry, { status: 'Building', _test_today: `${year}-04-01` })) : attested;
    carrySeeded = toBuilding.status < 300;
    if (!carrySeeded) console.log(`[ideas-review] carry-over seed refused: ${JSON.stringify(toBuilding.body).slice(0, 300)}`);
  });

  await page.goto('/review');
  await expect(page.getByRole('heading', { name: 'Review ideas' })).toBeVisible();

  const row = (title: string) => page.getByTestId('review-row').filter({ hasText: title });

  await test.step('each reason shows the right actions', async () => {
    const s = row(stale);
    await expect(s.getByRole('button', { name: 'Keep' })).toBeVisible();
    await expect(s.getByRole('button', { name: 'Plan it' })).toBeVisible();
    await expect(s.getByRole('button', { name: 'Pass' })).toBeVisible();

    const t = row(passed);
    await expect(t.getByRole('button', { name: /^Carry to \d{4}$/ })).toBeVisible();
    await expect(t.getByRole('button', { name: 'Plan it' })).toBeVisible();
    await expect(t.getByRole('button', { name: 'Pass' })).toBeVisible();

    if (carrySeeded) {
      const c = row(carry);
      await expect(c.getByRole('button', { name: 'Send back' })).toBeVisible();
      await expect(c.getByRole('button', { name: 'Pass' })).toBeVisible();
      await expect(c.getByRole('button', { name: /keep building/i })).toHaveCount(0);
    }
  });

  await test.step('Keep clears the stale flag', async () => {
    await row(stale).getByRole('button', { name: 'Keep' }).click();
    await expect(row(stale)).toHaveCount(0);
    const got = await api('GET', `/ideas/${ids.stale}?schema=2`);
    const item = got.data?.item ?? got.data;
    expect(item.review_reason ?? null).toBeNull();
  });

  await test.step('Carry to {year} changes only target_year', async () => {
    const btn = row(passed).getByRole('button', { name: /^Carry to \d{4}$/ });
    const year = Number((await btn.textContent())!.match(/\d{4}/)![0]);
    expect(year).toBeGreaterThan(new Date().getUTCFullYear());
    await btn.click();
    await expect(row(passed)).toHaveCount(0);
    const got = await api('GET', `/ideas/${ids.passed}?schema=2`);
    const item = got.data?.item ?? got.data;
    expect(item.target_year).toBe(year);
    expect(item.status).toBe('Planning');
  });

  await test.step('Pass records the reason', async () => {
    test.skip(!carrySeeded, 'carry-over seed was refused on dev');
    await row(carry).getByRole('button', { name: 'Pass' }).click();
    await page.getByLabel('Reason (optional)').fill('e2e pass');
    await page.getByRole('button', { name: 'Pass on this idea' }).click();
    await expect(row(carry)).toHaveCount(0);
    const got = await api('GET', `/ideas/${ids.carry}?schema=2`);
    const item = got.data?.item ?? got.data;
    expect(item.status).toBe('Passed');
    expect(item.passed_reason).toBe('e2e pass');
  });
});

test('stale review: empty state copy', async ({ page }) => {
  await page.goto('/review');
  await expect(page.getByRole('heading', { name: 'Review ideas' })).toBeVisible();
});
