// Ideas lifecycle (v2) — UC1 of feature ideas-ui (#764).
//
// Additive: the legacy `ideasConfig.ts` (Considering/Workbench/Abandoned) is NOT edited
// because 14 legacy files import its `Status`/`Idea`. New code imports from here;
// #930 deletes the legacy exports once the last importer is gone.
//
// Derived flags (plan_ready, stale, ready_to_complete, ...) are READ from the server,
// never recomputed (ideas-model C5). The only client math is presentation:
// readinessFraction, workLoggedMin, seasonState, and the year/draft helpers below.
import type { ChipColor } from '@spookydecs/ui';
import type { AgentEnrichment, BuildSession } from './ideasConfig';

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------
export const STAGES = ['Idea', 'Planning', 'Building', 'Built', 'Passed'] as const;
export type Stage = (typeof STAGES)[number];

/** Data for the shared `<StatusChip colorMap>`. Passed is `secondary`: an outcome, not an error (UI-8). */
export const STAGE_COLOR: Record<Stage, ChipColor> = {
  Idea: 'default',
  Planning: 'primary',
  Building: 'warning',
  Built: 'success',
  Passed: 'secondary',
};

/** Only for normalising old `?status=` URLs / stored values. */
export const LEGACY_TO_STAGE: Record<string, Stage> = {
  Considering: 'Idea',
  Workbench: 'Building',
  Abandoned: 'Passed',
};

/** Map any status string (v2 or legacy) to a Stage, or undefined when unknown. */
export function toStage(value: string | null | undefined): Stage | undefined {
  if (!value) return undefined;
  if ((STAGES as readonly string[]).includes(value)) return value as Stage;
  return LEGACY_TO_STAGE[value];
}

// ---------------------------------------------------------------------------
// Types (ideas-model C1-C5, C8; ideas-drafting DR1, DR9)
// ---------------------------------------------------------------------------
export type StepStatus = 'pending' | 'in_progress' | 'done';

export interface PlanStep {
  step_id?: string;
  step?: number;
  title?: string;
  detail?: string;
  status?: StepStatus;
  location?: 'indoor' | 'outdoor' | 'either';
  est_min?: number;
  estimate_confidence?: 'low' | 'medium' | 'high';
  depends_on?: string[];
  cure_hours?: number;
  weather?: {
    min_temp_f?: number;
    max_temp_f?: number;
    needs_dry?: boolean;
    dry_hours_after?: number;
    max_wind_mph?: number;
    max_humidity_pct?: number;
  };
  completed_at?: string;
  /** Unknown keys (e.g. drafting's `source_proposal_id`) must round-trip untouched. */
  [key: string]: unknown;
}

export type PlanMaterial =
  | string
  | {
      name: string;
      status?: 'have' | 'to_buy';
      needed_for?: string[];
      done?: boolean;
      [key: string]: unknown;
    };

export type ProposalKind = 'step' | 'material' | 'description' | 'step_attrs';

export interface Proposal {
  proposal_id: string;
  kind: ProposalKind;
  source: 'igor' | 'tidy';
  payload: Record<string, unknown>;
  /** Fields the model guessed: rendered italic/dotted, NEVER sent back. */
  suggested?: Record<string, unknown> | null;
  evidence?: Record<string, string> | null;
  confidence?: string | number;
  rationale?: string;
  status: 'pending' | 'accepted' | 'rejected' | 'outdated';
  outdated_reason?: string | null;
  similar_to?: { kind: string; ref: string; score: number } | null;
  created_at: string;
  based_on?: unknown;
  resolved_at?: string | null;
  resolved_step_id?: string;
}

export interface ProposalCounts {
  pending: number;
  outdated: number;
  flagged: number;
}

export interface PlanDraft {
  status: 'in_progress' | 'complete' | 'failed';
  started_at: string;
  completed_at?: string;
  proposals_added?: number;
  dropped?: unknown[];
  error?: string;
  model_id?: string;
}

