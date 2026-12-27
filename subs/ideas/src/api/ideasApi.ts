/**
 * Ideas API client — typed port of the vanilla js/utils/ideas-api.js.
 *
 * Framework-agnostic: calls `window.SpookyConfig`/`window.SpookyAuth` directly
 * (SpookyConfig.get() is cached, and ConfigProvider warms it at boot). The
 * `success/data` response unwrapping and 401→redirect are preserved exactly.
 */
import type { Idea, Cost } from '../config/ideasConfig';
import type { Idea as IdeaV2 } from '../config/lifecycle';
import { readUpdatedAt } from '../config/lifecycle';

function auth() {
  return window.SpookyAuth;
}

/** One normalized refusal reason (ideas-model C3 / drafting), whichever shape the server used. */
export interface GateReason {
  code: string;
  message?: string;
  unmet?: string[];
  [key: string]: unknown;
}

export interface ApiErrorDetails {
  code?: string;
  transition?: string;
  reasons?: GateReason[];
  unmet?: string[];
  [key: string]: unknown;
}

/**
 * HTTP error that keeps the server envelope (UC2). `reasons` normalizes BOTH refusal shapes (X-03):
 * ideas-model `details:{code:'GATE_FAILED', reasons:[...]}` and drafting's flat
 * `details:{code, unmet}` (with or without its one-element `reasons[]`).
 */
export class ApiError extends Error {
  status: number;
  code?: string;
  details?: ApiErrorDetails;
  reasons: GateReason[];

  constructor(message: string, status: number, details?: ApiErrorDetails) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.code = details?.code;
    this.reasons = normalizeReasons(message, details);
  }

  /** 409 STALE_WRITE: the server's current version token (handler sends snake `updated_at`; camel tolerated). */
  get currentUpdatedAt(): string | undefined {
    return details409(this.details);
  }
}

function details409(d?: ApiErrorDetails): string | undefined {
  if (!d) return undefined;
  return readUpdatedAt({ updatedAt: d.updatedAt as string | undefined, updated_at: d.updated_at as string | undefined });
}

/** Drop `target_year: null` (server 400s on null; omit the key instead). Returns a shallow copy. */
export function stripNullTargetYear<T extends Record<string, unknown>>(body: T): T {
  if (body && 'target_year' in body && (body.target_year === null || body.target_year === undefined)) {
    const { target_year: _t, ...rest } = body;
    return rest as T;
  }
  return body;
}

export function normalizeReasons(message: string, details?: ApiErrorDetails): GateReason[] {
  if (!details) return [];
  if (Array.isArray(details.reasons) && details.reasons.length > 0) return details.reasons;
  if (details.code) return [{ ...details, code: details.code, message }];
  return [];
}

type Parsed = { data: any; warnings: any[] };

async function parseResponse(response: Response): Promise<Parsed> {
  if (response.status === 401) {
    // Mid-session token expiry — bounce to login, then throw so callers surface an
    // error rather than silently collapsing to []. AuthGate blocks unauthenticated
    // visitors at boot, so reaching here means a valid session went stale (#513).
    await auth().redirectToLogin();
    throw new Error('Your session has expired. Redirecting to login…');
  }

  const contentType = response.headers.get('content-type');

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
    let details: ApiErrorDetails | undefined;
    if (contentType?.includes('application/json')) {
      const errorData = await response.json();
      errorMessage = errorData.error || errorData.message || errorMessage;
      if (errorData.details && typeof errorData.details === 'object') details = errorData.details;
    }
    throw new ApiError(errorMessage, response.status, details);
  }

  if (contentType?.includes('application/json')) {
    const json = await response.json();
    if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
      // `warnings` is a TOP-LEVEL key beside `data` (X-12), not under details.
      return { data: json.data, warnings: Array.isArray(json.warnings) ? json.warnings : [] };
    }
    return { data: json, warnings: [] };
  }

  return { data: null, warnings: [] };
}

async function handleResponse(response: Response): Promise<any> {
  return (await parseResponse(response)).data;
}

/**
 * `/ideas` URL with `?schema=2` appended once (C1/D26), so every call gets the v2 view.
 * Pass a sub-path (`/${id}/tidy`) so the query string stays at the end. No argument = the
 * collection URL. Exported for proposalsApi / lifecycleApi: never copy it.
 */
export async function getEndpoint(path = ''): Promise<string> {
  const { API_ENDPOINT } = await window.SpookyConfig.get();
  return `${API_ENDPOINT}/ideas${path}?schema=2`;
}

