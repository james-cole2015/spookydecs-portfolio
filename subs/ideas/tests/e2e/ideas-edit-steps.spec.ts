import { test, expect, SEASON, YEAR, TEST_TODAY, LONG_DESC, putIdeaV2, getIdeaV2, unwrapIdea } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// #926 edit page, steps editor: reorder, remove (with the dependency-cleanup rule) and a Building-stage save.
// Seeds are created through the API with a ZZTEST-926- title (schema=2) and removed in a finally block.
// No model-backed route is touched: the edit page only calls them from the description / steps / Igor buttons,
// none of which these tests press.

const hex = (n: number) => n.toString(16).padStart(32, '0'); // client-generated 32-hex step_id (X1)
const sid = { a: hex(0xa1), b: hex(0xb2), c: hex(0xc3) };

const zzTitle = (label: string) => `ZZTEST-926-${label} ${Date.now()}`;

async function seed(api: any, label: string, extra: Record<string, unknown> = {}) {
  const title = zzTitle(label);
  const res = await api('POST', '/ideas?schema=2', { title, season: SEASON, tags: [], ...extra });
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBeLessThan(300);
  const created = unwrapIdea(res);
  let id: string | undefined = created?.id;
  if (!id) {
    const list = await api('GET', '/ideas?schema=2');
    const d = list.data ?? list.body?.data ?? list.body;
    id = (Array.isArray(d) ? d : d?.ideas || []).find((i: any) => i.title === title)?.id;
  }
  expect(id, 'seeded idea id').toBeTruthy();
  return { id: id as string, title, season: SEASON };
}

/** Only ever deletes the ids this spec created. */
async function cleanup(api: any, ids: string[]) {
  for (const id of ids) await api('DELETE', `/ideas/${encodeURIComponent(id)}/cascade`);
}

const mkSteps = () => [
  { step_id: sid.a, title: 'Alpha', status: 'pending', est_min: 30, location: 'indoor' },
  { step_id: sid.b, title: 'Bravo', status: 'pending', est_min: 30, location: 'indoor', depends_on: [sid.a] },
  { step_id: sid.c, title: 'Charlie', status: 'pending', est_min: 30, location: 'indoor', depends_on: [sid.a, sid.b] },
];

const titlesInUi = async (page: any) => {
  const n = await page.getByTestId('step-row').count();
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(await page.getByLabel(`Step ${i + 1} title`).inputValue());
  return out;
};

test('edit page: reorder steps with move up / down; the saved order and step_ids persist', async ({ page, ideas }) => {
  const { api } = ideas;
  const ids: string[] = [];
  try {
    const idea = await seed(api, 'Reorder', { description: 'reorder spec', build_instructions: mkSteps() });
    ids.push(idea.id);

    const puts: any[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PUT' && /\/ideas/.test(r.url())) puts.push(r.postDataJSON());
    });

    await page.goto(`/${idea.id}/edit`);
    await expect(page.getByTestId('step-row')).toHaveCount(3);
    expect(await titlesInUi(page)).toEqual(['Alpha', 'Bravo', 'Charlie']);

    const row = (i: number) => page.getByTestId('step-row').nth(i);
    // Edge rows cannot move off the ends.
    await expect(row(0).getByRole('button', { name: 'Move up' })).toBeDisabled();
    await expect(row(2).getByRole('button', { name: 'Move down' })).toBeDisabled();

    await test.step('move down then move up', async () => {
      await row(0).getByRole('button', { name: 'Move down' }).click(); // Bravo, Alpha, Charlie
      expect(await titlesInUi(page)).toEqual(['Bravo', 'Alpha', 'Charlie']);
      await row(2).getByRole('button', { name: 'Move up' }).click(); // Bravo, Charlie, Alpha
      expect(await titlesInUi(page)).toEqual(['Bravo', 'Charlie', 'Alpha']);
      await expect(page.getByTestId('dirty-state')).toHaveText('Unsaved changes');
    });

    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');

    await test.step('saved order and ids', async () => {
      const body = puts[puts.length - 1];
      expect(body.build_instructions.map((s: any) => s.title)).toEqual(['Bravo', 'Charlie', 'Alpha']);
      const item = await getIdeaV2(api, idea.id);
      expect(item.build_instructions.map((s: any) => s.title)).toEqual(['Bravo', 'Charlie', 'Alpha']);
      expect(item.build_instructions.map((s: any) => s.step_id)).toEqual([sid.b, sid.c, sid.a]);
      // Reordering must not touch dependencies.
      expect(item.build_instructions[1].depends_on).toEqual([sid.a, sid.b]);
    });

    await test.step('survives a reload', async () => {
      await page.reload();
      await expect(page.getByTestId('step-row')).toHaveCount(3);
      expect(await titlesInUi(page)).toEqual(['Bravo', 'Charlie', 'Alpha']);
    });
  } finally {
    await cleanup(api, ids);
  }
});

