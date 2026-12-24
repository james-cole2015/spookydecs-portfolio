/**
 * #717 (A5) — teardown-start gate. `POST /teardown/start` answers 409
 * `details.code === 'UNRESOLVED_STAGED_DECORATIONS'` (same shape as `complete`, #714) when staged
 * decorations were never recorded. Duck-typed on ApiError (status/details) so it stays pure.
 */
import type { UnresolvedDecoration } from '../api/deploymentsApi';

export const UNRESOLVED_STAGED_CODE = 'UNRESOLVED_STAGED_DECORATIONS';

/** Returns the unresolved list when `err` is the A5 gate 409, else null. */
export function unresolvedFromTeardownError(err: unknown): UnresolvedDecoration[] | null {
  const e = err as { status?: number; details?: { code?: string; unresolved?: unknown } } | null;
  if (!e || e.status !== 409 || e.details?.code !== UNRESOLVED_STAGED_CODE) return null;
  return Array.isArray(e.details.unresolved) ? (e.details.unresolved as UnresolvedDecoration[]) : [];
}