async function getApiBase(): Promise<string> {
  const { API_ENDPOINT } = await window.SpookyConfig.get();
  return API_ENDPOINT;
}

// GET all ideas
export async function listIdeas(): Promise<Idea[]> {
  const endpoint = await getEndpoint();
  const response = await fetch(endpoint, { method: 'GET', headers: auth().buildHeaders() });
  const data = await handleResponse(response);
  return Array.isArray(data) ? data : data?.ideas || [];
}

// GET single idea by id — cheap polling target; falls back to the list scan.
export async function getIdea(id: string): Promise<Idea | null> {
  try {
    const response = await fetch(await getEndpoint(`/${encodeURIComponent(id)}`), {
      method: 'GET',
      headers: auth().buildHeaders(),
    });
    if (response.status === 404) return null;
    if (response.ok) return await handleResponse(response);
  } catch {
    // route unavailable — fall through to the list scan
  }
  const ideas = await listIdeas();
  return ideas.find((i) => i.id === id) || null;
}

// POST /ideas/{id}/enrich — kick off async agent enrichment (returns 202 body)
export async function startEnrichment(id: string): Promise<any> {
  const response = await fetch(await getEndpoint(`/${encodeURIComponent(id)}/enrich`), {
    method: 'POST',
    headers: auth().buildHeaders(),
  });
  return await handleResponse(response);
}

// POST /ideas/{id}/review-instructions — advisory Bedrock quality check on
// build_instructions (#598), synchronous, fires once per Move-to-Workbench click.
export async function reviewBuildInstructions(id: string): Promise<any> {
  const response = await fetch(await getEndpoint(`/${encodeURIComponent(id)}/review-instructions`), {
    method: 'POST',
    headers: auth().buildHeaders(),
  });
  return await handleResponse(response);
}

// POST create new idea
// Handler returns `data: { id, item }` (the created idea is `item`).
export async function createIdea(body: Partial<Idea>): Promise<{ id: string; item: IdeaV2; [k: string]: any }> {
  const endpoint = await getEndpoint();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: auth().buildHeaders(),
    body: JSON.stringify(stripNullTargetYear(body as Record<string, unknown>)),
  });
  return await handleResponse(response);
}

// PUT update existing idea (id must be in body)
export async function updateIdea(body: Partial<Idea> & { id: string }): Promise<any> {
  const endpoint = await getEndpoint();
  const response = await fetch(endpoint, {
    method: 'PUT',
    headers: auth().buildHeaders(),
    body: JSON.stringify(stripNullTargetYear(body as Record<string, unknown>)),
  });
  return await handleResponse(response);
}

// GET all finance cost records linked to an idea
export async function getIdeaCosts(ideaId: string): Promise<Cost[]> {
  const base = await getApiBase();
  const response = await fetch(
    `${base}/finance/costs?related_idea_id=${encodeURIComponent(ideaId)}`,
    { method: 'GET', headers: auth().buildHeaders() },
  );
  const data = await handleResponse(response);
  return Array.isArray(data) ? data : data?.costs || [];
}

// POST create a new finance cost record linked to an idea
export async function createIdeaCost(ideaId: string, body: Record<string, unknown>): Promise<any> {
  const base = await getApiBase();
  const response = await fetch(`${base}/finance/costs`, {
    method: 'POST',
    headers: auth().buildHeaders(),
    body: JSON.stringify({ ...body, related_idea_id: ideaId }),
  });
  return await handleResponse(response);
}

// POST finalize a receipt image after a cost links to it (#855). Finance's handler
// moves the file pending -> processed, appends cost_ids to the image record and
// rewrites receipt_data on any cost that already exists. Returns the response
// (new_s3_key / cloudfront_url) or null on failure (best-effort, never throws).
export async function updateReceiptImage(imageId: string, costIds: string[]): Promise<any | null> {
  try {
    const base = await getApiBase();
    const response = await fetch(`${base}/finance/images/update`, {
      method: 'POST',
      headers: auth().buildHeaders(),
      body: JSON.stringify({ image_id: imageId, cost_ids: costIds }),
    });
    return await handleResponse(response);
  } catch (err) {
    console.error('[855] Receipt image finalize failed:', err);
    return null;
  }
}

