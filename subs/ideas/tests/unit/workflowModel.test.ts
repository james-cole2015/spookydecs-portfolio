import { describe, expect, it } from 'vitest';
import { GATES, allRequirements } from '../../src/config/gates';
import { seasonState } from '../../src/config/lifecycle';
import {
  ALTERNATIVE_TRANSITIONS,
  buildWindowText,
  groupRequirements,
  referenceRows,
  requirementCopy,
  requirementCount,
} from '../../src/components/workflow/workflowModel';

// Drift guard (#943): the /workflow page renders rows from GATES; this model only adds display copy.
describe('workflow page model', () => {
  it('every GATES requirement of the two gated transitions is on the page model', () => {
    for (const key of ['Idea->Planning', 'Planning->Building'] as const) {
      const g = groupRequirements(key);
      const onPage = [...g.project, ...g.system].map((r) => r.id).sort();
      expect(onPage, key).toEqual(GATES[key].requirements.map((r) => r.id).sort());
      expect(requirementCount(key), key).toBe(GATES[key].requirements.length);
    }
    expect(referenceRows().map((r) => r.id)).toEqual(allRequirements().map((r) => r.id));
  });

  it('card counts: Idea->Planning 2; Planning->Building 8 = 6 project readiness + 2 system', () => {
    expect(requirementCount('Idea->Planning')).toBe(2);
    expect(requirementCount('Planning->Building')).toBe(8);
    const g = groupRequirements('Planning->Building');
    expect(g.project).toHaveLength(6);
    expect(g.system.map((r) => r.id)).toEqual(['window', 'slot']);
    expect(requirementCount('Building->Built')).toBe(0);
  });

  it('every row has non-empty display copy and flags system rows', () => {
    for (const r of allRequirements()) {
      const c = requirementCopy(r);
      expect(c.label.length, r.id).toBeGreaterThan(0);
      expect(c.where.length, r.id).toBeGreaterThan(0);
      expect(c.system).toBe(r.id === 'window' || r.id === 'slot');
    }
  });

  it('the build window text is read from the season constants', () => {
    const s = seasonState(new Date(Date.UTC(2027, 5, 1)));
    expect(s.opensOn).toBe('2027-03-01');
    expect(s.closesOn).toBe('2027-09-30');
    expect(buildWindowText()).toBe('March 1 \u2013 September 30');
    expect(requirementCopy(GATES['Planning->Building'].requirements.find((r) => r.id === 'window')!).detail).toBe(buildWindowText());
  });

  it('keeps the Igor estimate hint and the existing locations', () => {
    const reqs = Object.fromEntries(allRequirements().map((r) => [r.id, r]));
    expect(requirementCopy(reqs.est_location).detail).toMatch(/Igor can suggest/);
    expect(requirementCopy(reqs.est_location).where).toBe('Edit page / Steps or Accept all estimates');
    expect(requirementCopy(reqs.target_year).where).toBe('Edit page / Basics');
    expect(requirementCopy(reqs.slot).where).toBe('Checked when starting a build');
  });

  it('lists three alternative transitions', () => {
    expect(ALTERNATIVE_TRANSITIONS.map((t) => t.name)).toEqual(['Send back', 'Pass', 'Restore']);
  });
});
