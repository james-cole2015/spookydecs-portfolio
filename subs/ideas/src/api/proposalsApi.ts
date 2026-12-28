/**
 * Drafting API client (#927): the only file that knows the proposals / tidy / draft-plan routes
 * (ideas-drafting DR2, DR4, DR5). URLs come from `getEndpoint` (ideasApi), never rebuilt here.
 * Throws `ApiError` with the DR1 envelope (`reasons[]`).
 */
import { ApiError, getEndpoint, type ApiErrorDetails } from './ideasApi';
import type { Idea, PlanDraft, Proposal } from '../config/lifecycle';

export interface AcceptedRow {
  proposal_id: string;
  kind?: string;
  step_id?: string;
}
export interface FailedRow {
  proposal_id: string;
  code: string;
  message?: string;
}

/** Accept / reject success body. `item` is the re-read idea (camelCase `updatedAt`, D55). */
export interface ResolveResult {
  accepted: AcceptedRow[];
  rejected: AcceptedRow[];
  failed: FailedRow[];
  item?: Idea;
}

export interface TidyGap {
  topic: string;
  question: string;
  step_id?: string;
}
export interface TidyResult {
  proposals: Proposal[];
  skipped: Array<{ reason: string; detail?: string }>;
  gaps: TidyGap[];
  prompt_coverage: Record<string, boolean>;
  model_id?: string;
}

async function call(path: string, body: Record<string, unknown>): Promise<any> {
  const response = await fetch(await getEndpoint(path), {
    method: 'POST',
    headers: window.SpookyAuth.buildHeaders(),
    body: JSON.stringify(body),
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
  return json && typeof json === 'object' && 'data' in json ? json.data : json;
}

const base = (id: string) => `/${encodeURIComponent(id)}`;

/** POST /ideas/{id}/proposals/accept: 1..100 ids, ONE call (accept bumps updatedAt, adopt `data.item`). */
export async function acceptProposals(id: string, proposalIds: string[]): Promise<ResolveResult> {
  const d = await call(`${base(id)}/proposals/accept`, { proposal_ids: proposalIds });
  return { accepted: d?.accepted ?? [], rejected: [], failed: d?.failed ?? [], item: d?.item };
}

/** POST /ideas/{id}/proposals/reject: never moves updatedAt. */
export async function rejectProposals(id: string, proposalIds: string[]): Promise<ResolveResult> {
  const d = await call(`${base(id)}/proposals/reject`, { proposal_ids: proposalIds });
  return { accepted: [], rejected: d?.rejected ?? [], failed: d?.failed ?? [], item: d?.item };
}

/** POST /ideas/{id}/tidy: synchronous, no `item` in the response (refetch after). `force` only after ALREADY_PROCESSED. */
export async function tidy(id: string, opts: { force?: boolean } = {}): Promise<TidyResult> {
  const d = await call(`${base(id)}/tidy`, opts.force ? { force: true } : {});
  return {
    proposals: d?.proposals ?? [],
    skipped: d?.skipped ?? [],
    gaps: d?.gaps ?? [],
    prompt_coverage: d?.prompt_coverage ?? {},
    model_id: d?.model_id,
  };
}

/** POST /ideas/{id}/draft-plan: 202 async; the caller polls `plan_draft.status`. */
export async function startDraftPlan(id: string): Promise<PlanDraft | undefined> {
  const d = await call(`${base(id)}/draft-plan`, {});
  return d?.plan_draft;
}