// POST create an item record in the items table
export async function createItem(body: Record<string, unknown>): Promise<any> {
  const base = await getApiBase();
  const response = await fetch(`${base}/items`, {
    method: 'POST',
    headers: auth().buildHeaders(),
    body: JSON.stringify(body),
  });
  return await handleResponse(response);
}

// Full-update PUT (not PATCH: the PATCH route only accepts core fields). #616 uses it to clear needs_photo.
export async function updateItem(itemId: string, body: Record<string, unknown>): Promise<any> {
  const base = await getApiBase();
  const response = await fetch(`${base}/items/${itemId}`, {
    method: 'PUT',
    headers: auth().buildHeaders(),
    body: JSON.stringify(body),
  });
  return await handleResponse(response);
}

// GET all photos linked to an idea (via images table GSI)
export async function getIdeaPhotos(ideaId: string, photoType?: string): Promise<any[]> {
  const base = await getApiBase();
  const params = new URLSearchParams({ idea_id: ideaId });
  if (photoType) params.set('photo_type', photoType);
  const response = await fetch(`${base}/admin/images?${params}`, {
    method: 'GET',
    headers: auth().buildHeaders(),
  });
  const data = await handleResponse(response);
  return Array.isArray(data) ? data : data?.photos || [];
}

// DELETE idea via cascade endpoint — removes associated costs + photos then the idea.
export async function deleteIdea(id: string): Promise<any> {
  const response = await fetch(await getEndpoint(`/${encodeURIComponent(id)}/cascade`), {
    method: 'DELETE',
    headers: auth().buildHeaders(),
  });
  return await handleResponse(response);
}

// GET preview of records that would be deleted with the idea (no side effects)
export async function previewIdeaCascade(id: string): Promise<any> {
  const response = await fetch(await getEndpoint(`/${encodeURIComponent(id)}/cascade`), {
    method: 'GET',
    headers: auth().buildHeaders(),
  });
  return await handleResponse(response);
}

// ---------------------------------------------------------------------------
// v2 additions (#764, UC2)
// ---------------------------------------------------------------------------

/** Typed v2 views of the same calls (additive; the legacy signatures above are unchanged). */
export async function listIdeasV2(): Promise<IdeaV2[]> {
  return (await listIdeas()) as unknown as IdeaV2[];
}
export async function getIdeaV2(id: string): Promise<IdeaV2 | null> {
  return (await getIdea(id)) as unknown as IdeaV2 | null;
}

export interface Warning {
  code: string;
  [key: string]: unknown;
}

/**
 * PUT /ideas with `id` in the body; returns `{ data, warnings }` (top-level `warnings`, X-12). Throws ApiError.
 * The handler responds `data: { item: <idea> }`; `data` here is the unwrapped idea (`item`).
 * `target_year: null` is dropped from the body (server 400s on null).
 */
export async function updateIdeaFull(
  body: Record<string, unknown> & { id: string },
): Promise<{ data: IdeaV2; warnings: Warning[] }> {
  const response = await fetch(await getEndpoint(), {
    method: 'PUT',
    headers: auth().buildHeaders(),
    body: JSON.stringify(stripNullTargetYear(body)),
  });
  const { data, warnings } = await parseResponse(response);
  return { data: (data?.item ?? data) as IdeaV2, warnings };
}

const IDENTITY_KEYS = ['id', 'title', 'season'] as const;

/**
 * PUT body for `putIdea` (N-10): the patch first, then `id`/`title`/`season` from `current` so a
 * patch can never override identity; `expected_updated_at` only when asked.
 */
export function buildPutBody(
  current: Pick<IdeaV2, 'id' | 'title' | 'season'>,
  patch: Record<string, unknown>,
  opts?: { expectedUpdatedAt?: string },
): Record<string, unknown> & { id: string } {
  const body: Record<string, unknown> = { ...patch };
  for (const k of IDENTITY_KEYS) body[k] = current[k];
  if (opts?.expectedUpdatedAt) body.expected_updated_at = opts.expectedUpdatedAt;
  return body as Record<string, unknown> & { id: string };
}

/**
 * The shared writer for every PUT that is not the edit page's full allow-list save (Pass, Restore,
 * carry-over, stage actions). The server's validate_payload 400s without title and season.
 */
export function putIdea(
  current: Pick<IdeaV2, 'id' | 'title' | 'season'>,
  patch: Record<string, unknown>,
  opts?: { expectedUpdatedAt?: string },
): Promise<{ data: IdeaV2; warnings: Warning[] }> {
  return updateIdeaFull(buildPutBody(current, patch, opts));
}
