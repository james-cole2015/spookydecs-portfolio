/**
 * Deployments API client — typed port of the vanilla deployment-api.js.
 *
 * Framework-agnostic: calls `window.SpookyConfig`/`window.SpookyAuth` directly
 * (SpookyConfig.get() is cached, and ConfigProvider warms it at boot). Role
 * gating (`hasMinRole`) and the `success/data` response shape are preserved
 * exactly from the original.
 */

import { getSeasonBucketForDate } from '../config/deploymentsConfig';

function auth() {
  return window.SpookyAuth;
}

async function getConfig() {
  return await window.SpookyConfig.get();
}

export async function getItemsAdminUrl(): Promise<string> {
  const cfg = await getConfig();
  return (cfg.ITEMS_ADMIN as string) || '';
}

/** API error that keeps the response `details` (e.g. the 409 unresolved-decoration list, #714). */
export class ApiError extends Error {
  status: number;
  details?: any;
  constructor(message: string, status: number, details?: any) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function apiCall(
  endpoint: string,
  method: string = 'GET',
  body: unknown = null,
): Promise<any> {
  const { API_ENDPOINT } = await getConfig();
  const url = `${API_ENDPOINT}${endpoint}`;
  const options: RequestInit = { method, headers: auth().buildHeaders() };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  if (response.status === 401) {
    await auth().redirectToLogin();
    return null;
  }
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new ApiError(errorData.error || `API error: ${response.status}`, response.status, errorData.details);
  }
  return await response.json();
}

// Deployments

export interface DeploymentFilters {
  season?: string;
  year?: number | string;
  status?: string;
}

export async function listDeployments(filters: DeploymentFilters = {}): Promise<any> {
  let endpoint = '/deployments';
  const params = new URLSearchParams();
  if (filters.season) params.append('season', filters.season);
  if (filters.year) params.append('year', String(filters.year));
  if (filters.status) params.append('status', filters.status);
  if (params.toString()) endpoint += `?${params.toString()}`;
  return await apiCall(endpoint);
}

export async function getDeployment(deploymentId: string, include: string[] = []): Promise<any> {
  let endpoint = `/deployments/${deploymentId}`;
  if (include.length > 0) endpoint += `?include=${include.join(',')}`;
  return await apiCall(endpoint);
}

export async function createDeployment(deploymentData: unknown): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall('/deployments', 'POST', deploymentData);
}

/** Builder override of the inferred start date (#643). `startDate` is YYYY-MM-DD. */
export async function updateDeploymentStartDate(deploymentId: string, startDate: string): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}`, 'PUT', { start_date: startDate });
}

export async function checkDeploymentExists(
  season: string,
  year: number | string,
): Promise<boolean> {
  try {
    const response = await listDeployments({ season, year });
    return response.data && response.data.length > 0;
  } catch (error) {
    console.error('Error checking deployment existence:', error);
    return false;
  }
}

export async function completeDeployment(deploymentId: string): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/complete`, 'POST');
}

export type StagedDecision = 'not_deployed' | 'needs_repair';

export interface StagedDecorationResolution {
  decision: StagedDecision;
  repair_record_id?: string;
}

export interface UnresolvedDecoration {
  item_id: string;
  short_name?: string;
  class_type?: string;
  status?: string;
  staging_id?: string;
  tote_id?: string | null;
}

export interface DecidedDecoration {
  item_id: string;
  short_name?: string;
  class_type?: string;
  decision: StagedDecision;
  repair_record_id?: string | null;
}

export interface StagingSummary {
  staged: number;
  placed: number;
  resolved: number;
  not_deployed: number;
  needs_repair: number;
  unresolved: number;
  unresolved_items: UnresolvedDecoration[];
  resolved_items: DecidedDecoration[];
  rejected_resolutions?: { item_id: string; reason: string }[];
}

export type RepairCriticality = 'low' | 'medium' | 'high' | 'critical';

export interface RepairRecordInput {
  item_id: string;
  title: string;
  description: string;
  performed_by: string;
  criticality?: RepairCriticality;
}

/**
 * Create a scheduled repair record through the maintenance API (#714). Returns its record_id.
 * Repair is orthogonal to item status (maintenance.repair_data syncs via the items consumer).
 */
export async function createRepairRecord(input: RepairRecordInput): Promise<string> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  const res = await apiCall('/admin/maintenance-records', 'POST', {
    ...input,
    record_type: 'repair',
    status: 'scheduled',
    // The maintenance API 400s on open records without a season bucket (#877).
    date_scheduled: getSeasonBucketForDate(),
  });
  const recordId = res?.data?.record_id;
  if (!recordId) throw new Error('Repair record created but no record_id was returned');
  return recordId;
}

/**
 * Record "Not deployed" / "Needs repair" decisions without completing (#714). Same route as
 * completeDeployment with `resolve_only`, so there is no extra API Gateway route. Returns the
 * refreshed summary.
 */
