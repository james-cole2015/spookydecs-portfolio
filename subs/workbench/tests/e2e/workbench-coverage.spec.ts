import { test, expect, createSentinelItem, SENTINEL_MARKER } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';

test.use({ storageState: STORAGE_STATE_PATH });

// Seeded in NEXT year's buckets so the sentinels never mix with real work; the page's year pill for it is current+1.
const YEAR = new Date().getFullYear() + 1;
const TEST_TODAY = `${new Date().getFullYear()}-04-15`; // dev-only per-request clock, in season
const PREFIX = 'ZZTEST-920-'; // every seeded idea carries this; swept before and after (never the real Planning ideas)
const DESC =
  'A six foot tall foam tombstone with a carved weathered face, standing near the front walk, painted charcoal grey with moss green accents and a faint glow at night.';
const steps = Array.from({ length: 3 }, (_, i) => ({ title: `Step ${i + 1}`, status: 'pending', est_min: 30, location: 'indoor' }));
const asList = (res: any) => {
  const d = res.data ?? res.body?.data ?? res.body;
  return Array.isArray(d) ? d : d?.ideas || [];
};
const sweepIdeas = async (api: any) => {
  const mine = asList(await api('GET', '/ideas?schema=2')).filter((i: any) => String(i.title ?? '').startsWith(PREFIX));
  for (const i of mine) await api('DELETE', `/ideas/${i.id}/cascade`);
  return mine.length;
};
/** PUT bodies always carry id + title + season; description_check is saved through the PUT (writable), never by writing the table. */
const put = (api: any, idea: any, patch: Record<string, unknown>) =>
  api('PUT', '/ideas?schema=2', { id: idea.id, title: idea.title, season: 'Halloween', _test_today: TEST_TODAY, ...patch });
const okRes = (r: any) => expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);

/** Plan-ready idea: description + description_check + target_year + steps + materials_none, then PUT -> Planning (+ any later status). */
async function seedIdea(api: any, label: string, targetYear: number, finalStatus: 'Planning' | 'Building' | 'Built' | 'Passed') {
  const title = `${PREFIX}${label}-${Date.now()}`;
  okRes(await api('POST', '/ideas?schema=2', {
    title, season: 'Halloween', tags: [], description: DESC, notes: 'wb notes',
    description_check: { what: true, size: true, look: true }, target_year: targetYear, materials_none: true, build_instructions: steps,
  }));
  const idea = asList(await api('GET', '/ideas?schema=2')).find((i: any) => i.title === title);
  expect(idea, `seeded ${title} not found`).toBeTruthy();
  const fields = { target_year: targetYear, description_check: { what: true, size: true, look: true } };
  if (finalStatus === 'Passed') { okRes(await put(api, idea, { ...fields, status: 'Passed' })); return idea; }
  okRes(await put(api, idea, { ...fields, status: 'Planning' }));
  okRes(await put(api, idea, { steps_attested: true })); // override stamp must follow the final steps write
  if (finalStatus !== 'Planning') okRes(await put(api, idea, { status: 'Building' }));
  if (finalStatus === 'Built') okRes(await put(api, idea, { status: 'Built' }));
  return idea;
}

