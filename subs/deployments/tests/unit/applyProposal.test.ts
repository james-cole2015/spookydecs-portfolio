/**
 * L1 — proposal apply executor (#639): ordering, per-row results, stop-on-error.
 *
 *   npx vitest run --dir subs/deployments/tests/unit
 */
import { describe, it, expect } from 'vitest';
import { applyProposal, orderRows, type ApplyApi } from '../../src/lib/applyProposal';
import type { ProposalRow } from '../../src/lib/proposal';

const row = (r: Partial<ProposalRow> & Pick<ProposalRow, 'row_id' | 'op'>): ProposalRow => ({
  destructive: false,
  valid: true,
  problems: [],
  warnings: [],
  ...r,
});

function fakeApi(failOn?: string) {
  const calls: string[] = [];
  const mk = (name: string, ret: unknown = {}) => async (..._a: unknown[]) => {
    calls.push(name);
    if (name === failOn) throw new Error(`${name} rejected`);
    return ret;
  };
  const api: ApplyApi = {
    createPlacement: mk('createPlacement', undefined),
    createConnection: mk('createConnection', { data: { connection_id: 'new-conn' } }),
    updateConnection: mk('updateConnection'),
    removeConnection: mk('removeConnection'),
    updatePlacement: mk('updatePlacement'),
  };
  return { api, calls };
}

const rows: ProposalRow[] = [
  row({ row_id: 'r1', op: 'undeclare', item_id: 'X', destructive: true, target_ref: { placement_id: 'p9' } }),
  row({ row_id: 'r2', op: 'illuminate', item_id: 'SPOT', illuminates: ['G'] }),
  row({ row_id: 'r5', op: 'declare', item_id: 'SPOT' }),
  row({ row_id: 'r3', op: 'connect', from_item_id: 'CORD', from_port: 'Female_1', to_item_id: 'SPOT', to_port: 'Power_Inlet' }),
  row({ row_id: 'r4', op: 'declare', item_id: 'G' }),
];

describe('applyProposal', () => {
  it('orders declare -> connect -> illuminate -> removals', () => {
    expect(orderRows(rows).map((r) => r.op)).toEqual(['declare', 'declare', 'connect', 'illuminate', 'undeclare']);
  });

  it('runs in order; a light declared in the same run is illuminated through the placement the declare made', async () => {
    const { api, calls } = fakeApi();
    const bodies: Array<[string, unknown]> = [];
    api.createPlacement = async (_d, b: any) => ({ data: { placement_id: `new-${b.item_id}` } });
    api.updatePlacement = async (_d, pid, b) => void bodies.push([pid, b]);
    api.updateConnection = async () => void calls.push('updateConnection');
    const res = await applyProposal({ api, deploymentId: 'D', zone: 'FY', rows });
    expect(calls).toEqual(['createConnection']); // overridden fakes record only the connect here
    expect(bodies).toEqual([['new-SPOT', { illuminates: ['G'] }], ['p9', { removal_reason: 'Removed from deployment' }]]);
    expect(Object.values(res).every((r) => r.status === 'ok')).toBe(true);
  });

  it('never sends illuminates on a connection and never calls the connection illuminates mode', async () => {
    const sent: any[] = [];
    const { api } = fakeApi();
    api.createConnection = async (_d, b) => void sent.push(b);
    let connectionPatched = false;
    api.updateConnection = async () => void (connectionPatched = true);
    await applyProposal({ api, deploymentId: 'D', zone: 'FY', rows: rows.filter((r) => r.op === 'connect') });
    expect(sent[0]).not.toHaveProperty('illuminates');
    expect(connectionPatched).toBe(false);
  });

  it('stops on the first error and marks the rest skipped', async () => {
    const { api, calls } = fakeApi('createConnection');
    const seen: string[] = [];
    const res = await applyProposal({ api, deploymentId: 'D', zone: 'FY', rows, onResult: (id, r) => seen.push(`${id}:${r.status}`) });
    expect(calls).toEqual(['createPlacement', 'createPlacement', 'createConnection']);
    expect(res.r4.status).toBe('ok');
    expect(res.r5.status).toBe('ok');
    expect(res.r3).toEqual({ status: 'error', error: 'createConnection rejected' });
    expect(res.r2.status).toBe('skipped');
    expect(res.r1.status).toBe('skipped');
    expect(seen[0]).toBe('r5:running');
  });

  it('merges illuminates with the existing list', async () => {
    const bodies: unknown[] = [];
    const { api } = fakeApi();
    api.updatePlacement = async (_d, _p, b) => void bodies.push(b);
    await applyProposal({
      api, deploymentId: 'D', zone: 'FY',
      rows: [row({ row_id: 'r1', op: 'illuminate', item_id: 'SPOT', illuminates: ['G'], target_ref: { placement_id: 'p1' } })],
      existingIlluminates: (light) => (light === 'SPOT' ? ['OLD'] : []),
    });
    expect(bodies).toEqual([{ illuminates: ['OLD', 'G'] }]); // the replace write carries the effective list
  });

  it('an illuminate row for a light that is not declared errors that row', async () => {
    const { api, calls } = fakeApi();
    const res = await applyProposal({ api, deploymentId: 'D', zone: 'FY', rows: [row({ row_id: 'r1', op: 'illuminate', item_id: 'SPOT', illuminates: ['G'] })] });
    expect(res.r1.status).toBe('error');
    expect(calls).toEqual([]);
  });

  it('a missing target_ref errors that row rather than calling the API', async () => {
    const { api, calls } = fakeApi();
    const res = await applyProposal({ api, deploymentId: 'D', zone: 'FY', rows: [row({ row_id: 'r1', op: 'disconnect', destructive: true })] });
    expect(res.r1.status).toBe('error');
    expect(calls).toEqual([]);
  });
});
