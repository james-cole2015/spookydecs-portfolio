import { describe, it, expect } from 'vitest';
import { isFlowOpen, lockReason } from '../../src/lib/deploymentLock';

const STATUSES = ['pre-deployment', 'active_setup', 'completed', 'active_teardown', 'archived'];
const OPEN = {
  staging: ['pre-deployment', 'active_setup'],
  complete: ['pre-deployment', 'active_setup'],
  teardown: ['completed', 'active_teardown'],
} as const;

describe('isFlowOpen (#753 A6)', () => {
  for (const flow of ['staging', 'complete', 'teardown'] as const) {
    for (const s of STATUSES) {
      it(`${flow} @ ${s}`, () => {
        expect(isFlowOpen(s, flow)).toBe((OPEN[flow] as readonly string[]).includes(s));
      });
    }
  }
  it('closes on missing/unknown status', () => {
    expect(isFlowOpen(undefined, 'staging')).toBe(false);
    expect(isFlowOpen('unknown', 'teardown')).toBe(false);
  });
  it('archived reason is the read-only copy', () => {
    expect(lockReason('archived', 'staging')).toMatch(/archived and read-only/);
    expect(lockReason('completed', 'staging')).toMatch(/closed once setup is complete/);
  });
});