export interface DescriptionCheck {
  what: boolean;
  size: boolean;
  look: boolean;
  /** Legacy stored flag (dropped 2026-12-28): old server data may still carry it; never rendered or sent. */
  where?: boolean;
  /** Server-stamped; the UI never sends it. */
  attested_at?: string;
}

export type DescriptionUnmet = 'what' | 'size' | 'look' | 'length';

/** Server minimum description length (`description_check.MIN_DESCRIPTION_CHARS`). Presentation only; the server count wins. */
export const MIN_DESCRIPTION_CHARS = 120;

// Description evaluator (ideas-drafting DR11, #944). Types mirror the server; the UI never hashes.
export type DescriptionPromptKey = 'what' | 'size' | 'look';

export interface DescriptionPromptVerdict {
  met: boolean;
  reason: string;
}

export interface DescriptionEval {
  prompts: Record<DescriptionPromptKey, DescriptionPromptVerdict>;
  robust?: boolean;
  model_id?: string;
  evaluated_at?: string;
  input_hash?: string;
}

/** Server-derived: `stale` = the ticks no longer match the text and do not count. */
export type DescriptionCheckState = 'stale' | 'evaluated' | 'manual' | 'none';

export interface PlanGap {
  code: GapCode | string;
  step_id?: string;
  field?: string;
  /** STEPS_MIN only: the step count and the minimum. */
  count?: number;
  min?: number;
}

export type ReviewReason = 'stale' | 'carry_over' | 'target_passed' | null;

// Steps plausibility check (ideas-drafting DR10, #942). Types mirror the server; the UI never hashes.
export type StepsCheckReasonCode = 'GAP' | 'MISSING_PREREQ' | 'ORDERING' | 'IMPOSSIBLE' | 'MISMATCH';

export interface StepsCheckReason {
  code: StepsCheckReasonCode | string;
  /** A step_id (stable across reorder); may point at a step that no longer exists. */
  step_ref?: string;
  message?: string;
}

export interface StepsCheck {
  verdict: 'plausible' | 'implausible';
  reasons: StepsCheckReason[];
  model_id?: string;
  evaluated_at?: string;
  input_hash?: string;
}

/** Server-derived (DR10): `missing` = no stored verdict at all; `stale` = a stored verdict whose hash differs. */
export type StepsGateState = 'ok_verdict' | 'ok_override' | 'missing' | 'stale' | 'not_plausible';

/** Build-stage minimum (server `MIN_STEPS_FOR_BUILD`). Presentation math only; the server owns the gate. */
export const MIN_STEPS_FOR_BUILD = 3;

export interface Idea {
  id: string;
  title: string;
  season: string;
  status: Stage;
  description?: string;
  link?: string;
  notes?: string;
  tags?: string[];
  images?: string[];
  build_images?: string[];
  estimated_cost?: number | null;
  materials?: PlanMaterial[];
  materials_none?: boolean;
  remaining_units?: number | null;
  build_sessions?: BuildSession[];
  build_instructions?: PlanStep[];
  prep_start?: string;
  build_start?: string;
  build_complete?: string;
  item_id?: string;
  related_item_id?: string;
  built_item_ids?: string[];
  agent_enrichment?: AgentEnrichment;
  /** The API camelCases created_at/updated_at today (`_present`); both spellings are typed. */
  created_at?: string;
  updated_at?: string;
  createdAt?: string;
  updatedAt?: string;

  target_year?: number;
  last_touched_at?: string;
  passed_at?: string;
  passed_reason?: string;

