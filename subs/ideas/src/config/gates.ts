// Gate definitions (UC11, #943): the one data table the workflow page, the checklist and the e2e all read.
// The server owns every gate; this file only describes them (what is required, where to fill it in) and
// presents the server's derived fields (`plan_gaps`, `steps_gate_state`, ...). It never recomputes a gate.
import {
  GAP_LABELS,
  MIN_STEPS_FOR_BUILD,
  READINESS_TOTAL,
  ideaStageFraction,
  readinessFraction,
  seasonState,
  type DescriptionUnmet,
  type GapCode,
  type Idea,
  type PlanGap,
} from './lifecycle';
import { isStaleSaved } from '../lib/descriptionEval';

export type GateKey = 'Idea->Planning' | 'Planning->Building' | 'Building->Built' | 'Building->Planning' | 'any->Passed';
type RequirementStage = 'Idea->Planning' | 'Planning->Building';

export interface ChecklistCtx {
  now?: Date;
  /** count(Building) when the page holds it; the slot row reads "checked when you start" without it. */
  buildingCount?: number;
  maxSlots?: number;
}

export interface GroupedGap {
  needsEst: string[];
  needsLocation: string[];
  depUnresolved: string[];
}

export interface ChecklistLine {
  text: string;
  href?: string;
}

export interface Evaluation {
  met: boolean | 'unknown';
  /** Short value shown beside the label ("13 steps", "Not checked yet"). */
  value?: string;
  /** To-do detail shown under an unmet row. */
  todo?: string;
  /** Replaces the label while unmet (grouped step gaps). */
  lines?: ChecklistLine[];
  href?: string;
  hrefLabel?: string;
}

export interface GateRequirement {
  id: string;
  label: string;
  detail?: string;
  /** Gap and refusal codes this row covers (drift test). */
  codes: string[];
  /** How many of the seven meter criteria it stands for (0 = shown, not counted). */
  counts: number;
  /** Where to fill it in (workflow table). */
  where: string;
  stage: RequirementStage;
  evaluate: (idea: Idea, ctx: ChecklistCtx) => Evaluation;
}

export interface GateDef {
  from: string;
  to: string;
  summary: string;
  requirements: GateRequirement[];
  override?: 'steps';
}

export interface ChecklistItem {
  id: string;
  label: string;
  detail?: string;
  met: boolean | 'unknown';
  counts: number;
  value?: string;
  todo?: string;
  lines?: ChecklistLine[];
  href?: string;
  hrefLabel?: string;
  codes: string[];
}

// ---------------------------------------------------------------------------
// Grouping (WF-7): derived from plan_gaps[].step_id, no server counts.
// ---------------------------------------------------------------------------
function distinctSteps(gaps: PlanGap[], code: string): string[] {
  const ids = new Set<string>();
  let anon = 0;
  for (const g of gaps) {
    if (g.code !== code) continue;
    ids.add(g.step_id ?? `__anon${anon++}`);
  }
  return [...ids];
}

/** Distinct step ids per per-step gap code, from a `plan_gaps` list. */
export function groupGaps(gaps: PlanGap[] | undefined | null): GroupedGap {
  const list = gaps ?? [];
  return {
    needsEst: distinctSteps(list, 'STEP_NEEDS_EST'),
    needsLocation: distinctSteps(list, 'STEP_NEEDS_LOCATION'),
    depUnresolved: distinctSteps(list, 'DEP_UNRESOLVED'),
  };
}

export function groupStepGaps(idea: Pick<Idea, 'plan_gaps'>): GroupedGap {
  return groupGaps(idea.plan_gaps);
}

const steps = (n: number) => `${n} step${n === 1 ? '' : 's'}`;
const needs = (n: number) => (n === 1 ? 'needs' : 'need');

/**
 * Display lines for the estimate/location gaps: equal id sets merge into "N steps need an estimate and a
 * location", otherwise one line per gap. `href` points at the steps editor.
 */
export function estLocationLines(g: GroupedGap, href?: string): ChecklistLine[] {
  const est = new Set(g.needsEst);
  const loc = new Set(g.needsLocation);
  if (est.size === 0 && loc.size === 0) return [];
  const same = est.size === loc.size && [...est].every((id) => loc.has(id));
  if (same) return [{ text: `${steps(est.size)} ${needs(est.size)} an estimate and a location`, href }];
  const out: ChecklistLine[] = [];
  if (est.size > 0) out.push({ text: `${steps(est.size)} ${needs(est.size)} an estimate`, href });
  if (loc.size > 0) out.push({ text: `${steps(loc.size)} ${needs(loc.size)} a location`, href });
  return out;
}

