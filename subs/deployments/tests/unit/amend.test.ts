/** #717 (A3/A4): Amend modal logic against stubbed server responses (route not yet on API Gateway). */
import { describe, it, expect } from 'vitest';
import {
  EMPTY_AMEND_FORM,
  buildAmendBody,
  classifyAmendError,
  femalePortsFor,
  formKey,
  isFormComplete,
  sortAmendments,
  statsRows,
  summarizePlan,
  switchKind,
  toPortsFor,
  type AmendForm,
} from '../../src/lib/amend';
import type { AmendPlan } from '../../src/api/deploymentsApi';

const placement: AmendForm = { ...EMPTY_AMEND_FORM, zone: 'FY', itemId: 'DEC-1', reason: 'never recorded' };
const connection: AmendForm = {
  ...placement, kind: 'connection', fromItemId: 'ACC-1', fromPort: 'Female_3', toPort: 'Power_Inlet', itemId: 'LIT-1',
};
const err = (status: number, code?: string, problems?: any[], message = 'm') =>
  Object.assign(new Error(message), { status, details: code ? { code, problems } : undefined });

describe('form validity and body', () => {
  it('placement needs zone, item and a 5+ char reason', () => {
    expect(isFormComplete(placement)).toBe(true);
    expect(isFormComplete({ ...placement, reason: 'abcd' })).toBe(false);
    expect(isFormComplete({ ...placement, reason: '     ' })).toBe(false);
    expect(isFormComplete({ ...placement, zone: '' })).toBe(false);
    expect(isFormComplete({ ...placement, itemId: null })).toBe(false);
  });
  it('connection also needs from item and both ports', () => {
    expect(isFormComplete(connection)).toBe(true);
    expect(isFormComplete({ ...connection, fromPort: '' })).toBe(false);
    expect(isFormComplete({ ...connection, toPort: '' })).toBe(false);
    expect(isFormComplete({ ...connection, fromItemId: null })).toBe(false);
  });
  it('builds the A3 body; dry_run only when previewing', () => {
    expect(buildAmendBody(placement, true)).toEqual({ kind: 'placement', zone_code: 'FY', item_id: 'DEC-1', reason: 'never recorded', dry_run: true });
    expect(buildAmendBody(connection, false)).toEqual({
      kind: 'connection', zone_code: 'FY', item_id: 'LIT-1', from_item_id: 'ACC-1', from_port: 'Female_3', to_port: 'Power_Inlet', reason: 'never recorded',
    });
  });
  it('any edit changes the key (invalidates the preview); whitespace around reason does not', () => {
    const k = formKey(connection);
    expect(formKey({ ...connection, reason: '  never recorded ' })).toBe(k);
    for (const patch of [{ zone: 'BY' }, { itemId: 'X' }, { fromPort: 'Female_1' }, { toPort: 'Male_1' }, { fromItemId: 'Y' }, { reason: 'other reason' }]) {
      expect(formKey({ ...connection, ...patch })).not.toBe(k);
    }
  });
  it('switching kind clears kind-specific fields but keeps zone and reason', () => {
    expect(switchKind(connection, 'placement')).toEqual({ ...EMPTY_AMEND_FORM, kind: 'placement', zone: 'FY', reason: 'never recorded' });
  });
});

describe('classifyAmendError maps every server outcome to a mockup state', () => {
  it.each(['ALREADY_RECORDED', 'PORT_IN_USE', 'ZONE_CONFLICT'])('409 %s -> problems', (code) => {
    const p = [{ code, message: 'nope', record_id: 'PLACEMENT-1' }];
    expect(classifyAmendError(err(409, code, p))).toEqual({ type: 'problems', problems: p });
  });
  it('400 AMEND_INVALID lists every problem code', () => {
    const codes = ['INVALID_KIND', 'INVALID_ZONE', 'INVALID_ITEM', 'INVALID_REASON', 'INVALID_PORT', 'ZONE_NOT_FOUND', 'ITEM_NOT_FOUND', 'ITEM_RETIRED', 'ILLUMINATES_UNSUPPORTED', 'FROM_ITEM_NOT_IN_DEPLOYMENT'];
    const p = codes.map((c) => ({ code: c, message: c }));
    const out = classifyAmendError(err(400, 'AMEND_INVALID', p));
    expect(out).toEqual({ type: 'problems', problems: p });
  });
  it('falls back to a single problem when details.problems is missing', () => {
    expect(classifyAmendError(err(409, 'PORT_IN_USE', undefined, 'port taken'))).toEqual({
      type: 'problems', problems: [{ code: 'PORT_IN_USE', message: 'port taken' }],
    });
  });
  it('409 CONCURRENT_CHANGE -> conflict (preview again)', () => {
    expect(classifyAmendError(err(409, 'CONCURRENT_CHANGE')).type).toBe('conflict');
  });
  it('409 DEPLOYMENT_LOCKED -> locked', () => {
    expect(classifyAmendError(err(409, 'DEPLOYMENT_LOCKED')).type).toBe('locked');
  });
  it('403 -> forbidden', () => {
    expect(classifyAmendError(err(403)).type).toBe('forbidden');
  });
  it('500 and network errors -> error; unknown 409/400 codes are not shown as problems', () => {
    expect(classifyAmendError(err(500)).type).toBe('error');
    expect(classifyAmendError(new Error('Failed to fetch')).type).toBe('error');
    expect(classifyAmendError(err(409, 'SOMETHING_ELSE')).type).toBe('error');
    expect(classifyAmendError(null).type).toBe('error');
  });
});

