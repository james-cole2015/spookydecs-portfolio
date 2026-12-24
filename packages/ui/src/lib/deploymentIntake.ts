/**
 * Pure helpers for the post-create deployment intake prompt (#694, feature
 * deploy-operating-model C4/C5). Kept free of React and `window` so they unit-test
 * in the root node vitest run.
 */

/** Deployment METADATA statuses in which setup writes (incl. staging) are accepted (C4). */
export const ACTIVE_DEPLOYMENT_STATUSES = ['pre-deployment', 'active_setup'] as const;

export interface IntakeDeployment {
  deployment_id: string;
  season: string;
  year?: number;
  status: string;
  [key: string]: unknown;
}

const norm = (s?: string) => (s ?? '').trim().toLowerCase();

/**
 * C4: active deployments an item of `itemSeason` can join. A Shared item matches every
 * active deployment; otherwise the seasons must match (compared case-insensitively since
 * legacy records carry lowercase seasons; display casing stays Capitalized).
 */
export function filterActiveDeployments<T extends { season?: string; status?: string }>(
  deployments: readonly T[],
  itemSeason: string | undefined,
): T[] {
  const itemNorm = norm(itemSeason);
  return deployments.filter((d) => {
    if (!(ACTIVE_DEPLOYMENT_STATUSES as readonly string[]).includes(d.status ?? '')) return false;
    return itemNorm === 'shared' || norm(d.season) === itemNorm;
  });
}

/** One failed id from `POST /deployments/{id}/stage` (HTTP 200 even on failure). */
export interface StageFailure {
  item_id: string;
  error: string;
}

export interface StageResponseData {
  deployment_id?: string;
  items_staged?: string[];
  items_staged_count?: number;
  items_failed_count?: number;
  items_failed?: StageFailure[];
}

export interface StageOutcome {
  staged: string[];
  failed: StageFailure[];
}

/**
 * Branch on the counts/lists, never on the HTTP status: the handler returns 200 even when
 * some or all items fail. Any requested id absent from both lists is treated as failed so
 * nothing is silently dropped.
 */
export function interpretStageResponse(requestedIds: readonly string[], data: StageResponseData | null | undefined): StageOutcome {
  const staged = Array.isArray(data?.items_staged) ? data!.items_staged!.slice() : [];
  const failed = Array.isArray(data?.items_failed) ? data!.items_failed!.slice() : [];
  const seen = new Set<string>([...staged, ...failed.map((f) => f.item_id)]);
  for (const id of requestedIds) {
    if (!seen.has(id)) failed.push({ item_id: id, error: 'No result returned for this item' });
  }
  return { staged, failed };
}

/** `<deployments origin>/builder/{id}/staging`, or the deployments list when no single target. */
export function deploymentsStagingUrl(origin: string, deploymentId?: string): string {
  const base = origin.replace(/\/+$/, '');
  return deploymentId ? `${base}/builder/${encodeURIComponent(deploymentId)}/staging` : `${base}/builder`;
}

/**
 * Deployments sub origin from the SpookyConfig `DEPLOY_ADMIN` key (same key AppHeader's
 * Deployments link uses). Returns '' when unconfigured so callers can hide the link.
 */
export function resolveDeploymentsOrigin(config: Record<string, unknown> | null | undefined): string {
  const v = config?.DEPLOY_ADMIN;
  return typeof v === 'string' ? v.replace(/\/+$/, '') : '';
}

// ---------------------------------------------------------------------------
// #694 amendment (2026-12-24): no active deployment -> self-packed default.
// ---------------------------------------------------------------------------

/** Location given to a defaulted self-packed unit; a valid location that signals "needs defining". */
export const NO_DEPLOYMENT_SELF_PACK_LOCATION = 'Other';

/** Informational copy shown on the wizard review step / CreatePage summary. */
export const NO_DEPLOYMENT_SELF_PACK_NOTE =
  'No active deployment: this item will be created as a self-packed unit in location Other. Update its location in Storage.';

/**
 * Result of the pre-create active-deployment lookup. `null` means "not resolved yet"
 * (still loading); `error` set means the lookup failed. Both fail open.
 */
export type ActiveDeploymentLookup = { deployments: readonly unknown[]; error: string | null } | null;

export interface PackDecisionInput {
  /** The user's pack mode: 'tote' | 'single' | 'oversized'. */
  packMode: string;
  lookup: ActiveDeploymentLookup;
  /** True when the user already typed a tote id / location for a tote-mode item (explicit choice). */
  hasExplicitPlacement?: boolean;
}

export interface PackDecision {
  /** True only when the no-active-deployment self-packed default applies. */
  selfPacked: boolean;
  /** Pack mode to send (mapped through packModeToStorageFlags by the call site). */
  packMode: string;
  /** Set only when selfPacked: the tote_location to send. */
  toteLocation?: string;
}

/**
 * Decision table (pure):
 *   lookup null / error            -> unchanged (fail open, Ready + C5 prompt flow)
 *   >=1 active deployment          -> unchanged
 *   none active, packMode 'tote', no explicit placement -> single / tote_location 'Other' (item then Packed via #637)
 *   none active, 'single' | 'oversized' | explicit placement -> unchanged
 */
export function decidePackModeForCreate(input: PackDecisionInput): PackDecision {
  const unchanged: PackDecision = { selfPacked: false, packMode: input.packMode };
  const { lookup } = input;
  if (!lookup || lookup.error) return unchanged;
  if (lookup.deployments.length > 0) return unchanged;
  if (input.packMode !== 'tote' || input.hasExplicitPlacement) return unchanged;
  return { selfPacked: true, packMode: 'single', toteLocation: NO_DEPLOYMENT_SELF_PACK_LOCATION };
}

/**
 * Non-hook C4 lookup used right before `POST /items`. Never throws: a failure is returned
 * as `error` so callers fail open. `fetchImpl` is injectable for tests.
 */
export async function lookupActiveDeployments(
  apiEndpoint: string,
  headers: Record<string, string>,
  itemSeason: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<{ deployments: IntakeDeployment[]; error: string | null }> {
  try {
    const res = await fetchImpl(`${apiEndpoint}/deployments`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const all: IntakeDeployment[] = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
    return { deployments: filterActiveDeployments(all, itemSeason), error: null };
  } catch (e) {
    return { deployments: [], error: (e as Error).message };
  }
}