test('edit page: removing a step other steps depend on drops those references (steps and materials) and saves', async ({ page, ideas }) => {
  const { api } = ideas;
  const ids: string[] = [];
  try {
    const idea = await seed(api, 'Remove', {
      description: 'remove spec',
      build_instructions: mkSteps(),
      materials: [
        { name: 'Foam', status: 'have', needed_for: [sid.a, sid.c] },
        { name: 'Paint', status: 'to_buy', needed_for: [sid.b] },
      ],
    });
    ids.push(idea.id);

    await page.goto(`/${idea.id}/edit`);
    await expect(page.getByTestId('step-row')).toHaveCount(3);

    // Alpha is depended on by Bravo and Charlie, and is a material's needed_for. The editor does not block
    // the delete; it strips the dangling references (draft.dropStepRefs) so the save is valid.
    await page.getByTestId('step-row').nth(0).getByRole('button', { name: 'Delete step' }).click();
    await expect(page.getByTestId('step-row')).toHaveCount(2);
    expect(await titlesInUi(page)).toEqual(['Bravo', 'Charlie']);
    await expect(page.getByTestId('dirty-state')).toHaveText('Unsaved changes');

    const putPromise = page.waitForRequest((r) => r.method() === 'PUT' && /\/ideas/.test(r.url()));
    await page.getByTestId('edit-save').click();
    const sent = (await putPromise).postDataJSON();
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
    await expect(page.getByTestId('edit-error')).toHaveCount(0);
    await expect(page.getByTestId('edit-reasons')).toHaveCount(0);

    await test.step('PUT body carries no dangling reference', async () => {
      const dump = JSON.stringify(sent.build_instructions) + JSON.stringify(sent.materials);
      expect(dump).not.toContain(sid.a);
    });

    await test.step('saved record', async () => {
      const item = await getIdeaV2(api, idea.id);
      const steps = item.build_instructions;
      expect(steps.map((s: any) => s.step_id)).toEqual([sid.b, sid.c]);
      expect(steps[0].depends_on ?? []).toEqual([]);
      expect(steps[1].depends_on).toEqual([sid.b]);
      const foam = item.materials.find((m: any) => m.name === 'Foam');
      const paint = item.materials.find((m: any) => m.name === 'Paint');
      expect(foam.needed_for ?? []).toEqual([sid.c]);
      expect(foam.status).toBe('have');
      expect(paint.needed_for).toEqual([sid.b]);
      expect(paint.status).toBe('to_buy');
    });
  } finally {
    await cleanup(api, ids);
  }
});

