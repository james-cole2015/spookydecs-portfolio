import { selectOption } from '../../../_e2e/shared/ui';
import { test, expect, sentinelName } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';
import { createSentinelItem } from '../../../_e2e/shared/entities.mjs';

test.use({ storageState: STORAGE_STATE_PATH });

// #770: rewritten for the v2 lifecycle (Idea / Planning / Building / Built / Passed). The old
// inline-edit, gated-transition, Build Season (bucket) and WIP-cap UI tests are superseded by the
// #768 / #926 / #929 specs and the API tests. All reads use `?schema=2` so statuses are canonical.

const YEAR = new Date().getUTCFullYear();
/** Inside the build season (UTC Mar-Sep) regardless of when the suite runs; dev honours `_test_today` (D27). */
const TEST_TODAY = `${YEAR}-04-15`;

const asList = (res: any) => {
  const d = res.data ?? res.body?.data ?? res.body;
  return Array.isArray(d) ? d : d?.costs || d?.ideas || [];
};
const unwrapIdea = (res: any) => {
  const d = res.data ?? res.body?.data ?? res.body;
  return d?.item ?? d;
};

/** Reads one idea in the v2 view. */
async function getIdea(api: any, id: string) {
  const res = await api('GET', `/ideas/${encodeURIComponent(id)}?schema=2`);
  return unwrapIdea(res);
}

/** Lists sentinel ideas in the v2 view (the shared helper reads the legacy view). */
async function listSentinelIdeas(api: any) {
  const res = await api('GET', '/ideas?schema=2');
  const d = res.data ?? res.body?.data ?? res.body;
  const ideas = Array.isArray(d) ? d : d?.ideas || [];
  return ideas.filter((i: any) => String(i.title ?? '').includes('E2E IDEAS SENTINEL'));
}

/** POST /ideas without a status: the server defaults to `Idea` (C1). Returns the created idea. */
async function createIdea(api: any, label: string, extra: Record<string, unknown> = {}) {
  const title = sentinelName(label);
  const res = await api('POST', '/ideas?schema=2', { title, season: 'Halloween', tags: [], ...extra });
  expect(res.status, `POST /ideas -> ${JSON.stringify(res.body).slice(0, 200)}`).toBeLessThan(300);
  const found = (await listSentinelIdeas(api)).find((i: any) => i.title === title);
  expect(found, 'seeded idea present').toBeTruthy();
  return found;
}

/** PUT /ideas requires id + title + season in the body (the UI always sends them). */
const putIdea = (api: any, idea: any, patch: Record<string, unknown>) =>
  api('PUT', '/ideas?schema=2', { id: idea.id, title: idea.title, season: idea.season ?? 'Halloween', ...patch });

const LONG_DESC =
  'A six foot tall foam tombstone with a carved weathered face, standing near the front walk, painted charcoal grey with moss green accents and a faint glow at night.';

/** Idea -> Planning -> override -> Building through the API (>= 3 steps with est/location, in-season `_test_today`). Needs a free bench slot. */
async function seedBuildingIdea(
  api: any,
  label: string,
  steps: Array<{ title: string; status: string }> = [
    { title: 'Cut foam', status: 'pending' },
    { title: 'Prime', status: 'pending' },
    { title: 'Paint', status: 'pending' },
  ],
) {
  const idea = await createIdea(api, label, {
    description: LONG_DESC,
    description_check: { what: true, size: true, where: true, look: true },
    target_year: YEAR,
    materials_none: true,
    build_instructions: steps.map((s) => ({ ...s, est_min: 30, location: 'indoor' })),
  });
  const toPlanning = await putIdea(api, idea, { status: 'Planning', target_year: YEAR, _test_today: TEST_TODAY });
  expect(toPlanning.status, JSON.stringify(toPlanning.body).slice(0, 300)).toBeLessThan(300);
  // The steps gate (#941/#942): the override is stamped by its own PUT, after the final steps, and bound to their hash.
  const attested = await putIdea(api, idea, { steps_attested: true, _test_today: TEST_TODAY });
  expect(attested.status, JSON.stringify(attested.body).slice(0, 300)).toBeLessThan(300);
  expect((await getIdea(api, idea.id)).steps_gate_state, 'override is current').toBe('ok_override');
  const toBuilding = await putIdea(api, idea, { status: 'Building', _test_today: TEST_TODAY });
  expect(toBuilding.status, `Building move -> ${JSON.stringify(toBuilding.body).slice(0, 300)} (is dev over the bench cap?)`).toBeLessThan(300);
  return idea;
}

