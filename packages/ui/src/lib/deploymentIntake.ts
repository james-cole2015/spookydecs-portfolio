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
