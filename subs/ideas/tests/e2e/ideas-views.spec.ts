import { test, expect, sentinelName, findSentinels } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// #764: v2 routes + landing. Requires ideas-model handlers on dev (?schema=2 returns v2 statuses).
test('ideas views: landing, list, review and acquisitions load; landing rows deep-link', async ({ page, ideas }) => {
  const { api } = ideas;
  const title = sentinelName('Board');
  const created = await api('POST', '/ideas?schema=2', {
    title, season: 'Halloween', status: 'Idea', tags: [], description: 'board check', link: 'https://example.com/board',
  });
  expect(created.status).toBeLessThan(300);
  expect((await findSentinels(api)).some((i: any) => i.title === title)).toBe(true);

  for (const path of ['/', '/list', '/list?status=Building', '/review', '/acquisitions']) {
    await test.step(path, async () => {
      const resp = await page.goto(path);
      expect(resp?.status()).toBeLessThan(400);
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(/Something went wrong|Unable to load|Failed to load/i)).toHaveCount(0);
    });
  }

  await test.step('every /ideas request carries ?schema=2', async () => {
    const urls: string[] = [];
    page.on('request', (r) => {
      if (/\/ideas(\/|\?|$)/.test(new URL(r.url()).pathname + new URL(r.url()).search)) urls.push(r.url());
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(u).toContain('schema=2');
  });

  await test.step('landing: five stats, ten rows, Inspirations disabled', async () => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    for (const label of ['Ideas', 'Planning', 'Building', 'Plan-ready', 'Igor waiting']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByRole('button', { name: /Inspirations/ })).toBeDisabled();
    await page.getByRole('button', { name: /Browse Ideas/ }).click();
    await page.waitForURL(/\/list$/);
  });

  await test.step('rows open the filtered list or screen', async () => {
    const rows: Array<[RegExp, RegExp]> = [
      [/Needs a plan/, /\/list\?status=Planning&plan=needs/],
      [/Ready to complete/, /\/list\?status=Building&ready=1/],
      [/Igor drafts waiting/, /\/list\?drafts=1/],
      [/Review stale ideas/, /\/review$/],
      [/Active Builds/, /\/list\?status=Building/],
      [/How stages work/, /\/workflow$/],
    ];
    for (const [name, url] of rows) {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      await page.getByRole('button', { name }).click();
      await page.waitForURL(url);
    }
  });

  await test.step('Legacy /workbench redirects to the Building list', async () => {
    await page.goto('/workbench');
    await page.waitForURL(/\/list\?status=Building/);
  });
});
