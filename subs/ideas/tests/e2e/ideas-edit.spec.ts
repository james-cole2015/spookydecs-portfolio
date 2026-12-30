import { test, expect, sentinelName } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// The shared api client exposes the envelope as `data` or `body`; tolerate both.
const unwrap = (res: any) => {
  const d = res.data ?? res.body?.data ?? res.body;
  return d?.item ?? d;
};

// #926: edit page. Requires ideas-model handlers on dev (?schema=2, client step_id, description_check).
test('edit page: steps, paste-a-list, materials round-trip; no server-managed field in the PUT', async ({ page, ideas }) => {
  const { api } = ideas;
  const title = sentinelName('Edit');
  const created = await api('POST', '/ideas?schema=2', { title, season: 'Halloween', status: 'Idea', tags: [], description: 'edit spec' });
  expect(created.status).toBeLessThan(300);
  const id = unwrap(created)?.id;
  expect(id).toBeTruthy();

  const puts: any[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && /\/ideas/.test(r.url())) puts.push(r.postDataJSON());
  });

  await page.goto(`/${id}/edit`);
  await page.waitForLoadState('networkidle');

  await test.step('quick add + paste a list', async () => {
    await page.getByTestId('step-quick-add').fill('Cut panels');
    await page.getByTestId('step-quick-add').press('Enter');
    await page.getByRole('button', { name: 'Paste a list' }).first().click();
    await page.getByTestId('paste-text').fill('Sand\nPrime two coats Kilz \u00b7 45m \u00b7 outdoor \u00b7 cure 4h \u00b7 after 1');
    await page.getByTestId('paste-apply').click();
    await expect(page.getByTestId('step-row')).toHaveCount(3);
    // The rows land before the sheet's exit animation ends; until the dialog is gone its focus
    // scope still owns focus and swallows the next Enter (#926).
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  await test.step('material with Have / To buy', async () => {
    await page.getByTestId('material-quick-add').fill('Kilz primer');
    await page.getByTestId('material-quick-add').press('Enter');
    await expect(page.getByTestId('material-row')).toHaveCount(1);
  });

  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');

  await test.step('PUT body has no server-managed fields', async () => {
    const body = puts[puts.length - 1];
    for (const k of ['proposals', 'proposals_rev', 'plan_draft', 'tidy_last', 'igor_description', 'description_robust', 'description_unmet', 'plan_gaps', 'last_touched_at']) {
      expect(body).not.toHaveProperty(k);
    }
    expect(body.description_check ?? {}).not.toHaveProperty('attested_at');
  });

  await test.step('saved record: ids preserved, no est_min for unparsed rows, depends_on resolves', async () => {
    const got = await api('GET', `/ideas/${id}?schema=2`);
    const item = unwrap(got);
    const steps = item.build_instructions;
    expect(steps).toHaveLength(3);
    expect(steps[0].est_min).toBeUndefined();
    expect(steps[2].est_min).toBe(45);
    expect(steps[2].depends_on).toEqual([steps[0].step_id]);
    expect(item.plan_gaps?.some((g: any) => g.code === 'STEP_NEEDS_EST')).toBe(true);
    // Not startable: plan gaps remain and no steps check or override exists.
    expect(item.steps_gate_ok).toBe(false);
  });
});
