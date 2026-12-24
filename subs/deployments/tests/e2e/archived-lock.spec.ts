import { test, expect, SEASON } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';
import { createSentinelDeployment } from '../shared/sentinel.mjs';

// #753: an archived deployment is immutable (feature deployments-archived, contract A1/A2/A6).
// Drives the sentinel to archived over the API (complete with nothing staged -> teardown start ->
// teardown complete), then asserts the UI lock and the server 409 DEPLOYMENT_LOCKED.
// Fails loudly on any gap; never test.skip (the #724 lesson). The fixture's deleteSentinel cleans up.
test.use({ storageState: STORAGE_STATE_PATH });

test('archived deployment: write flows are locked in the UI and rejected by the API', async ({ page, deployment }) => {
  const { deploymentId, api } = deployment;

  await test.step('Setup — drive the sentinel to archived over the API', async () => {
    await createSentinelDeployment(api, SEASON);
    const complete = await api('POST', `/deployments/${deploymentId}/complete`);
    expect(complete.status, JSON.stringify(complete.body).slice(0, 300)).toBeLessThan(300);
    const start = await api('POST', `/deployments/${deploymentId}/teardown/start`);
    expect(start.status, JSON.stringify(start.body).slice(0, 300)).toBeLessThan(300);
    const done = await api('POST', `/deployments/${deploymentId}/teardown/complete`);
    expect(done.status, JSON.stringify(done.body).slice(0, 300)).toBeLessThan(300);
    const dep = await api('GET', `/deployments/${deploymentId}`);
    expect((dep.data?.metadata ?? dep.data)?.status).toBe('archived');
  });

  await test.step('DeploymentPage — Staging, Review & Complete, Teardown disabled; Items & Photos enabled', async () => {
    await page.goto(`/builder/${deploymentId}`);
    await expect(page.getByTestId('admin-card-items')).toBeEnabled();
    await expect(page.getByTestId('admin-card-staging')).toBeDisabled();
    await expect(page.getByTestId('admin-card-complete')).toBeDisabled();
    await expect(page.getByTestId('admin-card-teardown')).toBeDisabled();
  });

  await test.step('Items & Photos — read-only, no add-photo control', async () => {
    await page.goto(`/builder/${deploymentId}/items`);
    await expect(page.getByTestId('class-chips')).toBeVisible();
    await expect(page.locator('[data-testid^="add-photo-"]')).toHaveCount(0);
  });

  for (const flow of ['staging', 'complete', 'teardown']) {
    await test.step(`Direct URL /${flow} — locked notice, no write action`, async () => {
      await page.goto(`/builder/${deploymentId}/${flow}`);
      await expect(page.getByTestId('locked-flow-notice')).toBeVisible();
      await expect(page.getByTestId('locked-flow-historical')).toBeVisible();
      await expect(page.getByTestId('locked-flow-items')).toBeVisible();
      for (const id of ['complete-trigger', 'teardown-start', 'staging-confirm-tote', 'teardown-complete-trigger']) {
        await expect(page.getByTestId(id)).toHaveCount(0);
      }
    });
  }

  await test.step('API — writes return 409 DEPLOYMENT_LOCKED and change nothing', async () => {
    const writes: [string, string, unknown][] = [
      ['POST', `/deployments/${deploymentId}/stage`, { tote_id: 'TOTE-NONE', item_ids: [] }],
      ['POST', `/deployments/${deploymentId}/placements`, { item_id: 'ITEM-NONE', zone_code: 'FY' }],
      ['POST', `/deployments/${deploymentId}/teardown/item`, { item_id: 'ITEM-NONE' }],
      ['POST', `/deployments/${deploymentId}/complete`, undefined],
      ['POST', `/deployments/${deploymentId}/complete`, { resolutions: [], resolve_only: true }],
      ['PUT', `/deployments/${deploymentId}`, { start_date: '2030-01-01' }],
    ];
    for (const [method, path, body] of writes) {
      const res = await api(method, path, body);
      const label = `${method} ${path}`;
      expect(res.status, `${label}: ${JSON.stringify(res.body).slice(0, 300)}`).toBe(409);
      // The complete handler keeps its pre-#753 'Cannot complete an archived deployment' 409
      // (CompletePage matches that text) with no details.code; every other write carries A2.
      if (!path.endsWith('/complete')) {
        expect(res.body?.details?.code, label).toBe('DEPLOYMENT_LOCKED');
        expect(res.body?.details?.status, label).toBe('archived');
      }
    }
    const dep = await api('GET', `/deployments/${deploymentId}`);
    const meta = dep.data?.metadata ?? dep.data;
    expect(meta?.status).toBe('archived');
    expect(meta?.start_date).not.toBe('2030-01-01');
  });
});
