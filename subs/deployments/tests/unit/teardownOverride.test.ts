/** #717 A5 — teardown-start 409 recognition (stubbed; backend C2 not built yet). */
import { describe, it, expect } from 'vitest';
import { unresolvedFromTeardownError } from '../../src/lib/teardownOverride';

const list = [{ item_id: 'I1', short_name: 'ghost', tote_id: null }];
describe('unresolvedFromTeardownError', () => {
  it('returns the list for the gate 409', () => {
    expect(unresolvedFromTeardownError({ status: 409, details: { code: 'UNRESOLVED_STAGED_DECORATIONS', unresolved: list } })).toEqual(list);
  });
  it('empty list when unresolved missing', () => {
    expect(unresolvedFromTeardownError({ status: 409, details: { code: 'UNRESOLVED_STAGED_DECORATIONS' } })).toEqual([]);
  });
  it('null for other 409s, other statuses, non-errors', () => {
    expect(unresolvedFromTeardownError({ status: 409, details: { code: 'DEPLOYMENT_LOCKED' } })).toBeNull();
    expect(unresolvedFromTeardownError({ status: 500, details: { code: 'UNRESOLVED_STAGED_DECORATIONS' } })).toBeNull();
    expect(unresolvedFromTeardownError(null)).toBeNull();
    expect(unresolvedFromTeardownError(new Error('x'))).toBeNull();
  });
});
