import { describe, it, expect, vi } from 'vitest';
import {
  filterActiveDeployments,
  interpretStageResponse,
  deploymentsStagingUrl,
  resolveDeploymentsOrigin,
  decidePackModeForCreate,
  lookupActiveDeployments,
  NO_DEPLOYMENT_SELF_PACK_LOCATION,
  NO_DEPLOYMENT_SELF_PACK_NOTE,
} from '../../../../packages/ui/src/lib/deploymentIntake';

const dep = (deployment_id: string, season: string, status: string) => ({ deployment_id, season, status });

describe('filterActiveDeployments (#694 C4)', () => {
  const all = [
    dep('H1', 'Halloween', 'pre-deployment'),
    dep('C1', 'Christmas', 'active_setup'),
    dep('H0', 'Halloween', 'completed'),
    dep('H2', 'Halloween', 'deployed'),
  ];
  it('keeps only pre-deployment / active_setup', () => {
    expect(filterActiveDeployments(all, 'Halloween').map((d) => d.deployment_id)).toEqual(['H1']);
  });
  it('is season-aware', () => {
    expect(filterActiveDeployments(all, 'Christmas').map((d) => d.deployment_id)).toEqual(['C1']);
  });
  it('Shared items see every active deployment', () => {
    expect(filterActiveDeployments(all, 'Shared').map((d) => d.deployment_id)).toEqual(['H1', 'C1']);
  });
  it('returns none when nothing is active', () => {
    expect(filterActiveDeployments([dep('X', 'Halloween', 'completed')], 'Shared')).toEqual([]);
  });
  it('tolerates legacy lowercase seasons', () => {
    expect(filterActiveDeployments([dep('L', 'halloween', 'active_setup')], 'Halloween')).toHaveLength(1);
  });
});

describe('interpretStageResponse', () => {
  it('reads staged and failed lists from a 200 partial failure', () => {
    const r = interpretStageResponse(['a', 'b'], {
      items_staged: ['a'],
      items_staged_count: 1,
      items_failed_count: 1,
      items_failed: [{ item_id: 'b', error: 'nope' }],
    });
    expect(r.staged).toEqual(['a']);
    expect(r.failed).toEqual([{ item_id: 'b', error: 'nope' }]);
  });
  it('treats a full success as no failures', () => {
    const r = interpretStageResponse(['a'], { items_staged: ['a'], items_staged_count: 1, items_failed_count: 0 });
    expect(r.failed).toEqual([]);
  });
  it('does not drop ids missing from both lists', () => {
    const r = interpretStageResponse(['a', 'b'], { items_staged: ['a'] });
    expect(r.failed.map((f) => f.item_id)).toEqual(['b']);
  });
  it('handles an empty/missing body', () => {
    expect(interpretStageResponse(['a'], undefined).failed).toHaveLength(1);
  });
});

describe('deployments origin helpers', () => {
  it('builds the staging URL, or the list when there is no single target', () => {
    expect(deploymentsStagingUrl('https://d.example.com/', 'DEP-1')).toBe('https://d.example.com/builder/DEP-1/staging');
    expect(deploymentsStagingUrl('https://d.example.com')).toBe('https://d.example.com/builder');
  });
  it('resolves DEPLOY_ADMIN', () => {
    expect(resolveDeploymentsOrigin({ DEPLOY_ADMIN: 'https://d.example.com/' })).toBe('https://d.example.com');
    expect(resolveDeploymentsOrigin({})).toBe('');
  });
});

describe('decidePackModeForCreate (#694 amendment)', () => {
  const none = { deployments: [], error: null };
  const active = { deployments: [dep('H1', 'Halloween', 'active_setup')], error: null };
  it('none active + tote -> self-packed single in Other', () => {
    expect(decidePackModeForCreate({ packMode: 'tote', lookup: none })).toEqual({
      selfPacked: true,
      packMode: 'single',
      toteLocation: 'Other',
    });
    expect(NO_DEPLOYMENT_SELF_PACK_LOCATION).toBe('Other');
  });
  it('none active + explicit single / oversized -> unchanged', () => {
    expect(decidePackModeForCreate({ packMode: 'single', lookup: none })).toEqual({ selfPacked: false, packMode: 'single' });
    expect(decidePackModeForCreate({ packMode: 'oversized', lookup: none })).toEqual({ selfPacked: false, packMode: 'oversized' });
  });
  it('none active + tote with explicit tote id/location -> unchanged', () => {
    expect(decidePackModeForCreate({ packMode: 'tote', lookup: none, hasExplicitPlacement: true }).selfPacked).toBe(false);
  });
  it('active deployment -> unchanged', () => {
    expect(decidePackModeForCreate({ packMode: 'tote', lookup: active })).toEqual({ selfPacked: false, packMode: 'tote' });
  });
  it('lookup error or unresolved -> fail open (unchanged)', () => {
    expect(decidePackModeForCreate({ packMode: 'tote', lookup: { deployments: [], error: 'HTTP 500' } }).selfPacked).toBe(false);
    expect(decidePackModeForCreate({ packMode: 'tote', lookup: null }).selfPacked).toBe(false);
  });
  it('note copy is the approved string', () => {
    expect(NO_DEPLOYMENT_SELF_PACK_NOTE).toBe(
      'No active deployment: this item will be created as a self-packed unit in location Other. Update its location in Storage.',
    );
  });
});

describe('lookupActiveDeployments (#694 amendment)', () => {
  const mk = (res: unknown) => vi.fn().mockResolvedValue(res) as unknown as typeof fetch;
  it('filters by season/status', async () => {
    const f = mk({ ok: true, json: async () => ({ data: [dep('H1', 'Halloween', 'active_setup'), dep('C1', 'Christmas', 'completed')] }) });
    const r = await lookupActiveDeployments('https://api', { a: 'b' }, 'Halloween', f);
    expect(r.error).toBeNull();
    expect(r.deployments.map((d) => d.deployment_id)).toEqual(['H1']);
  });
  it('returns error (no throw) on HTTP failure or network error', async () => {
    expect((await lookupActiveDeployments('x', {}, 'Shared', mk({ ok: false, status: 500 }))).error).toBe('HTTP 500');
    const boom = vi.fn().mockRejectedValue(new Error('net')) as unknown as typeof fetch;
    expect((await lookupActiveDeployments('x', {}, 'Shared', boom)).error).toBe('net');
  });
});
