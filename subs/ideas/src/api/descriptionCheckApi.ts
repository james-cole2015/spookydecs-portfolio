/**
 * Description-check client (UC13, #945). `POST /ideas/{id}/description-check` (admin/builder, Idea/Planning,
 * judges the STORED description) and the command `description_check_confirm: true`, which is NOT a route: it is a
 * PUT-writable boolean (the server rebinds the checklist to the current text, no model call).
 *
 * The check response carries NO `item` and never moves `updated_at`, so callers refetch the idea after it.
 * `readDescriptionVerdict` is the one place that knows the verdict's wire shape (ideas-drafting DR11).
 */
import { ApiError, putIdea } from './ideasApi';
import { postIdeaAction } from './ideaAction';
import {
  reasonText,
  type DescriptionEval,
  type DescriptionPromptKey,
  type DescriptionPromptVerdict,
  type Idea,
} from '../config/lifecycle';

export interface DescriptionEvalResult {
  description_eval?: DescriptionEval;
  description_check?: Idea['description_check'];
  description_check_state?: Idea['description_check_state'];
  description_robust?: boolean;
  model_id?: string;
}

/** POST /ideas/{id}/description-check. Synchronous (about 2 to 5 s). `force` only after a 409 DESCRIPTION_UNCHANGED. */
export async function evaluateDescription(id: string, opts: { force?: boolean } = {}): Promise<DescriptionEvalResult> {
  const d = await postIdeaAction(id, 'description-check', opts.force ? { force: true } : {});
  return {
    description_eval: d?.description_eval,
    description_check: d?.description_check,
    description_check_state: d?.description_check_state,
    description_robust: typeof d?.description_robust === 'boolean' ? d.description_robust : undefined,
    model_id: d?.model_id,
  };
}

/**
 * "Confirm checklist": PUT `{ description_check_confirm: true }` with the optimistic-write guard. The server
 * rebinds the checklist to the MERGED description, so send it after the final text is saved.
 * `putIdea` adds the required id/title/season.
 */
export function confirmDescriptionCheck(
  idea: Pick<Idea, 'id' | 'title' | 'season'>,
  expectedUpdatedAt?: string,
): Promise<{ data: Idea }> {
  return putIdea(idea, { description_check_confirm: true }, { expectedUpdatedAt });
}

export interface DescriptionVerdictView {
  prompts: Partial<Record<DescriptionPromptKey, DescriptionPromptVerdict>>;
  evaluatedAt?: string;
  modelId?: string;
  /** Server-derived: the stored verdict was made against the current text. */
  current: boolean;
}

const KEYS: DescriptionPromptKey[] = ['what', 'size', 'where', 'look'];

/** The stored verdict, or null when the idea has none (or only unreadable data). Tolerates partial verdicts. */
export function readDescriptionVerdict(idea: Pick<Idea, 'description_eval' | 'description_eval_current'>): DescriptionVerdictView | null {
  const ev = idea.description_eval as unknown;
  if (!ev || typeof ev !== 'object') return null;
  const raw = (ev as { prompts?: unknown }).prompts;
  if (!raw || typeof raw !== 'object') return null;
  const prompts: DescriptionVerdictView['prompts'] = {};
  for (const k of KEYS) {
    const p = (raw as Record<string, unknown>)[k] as { met?: unknown; reason?: unknown } | undefined;
    if (p && typeof p === 'object' && typeof p.met === 'boolean') {
      prompts[k] = { met: p.met, reason: typeof p.reason === 'string' ? p.reason : '' };
    }
  }
  if (Object.keys(prompts).length === 0) return null;
  const e = ev as { evaluated_at?: unknown; model_id?: unknown };
  return {
    prompts,
    evaluatedAt: typeof e.evaluated_at === 'string' ? e.evaluated_at : undefined,
    modelId: typeof e.model_id === 'string' ? e.model_id : undefined,
    current: idea.description_eval_current === true,
  };
}

/** True for the 409 that asks for `force: true`; `evaluated_at` is carried for the message. */
export function unchangedInfo(e: unknown): { evaluatedAt?: string } | null {
  if (!(e instanceof ApiError)) return null;
  const hit = e.code === 'DESCRIPTION_UNCHANGED' ? e.details : e.reasons.find((r) => r.code === 'DESCRIPTION_UNCHANGED');
  if (!hit) return null;
  const at = (hit as { evaluated_at?: unknown }).evaluated_at;
  return { evaluatedAt: typeof at === 'string' ? at : undefined };
}

/** Copy for the route's refusals in the card's voice (approved mockup); everything else goes through REASON_COPY. */
const PANEL_COPY: Record<string, string> = {
  MODEL_NOT_CONFIGURED: 'Evaluation is not set up here yet. You can still tick the boxes yourself.',
  GUARDRAIL_INTERVENED: 'A safety filter blocked this check. Reword the description and try again, or tick the boxes yourself.',
  STAGE_NOT_ALLOWED: 'Evaluate is only available while an idea is in Idea or Planning.',
};

/**
 * One sentence for any failure of the check or the confirm: 429 (demo quota, code-less), 403/404 from a route that
 * is not live on this environment, and every coded refusal through the card copy / REASON_COPY.
 */
export function descriptionCheckErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return 'Igor is busy. Try again in a minute.';
    const first = err.reasons[0];
    if (first) {
      const own = PANEL_COPY[first.code];
      if (own) return own;
      return reasonText(first);
    }
    if (err.status === 403) return 'Evaluate is not available here yet. You can still tick the boxes yourself.';
    if (err.status === 404) return 'This idea no longer exists.';
    return err.message || 'The check did not finish. Try again.';
  }
  return err instanceof Error ? err.message : 'Something went wrong';
}
