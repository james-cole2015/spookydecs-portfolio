// Pure grouping/copy for the stale review screen (#928). The server owns `review_reason` (C5);
// nothing here recomputes staleness.
import type { ChipColor } from '@spookydecs/ui';
import type { Idea, ReviewReason } from '../../config/lifecycle';

export type Reason = Exclude<ReviewReason, null | undefined>;

/** Display order: stale, then carry-over, then target passed. */
export const REASON_ORDER: Reason[] = ['stale', 'carry_over', 'target_passed'];

export const REASON_LABEL: Record<Reason, string> = {
  stale: 'Stale',
  carry_over: 'Carry-over',
  target_passed: 'Target passed',
};

/** Data for `<StatusChip colorMap>`: Stale amber, Carry-over blue, Target passed red (approved addendum). */
export const REASON_COLOR: Record<string, ChipColor> = {
  Stale: 'warning',
  'Carry-over': 'primary',
  'Target passed': 'danger',
};

export const REASON_GROUP_HELP: Record<Reason, string> = {
  stale: 'No human touch in 12 months. Keep it, plan it, or pass on it.',
  carry_over: 'Unfinished builds from a closed season. Send them back to planning or pass.',
  target_passed: 'The planned year has gone by. Carry the plan forward, plan it, or pass.',
};

export type ReviewAction = 'keep' | 'plan' | 'pass' | 'sendBack' | 'carry';

/** Which actions each reason offers (H-3). "Keep building" is intentionally absent. */
export const REASON_ACTIONS: Record<Reason, ReviewAction[]> = {
  stale: ['keep', 'plan', 'pass'],
  carry_over: ['sendBack', 'pass'],
  target_passed: ['carry', 'plan', 'pass'],
};

export function isReason(v: unknown): v is Reason {
  return v === 'stale' || v === 'carry_over' || v === 'target_passed';
}

/** Ideas with a server `review_reason`, bucketed by reason (order preserved within a bucket). */
export function groupByReason(ideas: Idea[]): Record<Reason, Idea[]> {
  const out: Record<Reason, Idea[]> = { stale: [], carry_over: [], target_passed: [] };
  for (const idea of ideas) {
    if (isReason(idea.review_reason)) out[idea.review_reason].push(idea);
  }
  return out;
}

/** One-line "why is this here" text. The computed year is passed in, never hard-coded. */
export function whyText(reason: Reason, idea: Pick<Idea, 'target_year'>): string {
  switch (reason) {
    case 'stale':
      return 'Not touched in over 12 months.';
    case 'carry_over':
      return idea.target_year
        ? `Still building after the season closed. Target year ${idea.target_year}.`
        : 'Still building after the season closed.';
    case 'target_passed':
      return idea.target_year ? `Target year ${idea.target_year} has passed.` : 'The target year has passed.';
  }
}

export function touchedText(lastTouchedAt: string | undefined, format: (iso?: string | null) => string): string {
  const f = lastTouchedAt ? format(lastTouchedAt) : '';
  return f ? `Last touched ${f}` : 'No touch recorded';
}

export function warningText(w: { code: string; [k: string]: unknown }): string {
  if (w.code === 'TARGET_YEAR_MISMATCH') return 'The target year does not match the planned build year.';
  return `Saved with a note: ${w.code}`;
}
