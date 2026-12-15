import { test as base } from '@playwright/test';
import {
  makeApiClient,
  deleteSentinel,
  createLedger,
  sentinelDeploymentId,
  archiveActiveDeployments,
  restoreDeploymentStatuses,
} from '../shared/sentinel.mjs';
import { fetchIdToken } from '../../../_e2e/shared/auth.mjs';
import { loadEnvLocal } from '../../../_e2e/shared/env.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

// Christmas, not Halloween: dev's Halloween totes are all Staged in the real DEP-HAL-2026
// (copied from prod), so a Halloween sentinel finds nothing to stage (#645).
export const SEASON = 'Christmas';
export const STAGE = 'dev';

type DeploymentFixture = {
  deploymentId: string;
  api: ReturnType<typeof makeApiClient>;
  /** The spec calls rememberTote/rememberItem as it discovers what it's about to
   *  mutate via the browser, exactly like lifecycle.e2e.mjs's phases do before
   *  each stage/connect/place — cleanup can only restore what was remembered. */
  ledger: ReturnType<typeof createLedger>;
};

/**
 * Fixture setup/cleanup (#554 AC4), reusing the exact sentinel restore/delete logic
 * from the API pre-season gate (tests/preseason/lifecycle.e2e.mjs, tests/shared/
 * sentinel.mjs) rather than re-deriving it for the browser-driven flow.
 *
 * Unlike the API gate, this fixture does NOT create the sentinel deployment itself —
 * the spec drives BuilderPage's create form through the browser (AC3's first phase,
 * the one step the API gate can't observe rendering correctly). Pre-creating it here
 * would make BuilderPage's own "redirect to zones if a deployment already exists"
 * effect fire before the form ever renders. The fixture only computes the
 * deterministic sentinel id, clears any leftover sentinel before the run (preflight,
 * mirrors lifecycle.e2e.mjs phase 0), and restores/deletes whatever the spec created
 * afterward — including when the test throws, since Playwright always runs fixture
 * teardown.
 */
export const test = base.extend<{ deployment: DeploymentFixture }>({
  deployment: [
    async ({}, use) => {
      const fileEnv = loadEnvLocal();
      const token = await fetchIdToken({
        username: process.env.COGNITO_USERNAME || fileEnv.COGNITO_USERNAME,
        password: process.env.COGNITO_PASSWORD || fileEnv.COGNITO_PASSWORD,
      });
      const api = makeApiClient({ token, stage: STAGE });
      const deploymentId = sentinelDeploymentId(SEASON);
      const ledger = createLedger();

      await deleteSentinel(api, deploymentId, STAGE); // preflight — no-ops (404) if none exists

      // BuilderPage won't show the create form while any other deployment is active (#645).
      const archived = await archiveActiveDeployments(api, STAGE, deploymentId);
      if (archived.length) console.log(`[e2e setup] temporarily archived: ${archived.map((a) => a.id).join(', ')}`);

      await use({ deploymentId, api, ledger });

      const unrestored = restoreDeploymentStatuses(archived, STAGE);
      if (unrestored.length) console.warn(`[e2e cleanup] status restore FAILED for: ${unrestored.join(', ')}`);

      // Teardown always runs, even if the test above threw (AC4 — verified deliberately
      // per docs-spookydecs/sub_tests/deployments.md's e2e section).
      const { restored, total, failed } = await ledger.restoreAll(api, STAGE);
      if (failed.length) {
        console.warn(`[e2e cleanup] restore failed for: ${failed.join(', ')}`);
      } else {
        console.log(`[e2e cleanup] records restored: ${restored}/${total}`);
      }
      const deleted = await deleteSentinel(api, deploymentId, STAGE);
      console.log(`[e2e cleanup] sentinel ${deploymentId}: ${deleted ? 'deleted' : 'DELETE FAILED'}`);
    },
    // Per-test, not per-worker (#833): specs share one sentinel id (DEP-<season>-2030), so a
    // worker-scoped fixture left complete-gate's sentinel in place for the lifecycle spec, whose
    // /builder then redirected to the existing deployment and never showed the Season select.
    { scope: 'test' },
  ],
});

export { expect } from '@playwright/test';
export { sentinelDeploymentId };
