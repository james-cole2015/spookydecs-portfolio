/**
 * Steps-check client (UC12, #943). `POST /ideas/{id}/steps-check` (admin/builder, Idea/Planning) and the
 * override, which is NOT a route: it is the PUT-writable boolean `steps_attested` (the server stamps
 * `steps_override`). A new module, not an `ideasApi.ts` edit (UC2 is closed; `proposalsApi.ts` is the precedent).
 *
 * The check response carries NO `item` (and never moves `updated_at`), so callers refetch the idea after it.
 * The PUT moves `updated_at`; adopt `data.updatedAt` from the PUT response.
 */
import { ApiError, getEndpoint, putIdea, type ApiErrorDetails } from './ideasApi';
import { readUpdatedAt, reasonText, type Idea, type StepsCheck, type StepsGateState } from '../config/lifecycle';

export interface StepsCheckResult {
  steps_check: StepsCheck;
  steps_check_current: boolean;
  steps_gate_ok: boolean;
  steps_gate_state: StepsGateState;
  model_id?: string;
}

/** POST /ideas/{id}/steps-check. Synchronous in v1 (observed 2 to 5 s). `force` only after a 409 STEPS_UNCHANGED. */
export async function checkSteps(id: string, opts: { force?: boolean } = {}): Promise<StepsCheckResult> {
  const response = await fetch(await getEndpoint(`/${encodeURIComponent(id)}/steps-check`), {
    method: 'POST',
    headers: window.SpookyAuth.buildHeaders(),
    body: JSON.stringify(opts.force ? { force: true } : {}),
  });
  if (response.status === 401) {
    await window.SpookyAuth.redirectToLogin();
    throw new Error('Your session has expired. Redirecting to login…');
  }
  const isJson = response.headers.get('content-type')?.includes('application/json');
  const json = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    const message = json?.error || json?.message || `HTTP ${response.status}: ${response.statusText}`;
    const details = json?.details && typeof json.details === 'object' ? (json.details as ApiErrorDetails) : undefined;
    throw new ApiError(message, response.status, details);
  }
  const d = json && typeof json === 'object' && 'data' in json ? json.data : json;
  return {
    steps_check: d?.steps_check,
    steps_check_current: d?.steps_check_current === true,
    steps_gate_ok: d?.steps_gate_ok === true,
    steps_gate_state: d?.steps_gate_state,
    model_id: d?.model_id,
  };
}

/**
 * Set or clear the user's confirmation: PUT `{ steps_attested }` with the optimistic-write guard. Booleans only.
 * Send it AFTER the final steps: the server binds the override to the hash of the merged steps.
 */
export function setStepsAttested(
  idea: Pick<Idea, 'id' | 'title' | 'season' | 'updatedAt' | 'updated_at'>,
  attested: boolean,
): Promise<{ data: Idea }> {
  return putIdea(idea, { steps_attested: attested }, { expectedUpdatedAt: readUpdatedAt(idea) });
}

/** True for the 409 that asks for `force: true`. */
export function isStepsUnchanged(e: { code?: string; reasons?: Array<{ code: string }> }): boolean {
  return e.code === 'STEPS_UNCHANGED' || !!e.reasons?.some((r) => r.code === 'STEPS_UNCHANGED');
}

/** Copy for the check route's refusals, in the panel's voice (approved mockup). Everything else goes through reasonText. */
const PANEL_COPY: Record<string, string> = {
  MODEL_NOT_CONFIGURED: 'Step checks are not set up here yet. You can still confirm the steps yourself.',
  GUARDRAIL_INTERVENED: 'A safety filter blocked this check. Reword the steps and try again, or confirm them yourself.',
};

/**
 * One sentence for any failure of the check or the override call: 429 (demo quota, code-less), the code-less demo
 * 400 "AI input too large", and every coded refusal through REASON_COPY / the panel copy.
 */
export function stepsCheckErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return 'Igor is busy. Try again in a minute.';
    const first = err.reasons[0];
    if (first) {
      const own = PANEL_COPY[first.code];
      if (own) return own;
      return reasonText(first);
    }
    return err.message || 'The check did not finish. Try again.';
  }
  return err instanceof Error ? err.message : 'Something went wrong';
}
