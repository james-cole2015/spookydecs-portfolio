/**
 * Description evaluator state model (UC14, #945). Pure and framework-free so it is unit-testable.
 * The server owns every gate and derived flag (`description_check_state`, `description_robust`, ...); this
 * file only (a) answers the presentation questions the UI asks and (b) mirrors the server's description
 * normalization for the one place that needs immediate feedback before a Save.
 */
import {
  MIN_DESCRIPTION_CHARS,
  type DescriptionCheckState,
  type DescriptionPromptKey,
  type Idea,
} from '../config/lifecycle';

export const PROMPT_KEYS: DescriptionPromptKey[] = ['what', 'size', 'where', 'look'];

export const PROMPT_LABELS: Record<DescriptionPromptKey, string> = {
  what: 'What it is',
  size: 'Size',
  where: 'Where it goes',
  look: 'How it looks',
};

/** Evaluate and Confirm checklist exist only in Idea and Planning (the server refuses elsewhere). */
export function isCheckStage(status: string | undefined): boolean {
  return status === 'Idea' || status === 'Planning';
}

/** The Evaluate gate: trimmed length, the same expression as the counter (the server count is authoritative). */
export function canEvaluate(text: string | undefined | null): boolean {
  return (text ?? '').trim().length >= MIN_DESCRIPTION_CHARS;
}

export function charsToGo(text: string | undefined | null): number {
  return Math.max(0, MIN_DESCRIPTION_CHARS - (text ?? '').trim().length);
}

/**
 * Mirror of the server `description_hash` normalization (lowercase, collapse whitespace), without the hash.
 * A case-only or whitespace-only edit therefore does not read as "changed" (the server will not stale it either).
 */
export function normalizeDescription(text: string | undefined | null): string {
  return (text ?? '').split(/\s+/).filter(Boolean).join(' ').toLowerCase();
}

export type FlagSet = Partial<Record<DescriptionPromptKey, boolean>>;

const sameFlags = (a: FlagSet | undefined, b: FlagSet | undefined) => PROMPT_KEYS.every((k) => !!a?.[k] === !!b?.[k]);

export function checkState(idea: Pick<Idea, 'description_check_state'>): DescriptionCheckState {
  return idea.description_check_state ?? 'none';
}

/** The saved checklist is out of date (server-derived). The ticks stay visible but do not count. */
export function isStaleSaved(idea: Pick<Idea, 'status' | 'description_check_state'>): boolean {
  return isCheckStage(idea.status) && checkState(idea) === 'stale';
}

/**
 * Immediate feedback before a Save: the draft text differs from the saved text (server normalization) and the
 * draft ticks equal the saved ticks. Ticking in the same Save rebinds the check on the server, so a changed tick
 * means the result will NOT be stale. Never true when the server already says stale or there is nothing to stale.
 */
export function isStalePending(
  idea: Pick<Idea, 'status' | 'description' | 'description_check' | 'description_check_state'>,
  draftText: string,
  draftTicks: FlagSet,
): boolean {
  if (!isCheckStage(idea.status)) return false;
  const state = checkState(idea);
  if (state !== 'evaluated' && state !== 'manual') return false;
  if (normalizeDescription(draftText) === normalizeDescription(idea.description)) return false;
  return sameFlags(draftTicks, idea.description_check);
}

export type PromptState = 'met' | 'unmet' | 'confirmed_by_you' | 'unticked_by_you' | 'unchecked';

/**
 * One prompt row: the tick against the verdict. A tick the verdict contradicts is the user's override
 * ("confirmed by you"); an untick against a met verdict is "unticked by you". No verdict = `unchecked`.
 */
export function promptState(tick: boolean, verdictMet: boolean | undefined): PromptState {
  if (verdictMet === undefined) return 'unchecked';
  if (verdictMet && tick) return 'met';
  if (!verdictMet && !tick) return 'unmet';
  return tick ? 'confirmed_by_you' : 'unticked_by_you';
}

export const STATE_TAG: Partial<Record<PromptState, string>> = {
  confirmed_by_you: 'Confirmed by you (the check said this is not covered)',
  unticked_by_you: 'Unticked by you (the check said this is covered)',
};

/** One sentence for the held actions while the checklist is out of date (reason copy branches on state first). */
export const HELD_REASON = 'Held: your description check is out of date. Evaluate it or confirm the checklist.';

export const STALE_BANNER_SAVED =
  'You changed the description after this check. Your ticks are kept but do not count until you evaluate again, confirm the checklist, or change a tick.';
export const STALE_BANNER_PENDING =
  'You changed the description after this check. Once saved, your ticks stop counting until you evaluate again or confirm the checklist.';