export async function resolveStagedDecorations(
  deploymentId: string,
  resolutions: Record<string, StagedDecorationResolution>,
): Promise<StagingSummary> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  const res = await apiCall(`/deployments/${deploymentId}/complete`, 'POST', { resolutions, resolve_only: true });
  const summary: StagingSummary = res.data.summary;
  if (summary.rejected_resolutions?.length) {
    throw new Error(summary.rejected_resolutions.map((r) => `${r.item_id}: ${r.reason}`).join('; '));
  }
  return summary;
}

// Historical Deployments

export async function listHistoricalDeployments(): Promise<any> {
  return await apiCall('/deployments/historical');
}

export async function getHistoricalDeployment(deploymentId: string): Promise<any> {
  return await apiCall(`/deployments/historical/${deploymentId}`);
}

// Graph (#466) — live-derived topology for an active (non-archived) deployment.
// Archived deployments use getHistoricalDeployment's `graph` key instead
// (snapshot-or-live-derive fallback, resolved server-side).
export async function getDeploymentGraph(deploymentId: string): Promise<any> {
  return await apiCall(`/deployments/${deploymentId}/graph`);
}

// Assistant (#639) — read-only Lambda that returns a reviewable proposal; the browser applies it
// through the routes above. Unavailability (network, 5xx, 403, missing route) is signalled with
// AssistantUnavailableError so the panel can fall back to the manual picker.

export class AssistantUnavailableError extends Error {}

/** A 504 or client-side timeout: Lurch is healthy but this request was slow (#641). Retryable. */
export class AssistantTimeoutError extends Error {}

const ASSISTANT_TIMEOUT_MS = 30000;

export async function postAssistant(
  deploymentId: string,
  zone: string,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  const { API_ENDPOINT } = await getConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASSISTANT_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${API_ENDPOINT}/deployments/${deploymentId}/assistant`, {
      method: 'POST',
      headers: auth().buildHeaders(),
      body: JSON.stringify({ zone, messages }),
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new AssistantTimeoutError('That took too long. Try again, or narrow the request.');
    throw new AssistantUnavailableError('The assistant did not respond');
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 401) {
    await auth().redirectToLogin();
    return null;
  }
  if (response.status === 504) {
    throw new AssistantTimeoutError('That took too long. Try again, or narrow the request.');
  }
  if (response.status >= 500 || response.status === 403 || response.status === 404) {
    throw new AssistantUnavailableError(`Assistant unavailable (${response.status})`);
  }
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.error || `API error: ${response.status}`);
  return json;
}

// Items

export interface ItemFilters {
  season?: string;
  class?: string;
  class_type?: string;
  status?: string;
  search?: string;
  connection_building?: string | boolean;
  exclude_deployment?: string;
}

export async function searchItems(filters: ItemFilters = {}): Promise<any> {
  let endpoint = '/items';
  const params = new URLSearchParams();
  if (filters.season) params.append('season', filters.season);
  if (filters.class) params.append('class', filters.class);
  if (filters.class_type) params.append('class_type', filters.class_type);
  if (filters.status) params.append('status', filters.status);
  if (filters.search) params.append('search', filters.search);
  if (filters.connection_building) params.append('connection_building', String(filters.connection_building));
  if (filters.exclude_deployment) params.append('exclude_deployment', filters.exclude_deployment);
  if (params.toString()) endpoint += `?${params.toString()}`;
  return await apiCall(endpoint);
}

export async function getItem(itemId: string): Promise<any> {
  return await apiCall(`/items/${itemId}`);
}

// Connections

export async function getAvailablePorts(deploymentId: string, zoneCode: string): Promise<any> {
  return await apiCall(`/deployments/${deploymentId}/zones/${zoneCode}/ports`);
}

export async function createConnection(deploymentId: string, connectionData: unknown): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/connections`, 'POST', connectionData);
}

export async function removeConnection(deploymentId: string, connectionId: string): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/connections/${connectionId}`, 'DELETE');
}

export async function updateConnection(
  deploymentId: string,
  connectionId: string,
  updates: unknown,
): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  console.log('[deployments-api] updateConnection:', { deploymentId, connectionId, updates });
  return await apiCall(`/deployments/${deploymentId}/connections/${connectionId}`, 'PATCH', updates);
}

/**
 * Move mode of PATCH /connections/{cid} (C9, #695): atomically re-parent a connection onto a new
 * source. Returns the full record. A non-accessory source that is not staged for / in this
 * deployment answers 409 with `details.reason === 'not_staged'` (R1); other guard failures are 400.
 */
export async function moveConnection(
  deploymentId: string,
  connectionId: string,
  move: { from_item_id: string; from_port: string; to_port?: string },
): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/connections/${connectionId}`, 'PATCH', move);
}

