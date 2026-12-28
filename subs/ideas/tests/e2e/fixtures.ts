import { test as base } from '@playwright/test';
import { makeApiClient, sweepSentinels, sentinelName, findSentinels, SENTINEL_MARKER } from '../shared/sentinel.mjs';
import { fetchIdToken } from '../../../_e2e/shared/auth.mjs';
import { loadEnvLocal } from '../../../_e2e/shared/env.mjs';

export const SEASON = 'Halloween';
export const STAGE = 'dev';

type IdeasFixture = { api: ReturnType<typeof makeApiClient>; marker: string };

/** Marker+sweep around the run (see ../shared/sentinel.mjs); teardown runs even if the test threw. */
export const test = base.extend<{}, { ideas: IdeasFixture }>({
  ideas: [
    async ({}, use) => {
      const fileEnv = loadEnvLocal();
      const token = await fetchIdToken({
        username: process.env.COGNITO_USERNAME || fileEnv.COGNITO_USERNAME,
        password: process.env.COGNITO_PASSWORD || fileEnv.COGNITO_PASSWORD,
      });
      const api = makeApiClient({ token, stage: STAGE });

      const pre = await sweepSentinels(api);
      if (pre) console.log(`[e2e cleanup] preflight swept ${pre} leftover idea(s)`);

      await use({ api, marker: SENTINEL_MARKER });

      const post = await sweepSentinels(api);
      console.log(`[e2e cleanup] swept ${post} idea(s)`);
    },
    { scope: 'worker' },
  ],
});

export { expect } from '@playwright/test';
export { sentinelName, findSentinels };

// ---------------------------------------------------------------------------
// Gate seeds (#943). Planning -> Building now needs >= 3 steps with est_min + location, materials set or none,
// and the steps gate: a current verdict OR the user's override. No test calls the model, so seeds use the override.
// The override (`steps_attested: true`) is stamped ONLY by PUT, bound to the hash of the merged steps, so it must be
// the LAST write to the steps (POST does not stamp it, and a later steps edit makes it `missing`).
// ---------------------------------------------------------------------------
export const YEAR = new Date().getUTCFullYear();
/** In-season clock for the dev-only per-request `_test_today` (D27). */
export const TEST_TODAY = `${YEAR}-04-15`;
export const LONG_DESC =
  'A six foot tall foam tombstone with a carved weathered face, standing near the front walk, painted charcoal grey with moss green accents and a faint glow at night.';

export const unwrapIdea = (res: any) => {
  const d = res.data ?? res.body?.data ?? res.body;
  return d?.item ?? d;
};

export async function getIdeaV2(api: any, id: string) {
  return unwrapIdea(await api('GET', `/ideas/${encodeURIComponent(id)}?schema=2`));
}

/** PUT /ideas requires id + title + season in the body (the UI always sends them). */
export const putIdeaV2 = (api: any, idea: { id: string; title: string; season?: string }, patch: Record<string, unknown>) =>
  api('PUT', '/ideas?schema=2', { id: idea.id, title: idea.title, season: idea.season ?? SEASON, ...patch });

export async function createIdeaV2(api: any, label: string, extra: Record<string, unknown> = {}) {
  const title = sentinelName(label);
  const res = await api('POST', '/ideas?schema=2', { title, season: SEASON, tags: [], ...extra });
  if (res.status >= 300) throw new Error(`POST /ideas -> ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  const list = await api('GET', '/ideas?schema=2');
  const d = list.data ?? list.body?.data ?? list.body;
  const found = (Array.isArray(d) ? d : d?.ideas || []).find((i: any) => i.title === title);
  if (!found) throw new Error('seeded idea not found by title');
  return found;
}

/** n steps; est_min and location only when `withAttrs` (the grouped-gap seed leaves them off, like the real sxe3). */
export const seedSteps = (n: number, withAttrs = true, status = 'pending') =>
  Array.from({ length: n }, (_, i) => ({ title: `Step ${i + 1}`, status, ...(withAttrs ? { est_min: 30, location: 'indoor' } : {}) }));

/**
 * A Planning idea that satisfies every content criterion (>= 3 steps with est_min + location, materials_none, robust
 * description with description_check, target year). `attested` stamps the override with a separate PUT AFTER the final
 * steps and asserts `steps_gate_state === 'ok_override'`. Pass `steps` to control the step list.
 */
export async function seedPlanReadyIdea(
  api: any,
  label: string,
  opts: { steps?: Array<Record<string, unknown>>; attested?: boolean } = {},
) {
  const steps = opts.steps ?? seedSteps(3);
  const idea = await createIdeaV2(api, label, {
    description: LONG_DESC,
    description_check: { what: true, size: true, where: true, look: true },
    target_year: YEAR,
    materials_none: true,
    build_instructions: steps,
  });
  const toPlanning = await putIdeaV2(api, idea, { status: 'Planning', target_year: YEAR, _test_today: TEST_TODAY });
  if (toPlanning.status >= 300) throw new Error(`-> Planning ${toPlanning.status} ${JSON.stringify(toPlanning.body).slice(0, 300)}`);
  if (opts.attested !== false) {
    const att = await putIdeaV2(api, idea, { steps_attested: true, _test_today: TEST_TODAY });
    if (att.status >= 300) throw new Error(`steps_attested ${att.status} ${JSON.stringify(att.body).slice(0, 300)}`);
    const got = await getIdeaV2(api, idea.id);
    if (got.steps_gate_state !== 'ok_override') throw new Error(`override not current: ${got.steps_gate_state}`);
  }
  return idea;
}

/** sxe3-shaped Planning idea: n steps, no est_min and no location on any of them, no steps check. */
export async function seedGroupedGapIdea(api: any, label: string, opts: { steps?: number } = {}) {
  return seedPlanReadyIdea(api, label, { steps: seedSteps(opts.steps ?? 13, false), attested: false });
}