test('ideas workflow: IdeaBuild.Complete → item vendor_metadata + finance acquisition (batch of 2)', async ({ page, ideas }) => {
  const { api, marker } = ideas;
  const idea = await seedBuildingIdea(api, 'Build');
  const itemA = await createSentinelItem(api, marker, 'built A');
  const itemB = await createSentinelItem(api, marker, 'built B');

  await test.step('Log a build cost through the Costs card', async () => {
    await page.goto(`/${idea.id}`);
    await page.reload();
    await page.getByRole('button', { name: '+ Log Cost' }).click();
    const modal = page.getByRole('dialog');
    await modal.getByLabel(/Item \/ Description/).fill('E2E build materials');
    await modal.getByLabel(/Total Cost/).fill('12.35');
    await modal.getByLabel(/Store/).fill('E2E Hardware');
    await modal.getByRole('button', { name: 'Save Cost' }).click();
    await expect(page.getByText('$12.35').first()).toBeVisible();
    const costs = asList(await api('GET', `/finance/costs?related_idea_id=${idea.id}`));
    expect(costs.length).toBe(1);
    expect(costs[0].cost_type).toBe('build');
  });

  await test.step('Mark Built with two items (what the wizard submits) → event fan-out', async () => {
    const res = await putIdea(api, idea, {
      status: 'Built',
      build_complete: new Date().toISOString().slice(0, 10),
      item_id: itemA.id, related_item_id: itemA.id, built_item_ids: [itemA.id, itemB.id],
    });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBeLessThan(300);
  });

  await test.step('Ideas → Items: vendor_metadata split 6.17 / 6.18 and source_idea_id set', async () => {
    const read = async (id: string) => {
      const r = await api('GET', `/items/${encodeURIComponent(id)}`);
      return r.data?.item ?? r.body?.data?.item ?? r.data ?? r.body?.data ?? r.body;
    };
    await expect.poll(async () => (await read(itemA.id))?.source_idea_id, { timeout: 60_000, intervals: [2_000] }).toBe(idea.id);
    await expect.poll(async () => (await read(itemB.id))?.source_idea_id, { timeout: 60_000, intervals: [2_000] }).toBe(idea.id);
    const [a, b] = [await read(itemA.id), await read(itemB.id)];
    expect(a.vendor_metadata).toMatchObject({ vendor_store: 'SpookyDecs Ent', manufacturer: 'SpookyDecs Ent' });
    expect([a.vendor_metadata.cost, b.vendor_metadata.cost]).toEqual(['6.17', '6.18']);
  });

  await test.step('Ideas → Finance: one acquisition row for the build at the full total', async () => {
    await expect
      .poll(async () => asList(await api('GET', `/finance/costs?related_idea_id=${idea.id}`)).some((c: any) => c.cost_id === `acq-build-${idea.id}`), {
        timeout: 60_000, intervals: [2_000],
      })
      .toBe(true);
    const acq = asList(await api('GET', `/finance/costs?related_idea_id=${idea.id}`)).find((c: any) => c.cost_id === `acq-build-${idea.id}`);
    expect(acq).toMatchObject({ cost_type: 'acquisition', related_item_id: itemA.id, related_idea_id: idea.id });
    expect(Number(acq.total_cost)).toBeCloseTo(12.35, 2);
    expect(Number(acq.quantity)).toBe(2);
  });

  await test.step('Built idea renders locked with a link to its item', async () => {
    await page.goto(`/${idea.id}`);
    await expect(page.getByTestId('stage-stepper')).toBeVisible();
    await expect(page.getByTestId('summary-header')).toContainText('Built');
    // Item link and Delete live on the Details tab; a Built idea with an item is locked (no Delete).
    await page.getByRole('tab', { name: 'Details' }).click();
    await expect(page.getByRole('link', { name: itemA.id })).toBeVisible();
    await expect(page.getByTestId('delete-idea')).toHaveCount(0);
  });
});