  igor_description?: string;
  scratchpad?: string;
  scratchpad_processed_at?: string;
  scratchpad_processed_hash?: string;
  /** Derived by the server (DR9); the UI never hashes. */
  scratchpad_unprocessed?: boolean;
  tidy_last?: {
    run_at: string;
    scratchpad_hash: string;
    gaps: unknown[];
    prompt_coverage: Record<string, boolean>;
    model_id: string;
  };
  description_check?: DescriptionCheck;
  description_robust?: boolean;
  description_unmet?: DescriptionUnmet[];
  /** DR11 stored verdict and server-derived flags; read through `readDescriptionVerdict` / `lib/descriptionEval`. */
  description_eval?: DescriptionEval;
  description_eval_current?: boolean;
  description_check_state?: DescriptionCheckState;
  description_check_current?: boolean;
  description_check_overridden?: boolean;
  description_check_source?: 'evaluator' | 'manual';

  proposals?: Proposal[];
  /** Absent = zero. */
  proposal_counts?: ProposalCounts;
  /** Never sent. */
  proposals_rev?: number;
  plan_draft?: PlanDraft;

  // Derived, read-only (C4, C5)
  plan_ready?: boolean;
  plan_gaps?: PlanGap[];
  /** Steps check (DR10). Stored verdict + override; the four derived fields are computed by the server on every response. */
  steps_check?: StepsCheck;
  steps_attested?: boolean;
  steps_override?: { attested_at: string; input_hash: string } | null;
  steps_check_current?: boolean;
  steps_override_current?: boolean;
  steps_gate_state?: StepsGateState;
  steps_gate_ok?: boolean;
  stale?: boolean;
  target_passed?: boolean;
  review_reason?: ReviewReason;
  ready_to_complete?: boolean;
  ready_notified_at?: string;

  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------------
export type GapCode =
  | 'NO_STEPS' // retired by #941 (STEPS_MIN replaces it); tolerated in case an older response is served
  | 'STEPS_MIN'
  | 'STEP_NEEDS_EST'
  | 'STEP_NEEDS_LOCATION'
  | 'DEP_UNRESOLVED'
  | 'MATERIALS_UNSET'
  | 'TARGET_YEAR_MISSING';

/** The Planning -> Building content criteria, in display order (C2, amended by #941). `NO_STEPS` is not one. */
export const GAP_CODES: GapCode[] = [
  'STEPS_MIN',
  'STEP_NEEDS_EST',
  'STEP_NEEDS_LOCATION',
  'DEP_UNRESOLVED',
  'MATERIALS_UNSET',
  'TARGET_YEAR_MISSING',
];

export const GAP_LABELS: Record<GapCode, string> = {
  NO_STEPS: 'Add at least 3 steps',
  STEPS_MIN: 'Add at least 3 steps',
  STEP_NEEDS_EST: 'Every open step needs a time estimate',
  STEP_NEEDS_LOCATION: 'Every open step needs a location',
  DEP_UNRESOLVED: 'A step depends on a step that does not exist',
  MATERIALS_UNSET: 'List the materials, or mark "no materials"',
  TARGET_YEAR_MISSING: 'Pick a target year',
};

/** The checklist heading text lives here only (WF-2). Stage names and the Start build label stay. */
export const READY_HEADING = 'Ready for the workbench';

/** Steps-check refusal reasons the gate can return (all carry `can_override: true`). */
export const GATE_REASON_CODES = ['STEPS_CHECK_MISSING', 'STEPS_CHECK_STALE', 'STEPS_NOT_PLAUSIBLE'] as const;

/**
 * Every plan gap code and every Idea->Planning / Planning->Building refusal reason code the UI knows.
 * Hand-mirrored from the server (`idea_lifecycle.py`, `planning_fields.py`); `tests/unit/gates.test.ts`
 * guards UI-internal drift and the 943 plan's grep step guards server drift.
 */
export const KNOWN_SERVER_CODES: readonly string[] = [
  // plan gaps (planning_fields.plan_readiness)
  'STEPS_MIN',
  'STEP_NEEDS_EST',
  'STEP_NEEDS_LOCATION',
  'DEP_UNRESOLVED',
  'MATERIALS_UNSET',
  'TARGET_YEAR_MISSING',
  // refusal reasons (idea_lifecycle.check_transition)
  'TARGET_YEAR_REQUIRED',
  'TARGET_YEAR_PAST',
  'DESCRIPTION_NOT_ROBUST',
  'NOT_PLAN_READY',
  ...GATE_REASON_CODES,
  'SEASON_CLOSED',
  'NO_SLOT',
  'TRANSITION_NOT_ALLOWED',
  'SEND_BACK_NOT_CONFIRMED',
  'STALE_WRITE',
];

/** Refusal reason code (ideas-model C3 + drafting) -> sentence. `{param}` placeholders come from the reason. */
export const REASON_COPY: Record<string, string> = {
  TARGET_YEAR_REQUIRED: 'Pick a target year first.',
  TARGET_YEAR_PAST: 'The target year cannot be in the past.',
  DESCRIPTION_NOT_ROBUST: 'The description is not detailed enough yet.',
  NOT_PLAN_READY: 'The plan is not ready: some steps or materials are incomplete.',
  STEPS_MIN: 'Add at least {min} steps (you have {count}).',
  STEP_NEEDS_EST: 'Every open step needs a time estimate.',
  STEP_NEEDS_LOCATION: 'Every open step needs a location.',
  DEP_UNRESOLVED: 'A step depends on a step that does not exist.',
  MATERIALS_UNSET: 'List the materials, or mark "no materials".',
  TARGET_YEAR_MISSING: 'Pick a target year.',
  STEPS_CHECK_MISSING: 'Check your steps first, or confirm they are plausible.',
  STEPS_CHECK_STALE: 'Your steps changed since the last check. Check them again or confirm them.',
  STEPS_NOT_PLAUSIBLE: 'The steps check found problems. Fix them, or confirm the steps yourself.',
  PLAN_TOO_THIN: 'Add at least {min} steps to run a check (you have {count}).',
  PLAN_TOO_LARGE: 'The plan is too long to check. Trim the steps or confirm them yourself.',
  STEPS_UNCHANGED: 'Your steps have not changed since the last check, so the result would be the same.',
  STEPS_CHECK_FAILED: 'The check did not finish. Try again, or confirm the steps yourself.',
  INVALID_STEPS_ATTESTED: 'The confirmation was not valid. Try again.',
  STEPS_ATTEST_NOT_ALLOWED: 'Steps can only be confirmed while an idea is in Idea or Planning.',
  DESCRIPTION_TOO_SHORT: 'The description is a little short. It needs at least {min} characters (you have {length}). Add a sentence and try again.',
  DESCRIPTION_TOO_LARGE: 'The description is too long to check. The limit is {max} characters.',
  DESCRIPTION_UNCHANGED: 'Your description has not changed since the last check, so the result would be the same.',
  DESCRIPTION_CHECK_FAILED: 'Igor could not check this. Nothing was changed. Try again, or tick the boxes yourself.',
  DESCRIPTION_CONFIRM_NOT_ALLOWED: 'The checklist can only be confirmed while an idea is in Idea or Planning.',
  INVALID_DESCRIPTION_CHECK_CONFIRM: 'The confirmation was not valid. Try again.',
  SEASON_CLOSED: 'Builds open on {opens_on}.',
  NO_SLOT: 'The bench is full ({count} of {max} builds active).',
  TRANSITION_NOT_ALLOWED: 'That move is not allowed from {from} to {to}.',
  SEND_BACK_NOT_CONFIRMED: 'Sending a build back needs confirmation.',
  STALE_WRITE: 'This idea changed elsewhere.',
  SCRATCHPAD_TOO_LONG: 'The scratchpad is too long.',
  STAGE_NOT_ALLOWED: 'That is not available at this stage.',
  ALREADY_PROCESSED: 'The scratchpad was already tidied. Run again to redo it.',
  PROPOSAL_LIMIT: 'Too many drafts are waiting. Review some first.',
  MODEL_NOT_CONFIGURED: 'Igor is not set up here yet.',
  DRAFT_IN_PROGRESS: 'A draft is already running.',
  SCRATCHPAD_EMPTY: 'Write something in the scratchpad first.',
  TIDY_FAILED: 'Tidy failed. Try again.',
  NOTHING_ACCEPTED: 'Nothing could be accepted.',
  NOTHING_REJECTED: 'Nothing could be rejected.',
  GUARDRAIL_INTERVENED: 'The model declined to process this text.',
  DRAFT_WORKER_INVOKE_FAILED: 'The draft could not be started. Try again.',
  MODEL_CALL_FAILED: 'The model call failed. Try again.',
  DRAFT_WORKER_NOT_CONFIGURED: 'Igor drafting is not set up here yet.',
  INVALID_PROPOSAL_IDS: 'Pick between 1 and 100 drafts at a time.',
  ACCEPT_FAILED: 'The draft could not be added to the plan. Try again.',
  // Per-row accept failures (drafting DR2); moved here from DraftsPanel so the copy lives once.
  NOT_FOUND: 'This draft no longer exists.',
  NOT_PENDING: 'This draft was already handled.',
  OUTDATED: 'The description changed, so this draft is out of date.',
  UNRESOLVED_DEPENDENCY: 'This draft depends on a step that is not in the plan.',
  ATTR_CONFLICT: 'That step already has a different value set.',
  TARGET_STEP_NOT_FOUND: 'The step this draft was for no longer exists. Reject it.',
  INVALID: 'This draft is not valid and cannot be added.',
};

/** Render a normalized refusal reason through REASON_COPY, falling back to the server message. */
export function reasonText(reason: { code: string; message?: string; [k: string]: unknown }): string {
  const tpl = REASON_COPY[reason.code];
  if (!tpl) return reason.message || reason.code;
  return tpl.replace(/\{(\w+)\}/g, (_m, key: string) => {
    const v = reason[key];
    return v === undefined || v === null ? `{${key}}` : String(v);
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export interface SeasonStateResult {
  open: boolean;
  /** Next (or current) March 1, `YYYY-03-01`. */
  opensOn: string;
  /** September 30 of the season that is open now / opens next, `YYYY-09-30`. */
  closesOn: string;
}

/**
 * Build season window. **UTC** month 3..9 is open, matching the server (C3). Presentation only
 * (button state / landing strip): the server stays authoritative and its refusal is always shown.
 */
export function seasonState(now: Date = new Date()): SeasonStateResult {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const open = month >= 3 && month <= 9;
  const seasonYear = month >= 10 ? year + 1 : year; // Oct-Dec -> next year's season
  return { open, opensOn: `${seasonYear}-03-01`, closesOn: `${seasonYear}-09-30` };
}

/** Seven content criteria of the Planning -> Building meter (the build window and the free slot are not counted). */
export const READINESS_TOTAL = 7;

/**
 * How many of the seven content criteria are met: at least 3 steps (client count of steps the page already
 * holds), the five per-gap criteria (unmet when their code is in `plan_gaps`; the three per-step ones also count
 * unmet with zero steps, where the server reports only STEPS_MIN), and the steps check
 * (`opts.stepsGateOk`, the server's `steps_gate_ok`). Build window and free slot are start conditions, not content.
 */
export function readinessFraction(
  planGaps: PlanGap[] | undefined | null,
  stepCount: number,
  opts?: { stepsGateOk?: boolean },
): { met: number; total: number; fraction: number } {
  const present = new Set((planGaps ?? []).map((g) => g.code));
  const perStep: string[] = ['STEP_NEEDS_EST', 'STEP_NEEDS_LOCATION', 'DEP_UNRESOLVED'];
  let met = 0;
  if (stepCount >= MIN_STEPS_FOR_BUILD) met += 1;
  for (const code of GAP_CODES) {
    if (code === 'STEPS_MIN') continue;
    if (present.has(code)) continue;
    if (stepCount <= 0 && perStep.includes(code)) continue;
    met += 1;
  }
  if (opts?.stepsGateOk === true) met += 1;
  return { met, total: READINESS_TOTAL, fraction: met / READINESS_TOTAL };
}

/** Idea-stage meter: target year chosen + robust description (N of 2). No step criterion (WF-4). */
export function ideaStageFraction(
  idea: Pick<Idea, 'target_year' | 'description_robust'>,
): { met: number; total: number; fraction: number } {
  const met = (typeof idea.target_year === 'number' ? 1 : 0) + (idea.description_robust === true ? 1 : 0);
  return { met, total: 2, fraction: met / 2 };
}

/**
 * The UI "can start" flag (WF-10): the plan is structurally ready AND the server's steps gate passes
 * (a current plausible verdict or a current user override). `plan_ready` alone no longer means startable.
 */
export function readyToBuild(idea: Pick<Idea, 'plan_ready' | 'steps_gate_ok'>): boolean {
  return idea.plan_ready === true && idea.steps_gate_ok === true;
}

/** Total minutes logged across build sessions (missing duration counts as zero). */
export function workLoggedMin(idea: Pick<Idea, 'build_sessions'>): number {
  let total = 0;
  for (const s of idea.build_sessions ?? []) {
    const d = Number((s as { duration_min?: unknown }).duration_min);
    if (Number.isFinite(d) && d > 0) total += d;
  }
  return total;
}

/** Proposals whose served (effective) status is `pending`. Flagged = `similar_to != null`. */
export function pendingProposals(idea: Pick<Idea, 'proposals'>): Proposal[] {
  return (idea.proposals ?? []).filter((p) => p.status === 'pending');
}

/** Pending proposal count from `proposal_counts`; absent = zero. */
export function pendingCount(idea: Pick<Idea, 'proposal_counts'>): number {
  return idea.proposal_counts?.pending ?? 0;
}

/** Default send-back year for a carry-over: `max(target_year ?? current, current UTC year) + 1` (X-11). */
export function carryOverYear(idea: Pick<Idea, 'target_year'>, now: Date = new Date()): number {
  const current = now.getUTCFullYear();
  return Math.max(idea.target_year ?? current, current) + 1;
}

/**
 * The one year-option range for every target-year select (H-2): `[current UTC year .. current + 2]`
 * plus each `extra` value outside it, sorted ascending, deduplicated; never drops a default or the
 * record's own value.
 */
export function targetYearOptions(now: Date = new Date(), extra: Array<number | null | undefined> = []): number[] {
  const current = now.getUTCFullYear();
  const years = new Set<number>([current, current + 1, current + 2]);
  for (const y of extra) {
    if (typeof y === 'number' && Number.isFinite(y)) years.add(y);
  }
  return [...years].sort((a, b) => a - b);
}

export const PLAN_DRAFT_STALE_MS = 15 * 60 * 1000;

export type PlanDraftStateValue = 'idle' | 'running' | 'stale' | 'complete' | 'failed';

/** `in_progress` older than 15 minutes is `stale` (the server allows the override). */
export function planDraftState(idea: Pick<Idea, 'plan_draft'>, now: Date = new Date()): PlanDraftStateValue {
  const d = idea.plan_draft;
  if (!d) return 'idle';
  if (d.status === 'complete') return 'complete';
  if (d.status === 'failed') return 'failed';
  const started = Date.parse(d.started_at);
  if (Number.isFinite(started) && now.getTime() - started > PLAN_DRAFT_STALE_MS) return 'stale';
  return 'running';
}

/** Version token for `expected_updated_at`: the handler's `_present` returns only camelCase `updatedAt`. */
export function readUpdatedAt(idea: { updatedAt?: string; updated_at?: string }): string | undefined {
  return idea.updatedAt ?? idea.updated_at;
}