export async function updateConnectionPhotos(
  deploymentId: string,
  connectionId: string,
  photoIds: string[],
): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  console.log('[deployments-api] updateConnectionPhotos:', { deploymentId, connectionId, photoIds });
  return await apiCall(
    `/deployments/${deploymentId}/connections/${connectionId}/photos`,
    'PATCH',
    { photo_ids: photoIds },
  );
}

// Placements (declare an item in a zone — #457, generalized to any item in #638)

export async function createPlacement(deploymentId: string, placementData: unknown): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/placements`, 'POST', placementData);
}

/**
 * Tri-modal PATCH /placements/{pid} (C6, #695): `{photo_ids}` appends, `{illuminates: [ids]}`
 * REPLACES the light's list (send the effective union; [] clears), anything else soft-removes.
 */
export async function updatePlacement(
  deploymentId: string,
  placementId: string,
  updates: { photo_ids?: string[]; illuminates?: string[]; removal_reason?: string },
): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  console.log('[deployments-api] updatePlacement:', { deploymentId, placementId, updates });
  return await apiCall(`/deployments/${deploymentId}/placements/${placementId}`, 'PATCH', updates);
}

export async function fetchImageById(imageId: string): Promise<any> {
  try {
    const { API_ENDPOINT } = await getConfig();
    const response = await fetch(`${API_ENDPOINT}/admin/images/${imageId}`, {
      method: 'GET',
      headers: auth().buildHeaders(),
    });
    if (response.status === 401) {
      await auth().redirectToLogin();
      return null;
    }
    if (!response.ok) {
      console.warn(`Failed to fetch image ${imageId}: ${response.status}`);
      return null;
    }
    const data = await response.json();
    if (data.success && data.data) return data.data;
    if (data.cloudfront_url) return data;
    return null;
  } catch (error) {
    console.warn(`Error fetching image ${imageId}:`, error);
    return null;
  }
}

export async function getStagingTotes(deploymentId: string): Promise<any> {
  return await apiCall(`/deployments/${deploymentId}/stage`);
}

export async function stageTote(deploymentId: string, body: unknown): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/stage`, 'POST', body);
}

/**
 * Stage loose (non-packable / Large & Oversized) items that live in no storage unit.
 * Same POST /stage route as stageTote, body-driven: item_ids present with no tote_id.
 */
export async function stageItems(deploymentId: string, itemIds: string[]): Promise<any> {
  return await stageTote(deploymentId, { item_ids: itemIds });
}

export async function apiTeardownStart(
  deploymentId: string,
  opts: { overrideUnresolved?: boolean } = {},
): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  // #717 A5: the override flag is only sent when set (body stays null otherwise, as before).
  const body = opts.overrideUnresolved ? { override_unresolved: true } : null;
  return await apiCall(`/deployments/${deploymentId}/teardown/start`, 'POST', body);
}

export async function apiTeardownItem(deploymentId: string, itemId: string): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/teardown/item`, 'POST', { item_id: itemId });
}

export async function apiTeardownComplete(deploymentId: string): Promise<any> {
  if (!auth().hasMinRole('builder')) throw new Error('Insufficient permissions');
  return await apiCall(`/deployments/${deploymentId}/teardown/complete`, 'POST');
}

// Amend an archived deployment (#717, A3). Admin only; the server is the authority on every rule.

export type AmendKind = 'placement' | 'connection';

export interface AmendRequest {
  kind: AmendKind;
  zone_code: string;
  item_id: string;
  from_item_id?: string;
  from_port?: string;
  to_port?: string;
  photo_ids?: string[];
  reason: string;
  dry_run?: boolean;
}

export interface AmendSnapshotItem {
  short_name?: string;
  class?: string;
  class_type?: string;
  status?: string;
}

export interface AmendPlan {
  kind: AmendKind;
  zone_code: string;
  record: Record<string, any>;
  snapshot_record?: Record<string, any>;
  zone_items_add: string[];
  snapshot_items_add: Record<string, AmendSnapshotItem>;
  stats_delta: Record<string, any>;
  item_deployment_data?: Record<string, any>;
  amendment_entry?: Record<string, any>;
  backfilled?: boolean;
}

export interface AmendResult {
  dry_run: boolean;
  applied?: boolean;
  record_id?: string;
  plan: AmendPlan;
}

/** POST /deployments/{id}/amend. Resolves the unwrapped `data` ({dry_run, plan, applied?, record_id?}). */
export async function amendDeployment(deploymentId: string, body: AmendRequest): Promise<AmendResult> {
  if (!auth().hasMinRole('admin')) throw new Error('Insufficient permissions');
  const res = await apiCall(`/deployments/${deploymentId}/amend`, 'POST', body);
  return (res?.data ?? res) as AmendResult;
}