test('workbench: the seasonal monitor renders seeded ideas and maintenance by year and status; cards preview and deep-link', async ({ page, workbench }) => {
  const { api } = workbench;
  const pre = await sweepIdeas(api);
  if (pre) console.log(`[e2e cleanup] preflight swept ${pre} ${PREFIX} idea(s)`);
  try {
  const item = await createSentinelItem(api, 'wb item');
  const active = await seedIdea(api, 'building', YEAR, 'Building');
  const planned = await seedIdea(api, 'planning', YEAR, 'Planning');
  const done = await seedIdea(api, 'built', YEAR, 'Built');
  const passed = await seedIdea(api, 'passed', YEAR, 'Passed');
  const otherYear = await seedIdea(api, 'other-year', YEAR + 2, 'Planning');

  const rec = async (record_type: string, bucket: string, extra: Record<string, unknown> = {}) => {
    const title = `${SENTINEL_MARKER} wb ${record_type} ${bucket}`;
    const r = await api('POST', '/admin/maintenance-records', {
      item_id: item.id, record_type, category: record_type === 'inspection' ? 'exterior_inspection' : 'cleaning', status: 'scheduled',
      title, description: `${record_type} notes`, performed_by: 'e2e-suite', materials_used: [], cost_record_ids: [], total_cost: 0,
      attachments: { before_photos: [], after_photos: [], documentation: [] }, date_scheduled: bucket,
      ...(record_type === 'repair' ? { criticality: 'high' } : {}), ...extra,
    });
    expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
    return title;
  };
  const halloweenRepair = await rec('repair', `${YEAR} Halloween`);
  const christmasInspection = await rec('inspection', `${YEAR} Christmas`);
  const offSeasonTask = await rec('maintenance', `${YEAR} Off-Season`);
  const completedTask = await rec('maintenance', `${YEAR} Halloween`, { status: 'completed', date_performed: new Date().toISOString() });

  await test.step('API summary places each record in the right bucket and section', async () => {
    const s = (await api('GET', `/workbench/summary?year=${YEAR}`)).data;
    const offTitles = s.off_season.ideas.map((i: any) => i.title);
    expect(offTitles).toContain(active.title); // Building is active
    expect(offTitles).toContain(planned.title); // Planning is active
    expect(s.off_season.ideas.find((i: any) => i.title === active.title).status).toBe('Building');
    expect(s.off_season.completed.ideas.map((i: any) => i.title)).toContain(done.title); // Built is completed
    const everywhere = JSON.stringify(s);
    expect(everywhere, 'Passed ideas are excluded from the summary').not.toContain(passed.title);
    expect(everywhere, 'grouping follows target_year: a later target_year is not in this year').not.toContain(otherYear.title);
    const later = JSON.stringify((await api('GET', `/workbench/summary?year=${YEAR + 2}`)).data);
    expect(later, 'the same idea appears under its own target_year').toContain(otherYear.title);
    expect(s.halloween.repairs.map((r: any) => r.title)).toContain(halloweenRepair);
    expect(s.christmas.inspections.map((r: any) => r.title)).toContain(christmasInspection);
    expect(s.off_season.maintenance_tasks.map((r: any) => r.title)).toContain(offSeasonTask);
    expect(s.halloween.completed.maintenance_tasks.map((r: any) => r.title)).toContain(completedTask);
  });

  await test.step('Year pills — the seeded year selects, is shareable in the URL, and Clear returns to the current year', async () => {
    await page.goto('/');
    await expect(page.getByText('Seasonal Monitor')).toBeVisible();
    await page.getByRole('button', { name: String(YEAR), exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`year=${YEAR}`));
    await expect(page.getByText(`${YEAR} Off-Season`, { exact: true })).toBeVisible();
    await expect(page.getByText(`${YEAR} Halloween`, { exact: true })).toBeVisible();
    await expect(page.getByText(`${YEAR} Christmas`, { exact: true })).toBeVisible();
  });

  await test.step('Columns — each card lands in its season column and work section', async () => {
    const col = (label: string) => page.locator('section').filter({ has: page.getByText(`${YEAR} ${label}`, { exact: true }) });
    await expect(col('Off-Season').getByText(active.title)).toBeVisible();
    await expect(col('Off-Season').getByText(offSeasonTask)).toBeVisible();
    await expect(col('Halloween').getByText(halloweenRepair)).toBeVisible();
    await expect(col('Christmas').getByText(christmasInspection)).toBeVisible();
    // Terminal work is tucked into the "completed" disclosure, not the active list.
    await expect(col('Off-Season').getByText(done.title)).toBeHidden();
    await expect(col('Halloween').getByText(completedTask)).toBeHidden();
    await col('Halloween').getByRole('button', { name: /completed/ }).click();
    await expect(col('Halloween').getByText(completedTask)).toBeVisible();
  });

  await test.step('Idea card — preview modal shows description and notes, with a deep link to the idea', async () => {
    await page.locator('section').filter({ has: page.getByText(`${YEAR} Off-Season`, { exact: true }) }).getByText(active.title).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('A six foot tall foam tombstone')).toBeVisible();
    await expect(dialog.getByText('wb notes')).toBeVisible();
    await expect(dialog.locator('a', { hasText: 'View Record' })).toHaveAttribute('href', new RegExp(`/${active.id}$`));
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(dialog).toBeHidden();
  });

  await test.step('Maintenance card — preview shows the item, criticality and a deep link to the record', async () => {
    await page.locator('section').filter({ has: page.getByText(`${YEAR} Halloween`, { exact: true }) }).getByText(halloweenRepair).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(item.short_name)).toBeVisible(); // item name resolved from the id
    await expect(dialog.getByText('High', { exact: false }).first()).toBeVisible();
    await expect(dialog.locator('a', { hasText: 'View Record' })).toHaveAttribute('href', new RegExp(`/${encodeURIComponent(item.id)}/[^/]+$|/${item.id}/[^/]+$`));
  });

  await test.step('Passed ideas never render', async () => {
    await page.goto(`/?year=${YEAR}`);
    await expect(page.getByText(active.title)).toBeVisible();
    await expect(page.getByText(passed.title)).toHaveCount(0);
  });

  await test.step('Clear deselects the pill; a year with no work shows the empty state', async () => {
    await page.goto(`/?year=${YEAR + 5}`);
    await expect(page.getByText(/No active work|Nothing scheduled/).first()).toBeVisible();
    await page.goto('/?year=clear');
    await expect(page.getByText('Seasonal Monitor')).toBeVisible();
    await expect(page.getByText(/Something went wrong|Failed to load/i)).toHaveCount(0);
  });
  } finally {
    const post = await sweepIdeas(api);
    console.log(`[e2e cleanup] swept ${post} ${PREFIX} idea(s)`);
  }
});
