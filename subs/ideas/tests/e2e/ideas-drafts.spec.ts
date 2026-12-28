import { test, expect, sentinelName } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

const unwrap = (res: any) => {
  const d = res.data ?? res.body?.data ?? res.body;
  return d?.item ?? d;
};

async function seed(api: any, scratchpad: string) {
  const title = sentinelName('Drafts');
  const created = await api('POST', '/ideas?schema=2', { title, season: 'Halloween', status: 'Idea', tags: [], description: 'drafts spec' });
  expect(created.status).toBeLessThan(300);
  const id = unwrap(created)?.id as string;
  expect(id).toBeTruthy();
  if (scratchpad) {
    const put = await api('PUT', '/ideas?schema=2', { id, title, season: 'Halloween', scratchpad });
    expect(put.status).toBeLessThan(300);
  }
  return { id, title };
}

const proposal = (id: string, o: Record<string, unknown> = {}) => ({
  proposal_id: id,
  kind: 'step',
  source: 'tidy',
  payload: { title: `Step ${id}` },
  status: 'pending',
  outdated_reason: null,
  similar_to: null,
  created_at: '2026-12-28T00:00:00Z',
  ...o,
});

// #927: Accept all is ONE call with only pending, unflagged, not-outdated ids. GET is patched with
// fabricated proposals (they are server-managed and cannot be seeded by PUT); the accept POST is fulfilled
// by the test so no real record changes.
test('drafts panel: Accept all is a single call that skips flagged and outdated rows', async ({ page, ideas }) => {
  const { id } = await seed(ideas.api, '');
  await page.route(new RegExp(`/ideas/${id}(\\?|$)`), async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const json = await res.json();
    const item = json?.data?.item ?? json?.data ?? json;
    item.proposals = [
      proposal('p1'),
      proposal('p2', { kind: 'material', payload: { name: 'Zip ties' } }),
      proposal('p3', { similar_to: { kind: 'step', ref: 'x', score: 0.9 } }),
      proposal('p4', { status: 'outdated', outdated_reason: 'description_changed' }),
      proposal('p5', { kind: 'step_attrs', source: 'igor', payload: { target_step_id: 'gone', attrs: { est_min: 45, location: 'outdoor' } } }),
    ];
    await route.fulfill({ response: res, json });
  });
  const accepts: any[] = [];
  await page.route(new RegExp(`/ideas/${id}/proposals/accept`), async (route) => {
    accepts.push(route.request().postDataJSON());
    await route.fulfill({ json: { success: true, data: { accepted: [], failed: [{ proposal_id: 'p5', code: 'TARGET_STEP_NOT_FOUND', message: 'x' }] } } });
  });

  await page.goto(`/${id}/edit`);
  await expect(page.getByTestId('draft-row')).toHaveCount(5);
  await expect(page.getByTestId('accept-all')).toContainText('(3)');
  await expect(page.getByTestId('draft-similar')).toBeVisible();
  await expect(page.getByTestId('draft-outdated')).toBeVisible();
  await expect(page.getByTestId('drafts-group-step_attrs')).toContainText('Set on a step that is gone: est 45 min, outdoor');
  await page.getByTestId('accept-all').click();
  await expect.poll(() => accepts.length).toBe(1);
  expect(accepts[0].proposal_ids.sort()).toEqual(['p1', 'p2', 'p5']);
});

test('scratchpad: 8000 cap, Clear is user-only, Tidy hidden on Building', async ({ page, ideas }) => {
  const { id } = await seed(ideas.api, 'two coats of paint, about 2 hours');
  await page.goto(`/${id}/edit`);
  const input = page.getByTestId('scratchpad-input');
  await expect(input).toHaveValue(/two coats/);
  await expect(page.getByTestId('scratchpad-state')).toHaveText('Unprocessed changes');
  await input.fill('x'.repeat(8100));
  await expect(page.getByTestId('scratchpad-counter')).toHaveText('8000 / 8000');
  await expect(page.getByTestId('tidy-up')).toHaveText('Save and Tidy up');
  await page.getByTestId('scratchpad-clear').click();
  await expect(input).toHaveValue('');
  await expect(page.getByTestId('tidy-up')).toBeDisabled();
});

// Real model call (cost, quota): runs once. Skipped unless the dev drafting handlers answer.
test('tidy up fills the Drafts panel, accept adds the step, and Save then succeeds (no STALE_WRITE)', async ({ page, ideas }) => {
  test.setTimeout(120_000);
  const { id } = await seed(ideas.api, 'Cut four plywood panels, about 45 minutes outdoors. Paint two coats of black.');
  await page.goto(`/${id}/edit`);
  await page.getByTestId('tidy-up').click();
  const rows = page.getByTestId('draft-row');
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('scratchpad-state')).toHaveText('Processed');

  const steps = page.getByTestId('step-row');
  const before = await steps.count();
  await page.locator('[data-testid="draft-row"][data-kind="step"] [data-testid="draft-accept"]').first().click();
  await expect(steps).toHaveCount(before + 1, { timeout: 30_000 });

  // Accept bumped updated_at; the page adopted it, so an edit + Save must not 409.
  await page.getByLabel('Description').first().fill('drafts spec edited after accept');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
});