test('workbench: Complete Build wizard (2 units + remainder idea) -> Built, items, remainder Idea with parent target_year, events', async ({ page, ideas }) => {
  const { api } = ideas;
  // Mixed statuses so the remainder idea's carried-over progress (#592) is observable.
  const steps = [
    { title: 'Cut foam', status: 'done' },
    { title: 'Prime', status: 'in_progress' },
    { title: 'Paint', status: 'pending' },
  ];
  const idea = await seedBuildingIdea(api, 'Wizard', steps);
  expect((await putIdea(api, idea, { remaining_units: 2 })).status).toBeLessThan(300);
  const cost = await api('POST', '/finance/costs', {
    item_name: `${idea.title} materials`, cost_type: 'build', category: 'materials', total_cost: '12.35',
    cost_date: new Date().toISOString().slice(0, 10), vendor: 'E2E Hardware', class_type: 'item', no_receipt: true, related_idea_id: idea.id,
  });
  expect(cost.status, JSON.stringify(cost.body).slice(0, 200)).toBeLessThan(300);

  // The wizard opens from `?complete=1` on any Building idea (UC7, wired by #768).
  await page.goto(`/${idea.id}?complete=1`);
  const wizard = page.getByRole('dialog');

  await test.step('Step 1 - completion date, shared Stepper "Step 1 of 3"', async () => {
    await expect(wizard.getByText('Confirm Completion')).toBeVisible();
    await expect(wizard.getByText('Step 1 of 3')).toBeVisible();
    await wizard.getByRole('button', { name: /Next/ }).click();
  });

  await test.step('Step 2 - validation, then item spec', async () => {
    await expect(wizard.getByText('Step 2 of 3')).toBeVisible();
    await expect(wizard.getByText(/Logged costs: \$12\.35 across 1 record/)).toBeVisible();
    await wizard.getByRole('button', { name: /Review/ }).click();
    await expect(wizard.getByText('Class is required.')).toBeVisible();
    await expect(wizard.getByLabel('Units built')).toHaveValue('2');
    await expect(wizard.getByText(/2 planned/)).toBeVisible();
    await selectOption(page, 'Class', 'Decoration');
    await selectOption(page, 'Type', 'Static Prop');
    await wizard.getByLabel('Tethers').fill('2');
    await wizard.getByLabel('Stakes').fill('4');
    await wizard.getByRole('checkbox', { name: /still partially complete/ }).check();
    await wizard.getByLabel('How many remaining').fill('3');
    await wizard.getByLabel('Current state').fill('shapes cut, unpainted');
    await wizard.getByRole('button', { name: /Review/ }).click();
  });

  await test.step('Step 3 - review, submit', async () => {
    await expect(wizard.getByText('Step 3 of 3')).toBeVisible();
    await expect(wizard.getByText('2 items')).toBeVisible();
    await expect(wizard.getByText('Decoration / Static Prop')).toBeVisible();
    await expect(wizard.getByText('3 (new idea)')).toBeVisible();
    await wizard.getByRole('button', { name: 'Complete Build' }).click();
    await expect(wizard.getByText('Build Complete!')).toBeVisible({ timeout: 30_000 });
    await expect(wizard.getByText(/Step \d of 3/)).toHaveCount(0);
  });

  let itemIds: string[] = [];
  await test.step('Records - idea Built with both items; remainder is an Idea carrying target_year', async () => {
    const built = await getIdea(api, idea.id);
    expect(built.status).toBe('Built');
    itemIds = built.built_item_ids;
    expect(itemIds).toHaveLength(2);
    expect(built.item_id).toBe(itemIds[0]);
    const names: string[] = [];
    for (const id of itemIds) {
      const r = await api('GET', `/items/${encodeURIComponent(id)}`);
      const it = r.data?.item ?? r.body?.data?.item ?? r.data ?? r.body?.data ?? r.body;
      names.push(it?.short_name);
    }
    expect(names.sort()).toEqual([`${idea.title} #1`, `${idea.title} #2`]);
    const remainder = (await listSentinelIdeas(api)).find((i: any) => i.id !== idea.id && i.notes?.includes(idea.id));
    expect(remainder, 'remainder idea').toBeTruthy();
    expect(remainder).toMatchObject({ status: 'Idea', remaining_units: 3, target_year: YEAR });
    expect(remainder.notes).toContain('shapes cut, unpainted');
    // [592] Step progress carries over; step_ids are copied with the steps (PD4).
    const source = await getIdea(api, idea.id);
    const carried = (await getIdea(api, remainder.id)).build_instructions;
    expect(carried.map((s: any) => [s.title, s.status])).toEqual(steps.map((s) => [s.title, s.status]));
    expect(carried.map((s: any) => s.step_id)).toEqual(source.build_instructions.map((s: any) => s.step_id));
    expect(remainder.build_sessions ?? []).toHaveLength(0);
  });

  await test.step('Events - items get source_idea_id and the finance acquisition row appears', async () => {
    for (const id of itemIds) {
      await expect
        .poll(async () => {
          const r = await api('GET', `/items/${encodeURIComponent(id)}`);
          return (r.data?.item ?? r.body?.data?.item ?? r.data ?? r.body?.data ?? r.body)?.source_idea_id;
        }, { timeout: 60_000, intervals: [2_000] })
        .toBe(idea.id);
    }
    await expect
      .poll(async () => asList(await api('GET', `/finance/costs?related_idea_id=${idea.id}`)).some((c: any) => c.cost_id === `acq-build-${idea.id}`), {
        timeout: 60_000, intervals: [2_000],
      })
      .toBe(true);
  });
});

test('workbench: Pass (UC5c) asks for an optional reason, sets Passed and leaves no item', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedBuildingIdea(api, 'Pass');
  await page.goto(`/${idea.id}`);
  await page.getByRole('button', { name: 'Pass on this', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill('Not worth the foam this year');
  await dialog.getByRole('button', { name: 'Pass', exact: true }).click();
  await expect.poll(async () => (await getIdea(api, idea.id))?.status).toBe('Passed');
  const passed = await getIdea(api, idea.id);
  expect(passed.passed_reason).toBe('Not worth the foam this year');
  expect(passed.item_id).toBeFalsy();
});

test('workbench: Pass is not offered for a Built idea', async ({ page, ideas }) => {
  const { api } = ideas;
  const idea = await seedBuildingIdea(api, 'NoPass');
  expect((await putIdea(api, idea, { status: 'Built', build_complete: new Date().toISOString().slice(0, 10) })).status).toBeLessThan(300);
  await page.goto(`/${idea.id}`);
  await expect(page.getByRole('button', { name: 'Pass', exact: true })).toHaveCount(0);
});
