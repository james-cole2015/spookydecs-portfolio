import { test, expect, sentinelName, seedPlanReadyIdea, seedSteps, TEST_TODAY } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// #768: detail page (read and work). Requires the ideas-model handlers on dev (?schema=2).
// Not run by the builder (shared machine); the main thread runs it sequentially.
// DR9-dependent assertions (Drafts banner count, Ask Igor gate) wait for ideas-drafting #923/#924:
// until then the fields are absent and the page must simply not error (N-8).

const STEP_ID = 'a'.repeat(32);

async function create(api: any, extra: Record<string, unknown> = {}) {
  const title = sentinelName('Detail');
  const res = await api('POST', '/ideas?schema=2', {
    title, season: 'Halloween', status: 'Idea', tags: [], description: 'detail check', ...extra,
  });
  expect(res.status).toBeLessThan(300);
  return { id: (res.data?.id ?? res.data?.item?.id) as string, title };
}

async function put(api: any, id: string, title: string, patch: Record<string, unknown>) {
  const res = await api('PUT', '/ideas?schema=2', { id, title, season: 'Halloween', ...patch });
  expect(res.status).toBeLessThan(300);
  return res;
}

test('detail: Idea stage is read-only with a checklist, Edit and Pass; nothing is inline-editable', async ({ page, ideas }) => {
  const { api } = ideas;
  const { id, title } = await create(api);

  await page.goto(`/${id}`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByTestId('stage-stepper')).toBeVisible();
  await expect(page.getByTestId('ready-checklist')).toBeVisible();
  // #943: Idea -> Planning needs a target year and a robust description, no step; the heading is the new one.
  await expect(page.getByTestId('ready-checklist').getByRole('heading', { name: 'Ready for the workbench' })).toBeVisible();
  await expect(page.getByText('To move to Planning')).toBeVisible();
  await expect(page.getByTestId('check-target_year')).toBeVisible();
  await expect(page.getByTestId('check-description')).toBeVisible();
  await expect(page.getByTestId('check-steps_min')).toHaveCount(0);
  await expect(page.getByText('Add at least one step')).toHaveCount(0);
  await expect(page.getByTestId('how-stages-work')).toHaveAttribute('href', '/workflow');
  await expect(page.getByRole('button', { name: 'Complete build' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Session' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Step' })).toHaveCount(0);
  await expect(page.getByText(/Click to add/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Edit' }).click();
  await page.waitForURL(new RegExp(`/${id}/edit$`));
});

test('detail: Pass with a reason, then Restore (PUTs carry title and season)', async ({ page, ideas }) => {
  const { api } = ideas;
  const { id, title } = await create(api);

  const bodies: any[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && /\/ideas/.test(r.url())) bodies.push(r.postDataJSON());
  });

  await page.goto(`/${id}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Pass on this' }).click();
  await page.getByLabel('Reason (optional)').fill('not this year');
  await page.getByTestId('pass-confirm').click();
  // Toast ("Passed on this idea") and the inline "Passed on <date>" line both match: take the first.
  await expect(page.getByText('Passed on', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pass on this' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('button', { name: 'Pass on this' })).toBeVisible();

  expect(bodies.length).toBeGreaterThanOrEqual(2);
  for (const b of bodies) {
    expect(b.title).toBe(title);
    expect(b.season).toBe('Halloween');
  }
  expect(bodies[0].status).toBe('Passed');
  expect(bodies[0].passed_reason).toBe('not this year');
  expect(bodies[1].status).toBe('Idea');
});

test('detail: Building idea with all steps done shows the ready banner; wizard opens from button and ?complete=1', async ({ page, ideas }) => {
  const { api } = ideas;
  // Season is closed on dev until Mar 1: seed through the API with the dev-only _test_today (D27). Planning -> Building
  // needs >= 3 steps (done steps count) and the steps override, stamped by its own PUT after the final steps (#943).
  const { id, title } = await seedPlanReadyIdea(api, 'Detail', { steps: seedSteps(3, true, 'done') });
  await put(api, id, title, { status: 'Building', _test_today: TEST_TODAY });

  await page.goto(`/${id}`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('banner-ready')).toBeVisible();
  await expect(page.getByText('Bench slot')).toBeVisible();
  // Display only: with no ready_notified_at stamp there is no nudge line.
  await expect(page.getByText(/reminder sent/i)).toHaveCount(0);

  await page.getByTestId('banner-complete-build').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(new RegExp(`/${id}$`));

  await page.goto(`/${id}?complete=1`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('detail: ?complete=1 on a non-Building idea shows a toast and strips the param', async ({ page, ideas }) => {
  const { api } = ideas;
  const { id } = await create(api);
  await page.goto(`/${id}?complete=1`);
  await expect(page.getByText('Only a build in progress can be completed')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/${id}$`));
});

test('detail: tabs render read-only plan, work log and Igor without errors', async ({ page, ideas }) => {
  const { api } = ideas;
  const { id, title } = await create(api);
  await put(api, id, title, {
    materials: [{ name: 'Foam board', status: 'to_buy' }],
    build_instructions: [{ step_id: STEP_ID, title: 'Cut foam', est_min: 45, location: 'indoor' }],
  });

  await page.goto(`/${id}`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('steps-table')).toBeVisible();
  await expect(page.getByText('Cut foam')).toBeVisible();
  await expect(page.getByText('Foam board')).toBeVisible();

  await page.getByRole('tab', { name: 'Work log' }).click();
  await expect(page.getByText('No work logged yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Add Session/ })).toHaveCount(0);

  await page.getByRole('tab', { name: /^Igor/ }).click();
  await expect(page.getByText('Ask Igor').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Details' }).click();
  await expect(page.getByText(/Something went wrong|Failed to load/i)).toHaveCount(0);
});
