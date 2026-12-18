import { test, expect, SEASON, LOCATION } from './fixtures';
import { STORAGE_STATE_PATH } from './global-setup';
import { createSentinelItem } from '../../../_e2e/shared/entities.mjs';

test.use({ storageState: STORAGE_STATE_PATH });

const unitsOf = (r: any): any[] => r.data?.storage_units || r.body?.storage_units || [];

// #778: a Self unit exists only for its item, so retiring the item deletes the unit (reverses #706's empty-and-keep).
test('storage self retire: Item.Retired deletes the Self unit; the unit lists its item until then (#778)', async ({ storage }) => {
  const { api, marker } = storage;
  const item = await createSentinelItem(api, marker, 'retire', { singlePacked: true });
  const name = `${marker} Retire ${Date.now()}`;

  const created = await api('POST', '/storage/self', { item_id: item.id, season: SEASON, location: LOCATION, name });
  expect(created.status, JSON.stringify(created.body ?? created.data)).toBeLessThan(300);
  const unitId = unitsOf(await api('GET', '/storage')).find((u) => u.assigned_item_id === item.id)?.id;
  expect(unitId).toBeTruthy();

  await test.step('Empty Self unit lists its assigned item with status and counts it', async () => {
    const list = unitsOf(await api('GET', '/storage')).find((u) => u.id === unitId);
    expect(list).toMatchObject({ status: 'Empty', contents_count: 1 });
    const detail = (await api('GET', `/storage/${unitId}`)).data?.storage_unit;
    expect(detail.contents_details.map((c: any) => c.id)).toEqual([item.id]);
    expect(detail.contents_details[0].status).toBeTruthy();
  });

  await test.step('Retire the item: the Self unit is deleted by the storage consumer', async () => {
    const res = await api('POST', `/items/${item.id}/retire`, { reason: 'beyond_repair', notes: 'e2e sentinel' });
    expect(res.status, JSON.stringify(res.body ?? res.data)).toBeLessThan(300);
    await expect
      .poll(async () => (await api('GET', `/storage/${unitId}`)).status, { timeout: 45_000, intervals: [1000, 2000, 3000] })
      .toBe(404);
  });
});
