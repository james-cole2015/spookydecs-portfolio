import { describe, it, expect } from 'vitest';
import {
  filterActiveDeployments,
  interpretStageResponse,
  deploymentsStagingUrl,
  resolveDeploymentsOrigin,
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
