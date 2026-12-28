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
  where: boolean;
  look: boolean;
  /** Server-stamped; the UI never sends it. */
  attested_at?: string;
}

export type DescriptionUnmet = 'what' | 'size' | 'where' | 'look' | 'length';

export interface PlanGap {
  code: GapCode | string;
  step_id?: string;
  field?: string;
}

export type ReviewReason = 'stale' | 'carry_over' | 'target_passed' | null;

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

  proposals?: Proposal[];
  /** Absent = zero. */
  proposal_counts?: ProposalCounts;
  /** Never sent. */
  proposals_rev?: number;
  plan_draft?: PlanDraft;

  // Derived, read-only (C4, C5)
  plan_ready?: boolean;
  plan_gaps?: PlanGap[];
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
  | 'NO_STEPS'
  | 'STEP_NEEDS_EST'
  | 'STEP_NEEDS_LOCATION'
  | 'DEP_UNRESOLVED'
  | 'MATERIALS_UNSET'
  | 'TARGET_YEAR_MISSING';

/** The six plan-ready criteria, in display order (C2). */
export const GAP_CODES: GapCode[] = [
  'NO_STEPS',
  'STEP_NEEDS_EST',
  'STEP_NEEDS_LOCATION',
  'DEP_UNRESOLVED',
  'MATERIALS_UNSET',
  'TARGET_YEAR_MISSING',
];

export const GAP_LABELS: Record<GapCode, string> = {
  NO_STEPS: 'Add at least one step',
  STEP_NEEDS_EST: 'Every open step needs a time estimate',
  STEP_NEEDS_LOCATION: 'Every open step needs a location',
  DEP_UNRESOLVED: 'A step depends on a step that does not exist',
  MATERIALS_UNSET: 'List the materials, or mark "no materials"',
  TARGET_YEAR_MISSING: 'Pick a target year',
};

/** Refusal reason code (ideas-model C3 + drafting) -> sentence. `{param}` placeholders come from the reason. */
export const REASON_COPY: Record<string, string> = {
  TARGET_YEAR_REQUIRED: 'Pick a target year first.',
  TARGET_YEAR_PAST: 'The target year cannot be in the past.',
  DESCRIPTION_NOT_ROBUST: 'The description is not detailed enough yet.',
  STEP_REQUIRED: 'Add at least one step.',
  NOT_PLAN_READY: 'The plan is not ready: some steps or materials are incomplete.',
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

/**
 * How many of the six plan-ready criteria are met (C2). A criterion is met when its gap code is
 * absent from `plan_gaps`. With no steps the three per-step criteria cannot be met (the server
 * reports only NO_STEPS), so they count as unmet.
 */
export function readinessFraction(
  planGaps: PlanGap[] | undefined | null,
  stepCount: number,
): { met: number; total: number; fraction: number } {
  const present = new Set((planGaps ?? []).map((g) => g.code));
  const perStep: string[] = ['STEP_NEEDS_EST', 'STEP_NEEDS_LOCATION', 'DEP_UNRESOLVED'];
  let met = 0;
  for (const code of GAP_CODES) {
    if (present.has(code)) continue;
    if (stepCount <= 0 && perStep.includes(code)) continue;
    met += 1;
  }
  return { met, total: GAP_CODES.length, fraction: met / GAP_CODES.length };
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