export function depLine(g: GroupedGap, href?: string): ChecklistLine | null {
  const n = g.depUnresolved.length;
  if (n === 0) return null;
  return { text: `${steps(n)} depend${n === 1 ? 's' : ''} on a step that does not exist`, href };
}

/**
 * Human lines for a refusal's `NOT_PLAN_READY.gaps` (Start build refusal): STEPS_MIN with its count, then the
 * grouped per-step lines, then the remaining single gaps through GAP_LABELS.
 */
export function gapSummaryLines(gaps: PlanGap[] | undefined | null): string[] {
  const list = gaps ?? [];
  const out: string[] = [];
  const min = list.find((g) => g.code === 'STEPS_MIN' || g.code === 'NO_STEPS');
  if (min) {
    const count = typeof min.count === 'number' ? min.count : 0;
    const need = typeof min.min === 'number' ? min.min : MIN_STEPS_FOR_BUILD;
    out.push(`Add at least ${need} steps (you have ${count}).`);
  }
  const g = groupGaps(list);
  out.push(...estLocationLines(g).map((l) => l.text));
  const dep = depLine(g);
  if (dep) out.push(dep.text);
  for (const code of ['MATERIALS_UNSET', 'TARGET_YEAR_MISSING'] as GapCode[]) {
    if (list.some((x) => x.code === code)) out.push(GAP_LABELS[code]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `YYYY-MM-DD` or an ISO timestamp -> "Dec 28, 2026" (UTC, no locale drift). */
export function shortDate(value: string | undefined | null): string {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

const UNMET_PHRASE: Record<DescriptionUnmet, string> = {
  what: 'what it is',
  size: 'how big',
  look: 'how it looks',
  length: 'a few more sentences',
};

export function descriptionTodo(unmet: DescriptionUnmet[] | undefined): string | undefined {
  if (!unmet || unmet.length === 0) return undefined;
  return `Still needed: ${unmet.filter((u) => (u as string) !== 'where').map((u) => UNMET_PHRASE[u] ?? u).join(', ')}`;
}

// ---------------------------------------------------------------------------
// Steps-check row text (from the server-derived fields; nothing is derived client-side)
// ---------------------------------------------------------------------------
/** True when a confirmation exists but no longer matches the steps (cosmetic note, never `steps_gate_state === 'stale'`). */
export function attestationOutOfDate(idea: Pick<Idea, 'steps_attested' | 'steps_override_current'>): boolean {
  return idea.steps_attested === true && idea.steps_override_current !== true;
}

export function stepsCheckValue(idea: Idea): { met: boolean; value: string } {
  const state = idea.steps_gate_state ?? 'missing';
  const ok = idea.steps_gate_ok === true;
  switch (state) {
    case 'ok_verdict':
      return { met: ok, value: `Plausible, checked ${shortDate(idea.steps_check?.evaluated_at)}`.trim() };
    case 'ok_override':
      return { met: ok, value: `Confirmed by you on ${shortDate(idea.steps_override?.attested_at)}`.trim() };
    case 'not_plausible': {
      const n = idea.steps_check?.reasons?.length ?? 0;
      return { met: false, value: n > 0 ? `${n} problem${n === 1 ? '' : 's'} found` : 'Problems found' };
    }
    case 'stale':
      return { met: false, value: 'Out of date: you changed the steps after the last check' };
    default:
      return {
        met: false,
        value: attestationOutOfDate(idea) ? 'Your confirmation is out of date' : 'Not checked yet',
      };
  }
}

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------
const hasGap = (idea: Idea, code: string) => (idea.plan_gaps ?? []).some((g) => g.code === code);
const stepCount = (idea: Idea) => (idea.build_instructions ?? []).length;
const editHref = (idea: Idea, anchor?: string) => `/${idea.id}/edit${anchor ? `#${anchor}` : ''}`;

const targetYear: GateRequirement = {
  id: 'target_year',
  label: 'Target year chosen',
  detail: 'The year you want it on display.',
  codes: ['TARGET_YEAR_MISSING', 'TARGET_YEAR_REQUIRED', 'TARGET_YEAR_PAST'],
  counts: 1,
  where: 'Edit page, Basics',
  stage: 'Idea->Planning',
  evaluate: (idea) => {
    const met = typeof idea.target_year === 'number' && !hasGap(idea, 'TARGET_YEAR_MISSING');
    return {
      met,
      value: typeof idea.target_year === 'number' ? String(idea.target_year) : undefined,
      href: met ? undefined : editHref(idea, 'basics'),
      hrefLabel: 'Edit',
    };
  },
};

const description: GateRequirement = {
  id: 'description',
  label: 'Description is detailed enough',
  detail: 'Say what it is, how big and how it looks, in at least 120 characters. Press Evaluate on the edit page and Igor checks it. If you change the description later, evaluate again or confirm the checklist.',
  codes: ['DESCRIPTION_NOT_ROBUST'],
  counts: 1,
  where: 'Edit page, Description (Evaluate)',
  stage: 'Idea->Planning',
  evaluate: (idea) => {
    const met = idea.description_robust === true;
    // While the check is out of date the server lists all three prompts unmet; say "out of date" instead (#945).
    const todo = isStaleSaved(idea) ? 'Out of date: you changed the description after the last check' : descriptionTodo(idea.description_unmet);
    return {
      met,
      todo: met ? undefined : todo,
      href: met ? undefined : editHref(idea, 'description'),
      hrefLabel: 'Edit and evaluate',
    };
  },
};

const stepsMin: GateRequirement = {
  id: 'steps_min',
  label: `At least ${MIN_STEPS_FOR_BUILD} steps`,
  codes: ['STEPS_MIN'],
  counts: 1,
  where: 'Edit page, Steps',
  stage: 'Planning->Building',
  evaluate: (idea) => {
    const n = stepCount(idea);
    const met = n >= MIN_STEPS_FOR_BUILD;
    return {
      met,
      value: met ? `${n} steps` : `You have ${n}`,
      href: met ? undefined : editHref(idea, 'steps'),
      hrefLabel: 'Add steps',
    };
  },
};

const estLocation: GateRequirement = {
  id: 'est_location',
  label: 'An estimate and a location on every open step',
  detail: 'Igor can suggest these. You accept them in one tap.',
  codes: ['STEP_NEEDS_EST', 'STEP_NEEDS_LOCATION'],
  counts: 2,
  where: 'Edit page, Steps or Accept all estimates',
  stage: 'Planning->Building',
  evaluate: (idea) => {
    const g = groupStepGaps(idea);
    const href = editHref(idea, 'steps');
    const lines = estLocationLines(g, href);
    const missing = hasGap(idea, 'STEP_NEEDS_EST') || hasGap(idea, 'STEP_NEEDS_LOCATION');
    // No steps at all: the server reports only STEPS_MIN, so the criterion cannot be met yet.
    const met = !missing && stepCount(idea) > 0;
    return { met, lines: missing ? lines : undefined, href: met ? undefined : href, hrefLabel: 'Fix steps' };
  },
};

const dependencies: GateRequirement = {
  id: 'dependencies',
  label: 'Step dependencies point at real steps',
  codes: ['DEP_UNRESOLVED'],
  counts: 1,
  where: 'Edit page, Steps',
  stage: 'Planning->Building',
  evaluate: (idea) => {
    const g = groupStepGaps(idea);
    const href = editHref(idea, 'steps');
    const met = !hasGap(idea, 'DEP_UNRESOLVED') && stepCount(idea) > 0;
    const line = depLine(g, href);
    return { met, lines: line ? [line] : undefined, href: met ? undefined : href, hrefLabel: 'Fix steps' };
  },
};

const materials: GateRequirement = {
  id: 'materials',
  label: 'Materials listed, or marked "no materials"',
  codes: ['MATERIALS_UNSET'],
  counts: 1,
  where: 'Edit page, Materials',
  stage: 'Planning->Building',
  evaluate: (idea) => {
    const met = !hasGap(idea, 'MATERIALS_UNSET');
    return {
      met,
      value: met && idea.materials_none ? 'No materials needed' : undefined,
      href: met ? undefined : editHref(idea, 'materials'),
      hrefLabel: 'Edit',
    };
  },
};

const stepsCheck: GateRequirement = {
  id: 'steps_check',
  label: 'Steps check passes, or you confirm it',
  detail: 'Run Check my steps on the idea page. If you disagree with the result, confirm the steps yourself.',
  codes: ['STEPS_CHECK_MISSING', 'STEPS_CHECK_STALE', 'STEPS_NOT_PLAUSIBLE'],
  counts: 1,
  where: 'Idea page, Check my steps',
  stage: 'Planning->Building',
  evaluate: (idea) => {
    // Below the minimum a check cannot run, and the server suppresses the steps-check reason (STEPS_MIN wins).
    const state = stepsCheckValue(idea);
    if (stepCount(idea) < MIN_STEPS_FOR_BUILD && !state.met) {
      return { met: false, value: `Add ${MIN_STEPS_FOR_BUILD} steps before you can check them` };
    }
    return state;
  },
};

const buildWindow: GateRequirement = {
  id: 'window',
  label: 'Build window is open',
  detail: 'Builds run March 1 to September 30.',
  codes: ['SEASON_CLOSED'],
  counts: 0,
  where: 'Not something you edit',
  stage: 'Planning->Building',
  evaluate: (_idea, ctx) => {
    const s = seasonState(ctx.now);
    return { met: s.open, value: s.open ? `Builds close ${shortDate(s.closesOn)}` : `Builds open on ${shortDate(s.opensOn)}` };
  },
};

const slot: GateRequirement = {
  id: 'slot',
  label: 'A bench slot is free',
  detail: 'The bench holds a limited number of builds at once. Send one back to free a slot.',
  codes: ['NO_SLOT'],
  counts: 0,
  where: 'Checked when you start',
  stage: 'Planning->Building',
  evaluate: (_idea, ctx) => {
    if (typeof ctx.buildingCount !== 'number') return { met: 'unknown', value: 'Checked when you start the build' };
    const max = ctx.maxSlots ?? 3;
    return { met: ctx.buildingCount < max, value: `${ctx.buildingCount} of ${max} bench slots used` };
  },
};

export const GATES: Record<GateKey, GateDef> = {
  'Idea->Planning': {
    from: 'Idea',
    to: 'Planning',
    summary: 'Plan it once you know when you want it and what it is. You do not need any steps yet.',
    requirements: [targetYear, description],
  },
  'Planning->Building': {
    from: 'Planning',
    to: 'Building',
    summary: 'Start a build when the plan holds together, the season is open and there is a free bench slot.',
    requirements: [targetYear, stepsMin, estLocation, dependencies, materials, stepsCheck, buildWindow, slot],
    override: 'steps',
  },
  'Building->Built': {
    from: 'Building',
    to: 'Built',
    summary: 'Complete the build when you are done. Nothing is checked, but the wizard asks for the final details.',
    requirements: [],
  },
  'Building->Planning': {
    from: 'Building',
    to: 'Planning',
    summary: 'Send back: Building returns to Planning and frees the bench slot. Asks for confirmation.',
    requirements: [],
  },
  'any->Passed': {
    from: 'any stage',
    to: 'Passed',
    summary: 'Pass: any stage can move to Passed. Restore returns it to Idea.',
    requirements: [],
  },
};

/** The unique requirement rows across both gated transitions, in display order (workflow table). */
export function allRequirements(): GateRequirement[] {
  const seen = new Set<string>();
  const out: GateRequirement[] = [];
  for (const key of ['Idea->Planning', 'Planning->Building'] as const) {
    for (const r of GATES[key].requirements) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r);
    }
  }
  return out;
}

/** Column state of a requirement for one gated transition in the workflow table. */
export function requirementColumn(r: GateRequirement, gate: RequirementStage): 'Required' | 'Already met' | 'Not needed' {
  const inGate = GATES[gate].requirements.some((x) => x.id === r.id);
  if (inGate) return 'Required';
  // A requirement of the earlier gate is already met by the time the later one is asked.
  return gate === 'Planning->Building' && GATES['Idea->Planning'].requirements.some((x) => x.id === r.id)
    ? 'Already met'
    : 'Not needed';
}

/**
 * The checklist for one idea. Idea: target year + description (no step row). Planning: the Planning->Building rows.
 * Other stages have no checklist.
 */
export function checklistFor(idea: Idea, ctx: ChecklistCtx = {}): ChecklistItem[] {
  const key: RequirementStage | null =
    idea.status === 'Idea' ? 'Idea->Planning' : idea.status === 'Planning' ? 'Planning->Building' : null;
  if (!key) return [];
  return GATES[key].requirements.map((r) => {
    const e = r.evaluate(idea, ctx);
    return {
      id: r.id,
      label: r.label,
      detail: r.detail,
      met: e.met,
      counts: r.counts,
      value: e.value,
      todo: e.todo,
      lines: e.lines,
      href: e.href,
      hrefLabel: e.hrefLabel,
      codes: r.codes,
    };
  });
}

/** Counter shown in the checklist header: N of 2 on an Idea, N of 7 on Planning. */
export function checklistCounter(idea: Idea): { met: number; total: number } {
  if (idea.status === 'Idea') {
    const r = ideaStageFraction(idea);
    return { met: r.met, total: r.total };
  }
  const r = readinessFraction(idea.plan_gaps, stepCount(idea), { stepsGateOk: idea.steps_gate_ok === true });
  return { met: r.met, total: r.total };
}

export { READINESS_TOTAL };
