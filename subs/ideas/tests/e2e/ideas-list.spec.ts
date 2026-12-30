import { test, expect, sentinelName } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// #767: list table / cards, stage tabs, URL round-trip, stale toggle. Requires v2 handlers on dev.
// Seeding a stale idea (system_write backdated last_touched_at) and an all-done Building idea
// (_test_today) needs the backend test hooks; those assertions skip when the seed is unavailable.
test('ideas list: tabs, URL round-trip, table vs cards, stale toggle', async ({ page, ideas }) => {
  const { api } = ideas;
  const title = sentinelName('List');
  const created = await api('POST', '/ideas?schema=2', {
    title, season: 'Halloween', status: 'Idea', tags: [], description: 'list check',
  });
  expect(created.status).toBeLessThan(300);

  await test.step('default tab is Active and the new idea shows in the table at desktop width', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/list');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('tab', { name: 'Active' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('grid', { name: 'Ideas' })).toBeVisible();
    await page.getByPlaceholder(/Search title/).fill(title);
    await expect(page).toHaveURL(/search=/);
    await expect(page.getByText(title).first()).toBeVisible();
    // #943: an Idea-stage row shows the two-criteria meter (target year + robust description), not N/6.
    await expect(page.getByTestId('idea-row').filter({ hasText: title })).toContainText('0/2');
  });

  await test.step('tabs write status to the URL; Active drops it', async () => {
    await page.getByRole('tab', { name: 'Built' }).click();
    await expect(page).toHaveURL(/status=Built/);
    await page.getByRole('tab', { name: 'Active' }).click();
    await expect(page).not.toHaveURL(/status=/);
  });

  await test.step('legacy ?status=Workbench selects Building', async () => {
    await page.goto('/list?status=Workbench');
    await expect(page.getByRole('tab', { name: 'Building' })).toHaveAttribute('aria-selected', 'true');
  });

  await test.step('URL params round-trip on reload', async () => {
    await page.goto('/list?status=Planning&sort=target&season=Halloween&stale=show');
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Planning' })).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/sort=target/);
    await expect(page).toHaveURL(/stale=show/);
  });

  await test.step('390px shows cards, not the table', async () => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`/list?search=${encodeURIComponent(title)}`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('idea-card').first()).toBeVisible();
    await expect(page.getByRole('grid', { name: 'Ideas' })).toBeHidden();
    await page.getByTestId('idea-card').first().click();
    await expect(page).toHaveURL(/\/IDEA-|\/[^/]+$/);
  });
});