test('edit page: a Building idea saves its edits without moving stage, keeps a step the assistant finished, and sends no status or override', async ({ page, ideas }) => {
  const { api } = ideas;
  const ids: string[] = [];
  try {
    const idea = await seed(api, 'Building', {
      description: LONG_DESC,
      description_check: { what: true, size: true, look: true },
      target_year: YEAR,
      materials_none: true,
      build_instructions: mkSteps(),
    });
    ids.push(idea.id);
    // Idea -> Planning -> override (its own PUT, after the final steps) -> Building. In-season via the dev-only clock.
    const toPlanning = await putIdeaV2(api, idea, { status: 'Planning', target_year: YEAR, _test_today: TEST_TODAY });
    expect(toPlanning.status, JSON.stringify(toPlanning.body).slice(0, 300)).toBeLessThan(300);
    const att = await putIdeaV2(api, idea, { steps_attested: true, _test_today: TEST_TODAY });
    expect(att.status, JSON.stringify(att.body).slice(0, 300)).toBeLessThan(300);
    const toBuilding = await putIdeaV2(api, idea, { status: 'Building', _test_today: TEST_TODAY });
    expect(toBuilding.status, `Building move -> ${JSON.stringify(toBuilding.body).slice(0, 300)} (is dev over the bench cap?)`).toBeLessThan(300);
    expect((await getIdeaV2(api, idea.id)).status).toBe('Building');

    const puts: any[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PUT' && /\/ideas/.test(r.url())) puts.push(r.postDataJSON());
    });

    await page.goto(`/${idea.id}/edit`);
    await expect(page.getByTestId('step-row')).toHaveCount(3);

    // The assistant finishes step 1 while this tab is open (stale tab, UC5.3).
    const live = await getIdeaV2(api, idea.id);
    const finished = live.build_instructions.map((s: any, i: number) =>
      i === 0 ? { ...s, status: 'done', completed_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') } : s,
    );
    const mark = await putIdeaV2(api, idea, { build_instructions: finished, system_write: true });
    expect(mark.status, JSON.stringify(mark.body).slice(0, 300)).toBeLessThan(300);
    expect((await getIdeaV2(api, idea.id)).build_instructions[0].status).toBe('done');

    // Stale tab, disjoint edit (notes only): the 409 STALE_WRITE is merged and re-applied on the fresh copy, so no
    // conflict banner shows and the assistant's finished step survives. (Editing the steps themselves while the
    // assistant changed them is the designed conflict path: "Your edits are kept ... Reload / Keep mine".)
    await page.getByLabel('Notes').fill('building-stage note');
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
    await expect(page.getByTestId('edit-conflict')).toHaveCount(0);
    await expect(page.getByTestId('edit-reasons')).toHaveCount(0);
    await expect(page.getByLabel('Step 3 title')).toHaveValue('Charlie');

    await test.step('after the merge the finished step is still done', async () => {
      const item = await getIdeaV2(api, idea.id);
      expect(item.status).toBe('Building');
      expect(item.notes).toBe('building-stage note');
      expect(item.build_instructions[0].status).toBe('done');
    });

    // The toasts sit over the Save button and do not time out here; close them before the second save.
    for (const close of await page.getByRole('button', { name: 'closeButton' }).all()) await close.click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    // Now a step edit on the adopted copy: no status in the body, version token sent, still Building.
    await page.getByLabel('Step 3 title').fill('Charlie renamed');
    await page.getByTestId('edit-save').click();
    await expect(page.getByTestId('dirty-state')).toHaveText('All changes saved');
    await expect(page.getByTestId('edit-reasons')).toHaveCount(0);

    await test.step('request: no stage move, no override, version token sent', async () => {
      const body = puts[puts.length - 1];
      expect(body).not.toHaveProperty('status');
      expect(body).not.toHaveProperty('steps_attested');
      expect(body).toHaveProperty('expected_updated_at');
    });

    await test.step('saved record: still Building, finished step kept, ids preserved', async () => {
      const item = await getIdeaV2(api, idea.id);
      expect(item.status).toBe('Building');
      const steps = item.build_instructions;
      expect(steps.map((s: any) => s.title)).toEqual(['Alpha', 'Bravo', 'Charlie renamed']);
      expect(steps[0].status).toBe('done');
      expect(steps.map((s: any) => s.step_id)).toEqual([sid.a, sid.b, sid.c]);
    });
  } finally {
    await cleanup(api, ids);
  }
});
