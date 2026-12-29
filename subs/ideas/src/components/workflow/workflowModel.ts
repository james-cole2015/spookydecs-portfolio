// Presentation model for the /workflow page (#943). The requirement rows come from config/gates.ts (GATES), the
// same table the per-idea checklist reads, so the page cannot drift from the gates: this file only adds display
// copy (labels/hints the guide words differently) keyed by requirement id, and the page-level prose that has no
// GATES data (stage taglines, alternative transitions, the plausibility note). It never changes a gate.
import { GATES, allRequirements, requirementColumn, type GateKey, type GateRequirement } from '../../config/gates';
import { MIN_STEPS_FOR_BUILD, seasonState, type Stage } from '../../config/lifecycle';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "March 1" from a `YYYY-MM-DD` string. */
function monthDay(iso: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${MONTH_NAMES[Number(m[1]) - 1]} ${Number(m[2])}` : iso;
}

/** "March 1 – September 30", read from `seasonState` (the build-window constants), never retyped. */
export function buildWindowText(): string {
  // A mid-June reference date: the window is open, so opensOn/closesOn are the same year's bounds.
  const s = seasonState(new Date(Date.UTC(2000, 5, 15)));
  return `${monthDay(s.opensOn)} \u2013 ${monthDay(s.closesOn)}`;
}

export interface RequirementCopy {
  label: string;
  detail?: string;
  where: string;
  /** System requirements are evaluated by the app, not something the user resolves on the idea. */
  system: boolean;
}

// Wording the guide uses where it differs from the checklist's. Keyed by GATES requirement id.
const LABEL: Record<string, string> = {
  description: 'Detailed description',
  steps_min: `At least ${MIN_STEPS_FOR_BUILD} build steps`,
  est_location: 'An estimate and location on every open step',
  dependencies: 'Step dependencies reference valid steps',
  materials: 'Materials listed or explicitly marked as "no materials"',
  steps_check: 'Steps check passed or manually confirmed',
  slot: 'A bench slot is available',
};
const DETAIL: Record<string, string> = {
  description:
    'Say what it is, how big, where it goes and how it looks, in at least 120 characters. Press Evaluate on the edit page and Igor checks it. If you change the description later, evaluate again or confirm the checklist.',
  slot: 'The workbench supports a limited number of simultaneous builds. Sending an existing build back to Planning frees a slot.',
};
const WHERE: Record<string, string> = {
  window: 'Automatically checked',
  slot: 'Checked when starting a build',
};

/** The display copy for one GATES requirement. Falls back to the GATES text when no override exists. */
export function requirementCopy(r: GateRequirement): RequirementCopy {
  const system = r.counts === 0;
  return {
    label: LABEL[r.id] ?? r.label,
    detail: r.id === 'window' ? buildWindowText() : (DETAIL[r.id] ?? r.detail),
    where: WHERE[r.id] ?? r.where.replace(', ', ' / '),
    system,
  };
}

export interface TransitionGroups {
  project: GateRequirement[];
  system: GateRequirement[];
}

/** Splits a gate's rows into what the user resolves on the idea and what the app evaluates (`counts === 0`). */
export function groupRequirements(gate: GateKey): TransitionGroups {
  const reqs = GATES[gate].requirements;
  return { project: reqs.filter((r) => r.counts > 0), system: reqs.filter((r) => r.counts === 0) };
}

export function requirementCount(gate: GateKey): number {
  return GATES[gate].requirements.length;
}

export const STAGE_TAGLINE: Record<Exclude<Stage, 'Passed'>, string> = {
  Idea: 'Capture',
  Planning: 'Prepare',
  Building: 'Execute',
  Built: 'Complete',
};
export const PRIMARY_STAGES = ['Idea', 'Planning', 'Building', 'Built'] as const;

export const WORKFLOW_INTRO =
  'Understand what an idea needs before it can advance to the next stage. These are the same requirements used by the checklist on every idea.';
export const PASSED_NOTE = 'An idea can be passed at any stage and restored later.';

export const PLAUSIBILITY_NOTE = {
  title: 'Manual plausibility confirmation',
  body: 'If you disagree with the results of Check my steps, you can confirm the steps yourself. The confirmation is recorded with the date, and it becomes stale if you change the steps.',
};

export const CARD_COPY = {
  ideaToPlanning: {
    heading: 'Ready to plan',
    description: 'Know what you want to build and when you want it on display. No build steps are needed yet.',
  },
  planningToBuilding: {
    description: 'Your plan is complete, the build season is open, and there is room on the workbench.',
  },
  buildingToBuilt: {
    heading: 'Finish your build',
    description: 'Complete the build when the work is done.',
    note: 'There are no prerequisites for this transition. The completion wizard collects the final details.',
  },
};

export interface AlternativeTransition {
  id: 'send-back' | 'pass' | 'restore';
  name: string;
  from: string;
  to: string;
  description: string;
}
export const ALTERNATIVE_TRANSITIONS: AlternativeTransition[] = [
  { id: 'send-back', name: 'Send back', from: 'Building', to: 'Planning', description: 'Returns the idea to Planning and releases the bench slot. Requires confirmation.' },
  { id: 'pass', name: 'Pass', from: 'Any primary stage', to: 'Passed', description: 'Sets an idea aside without deleting it.' },
  { id: 'restore', name: 'Restore', from: 'Passed', to: 'Idea', description: 'Returns a previously passed idea to the beginning of the lifecycle.' },
];

export interface ReferenceRow {
  id: string;
  label: string;
  where: string;
  ideaToPlanning: ReturnType<typeof requirementColumn>;
  planningToBuilding: ReturnType<typeof requirementColumn>;
}

/** Rows of the collapsible comparison table, one per unique GATES requirement. */
export function referenceRows(): ReferenceRow[] {
  return allRequirements().map((r) => {
    const c = requirementCopy(r);
    return {
      id: r.id,
      label: c.label,
      where: c.where,
      ideaToPlanning: requirementColumn(r, 'Idea->Planning'),
      planningToBuilding: requirementColumn(r, 'Planning->Building'),
    };
  });
}