const plan = (kind: 'placement' | 'connection'): AmendPlan => ({
  kind,
  zone_code: 'FY',
  record: kind === 'placement'
    ? { deployment_item_id: 'PLACEMENT-b83f10c2e4a7', item_id: 'DEC-1' }
    : { deployment_item_id: 'CONNECTION-5d02e19aa3c0', from_item_id: 'ACC-1', from_port: 'Female_3', to_item_id: 'LIT-1', to_port: 'Power_Inlet' },
  zone_items_add: ['DEC-1'],
  snapshot_items_add: { 'DEC-1': { short_name: 'Giant Ghost', class: 'Decoration', class_type: 'Inflatable', status: 'PreDeployment' } },
  stats_delta: { total_items: 1, by_class: { Decoration: 1 }, by_class_type: { Inflatable: 1 }, by_zone: { FY: 1 } },
  item_deployment_data: { last_deployment_id: 'DEP-HAL-2026' },
});

describe('plan summary', () => {
  it('flattens stats_delta', () => {
    expect(statsRows({ total_items: 1, by_zone: { FY: 1 } })).toEqual([
      { label: 'total_items', value: '+1', tone: 'delta' },
      { label: 'by_zone.FY', value: '+1', tone: 'delta' },
    ]);
    expect(statsRows(undefined)).toEqual([]);
  });
  it('placement preview lists the record, item, stats, snapshot and an unchanged status row', () => {
    const s = summarizePlan(plan('placement'), 'Packed');
    expect(s.map((x) => x.title)).toEqual(['Will record', 'Statistics', 'Snapshot', 'Item record']);
    expect(s[0].rows[0]).toEqual({ label: 'Placement PLACEMENT-b83f10c2e4a7', value: 'FY' });
    expect(s[0].rows[1]).toEqual({ label: 'Giant Ghost', value: 'Decoration · Inflatable' });
    expect(s[2].rows[0].label).toBe('graph_snapshot.placements');
    expect(s[3].rows.at(-1)).toEqual({ label: 'status / storage_data', value: 'unchanged (Packed)', tone: 'keep' });
  });
  it('connection preview shows the link; no snapshot item row when the item was already counted; backfill noted', () => {
    const p = { ...plan('connection'), snapshot_items_add: {}, backfilled: true };
    const s = summarizePlan(p);
    expect(s[0].rows[1]).toEqual({ label: 'ACC-1 Female_3', value: 'to LIT-1 Power_Inlet' });
    expect(s[2].rows.map((r) => r.label)).toEqual(['graph_snapshot.connections', 'graph_snapshot']);
  });
});

describe('ports', () => {
  const ports = { items: [{ item_id: 'ACC-1', total_ports: 6, available_ports: ['Female_1', 'Female_3'] }] };
  it('uses getAvailablePorts free list and marks the rest used', () => {
    expect(femalePortsFor('ACC-1', ports)).toEqual({ free: ['Female_1', 'Female_3'], used: ['Female_2', 'Female_4', 'Female_5', 'Female_6'] });
  });
  it('falls back to the item record female_ends when the item has no connections yet', () => {
    expect(femalePortsFor('NEW', ports, 2)).toEqual({ free: ['Female_1', 'Female_2'], used: [] });
    expect(femalePortsFor('NEW', null, undefined)).toEqual({ free: [], used: [] });
  });
  it('to ports: Male_N plus Power_Inlet', () => {
    expect(toPortsFor({ male_ends: 2, power_inlet: true })).toEqual(['Male_1', 'Male_2', 'Power_Inlet']);
    expect(toPortsFor({ male_ends: 0 })).toEqual([]);
    expect(toPortsFor(null)).toEqual([]);
  });
});

describe('amendment history', () => {
  it('sorts newest first and tolerates empty', () => {
    expect(sortAmendments([{ at: '2026-12-01T00:00:00Z', record_id: 'a' }, { at: '2026-12-23T00:00:00Z', record_id: 'b' }]).map((a) => a.record_id)).toEqual(['b', 'a']);
    expect(sortAmendments(undefined)).toEqual([]);
  });
});
