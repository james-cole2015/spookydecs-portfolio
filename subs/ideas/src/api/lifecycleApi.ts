/**
 * Stage actions on the C3 `PUT /ideas` contract (#929, UC2 item 4).
 * Start build and Send back are plain status PUTs through the shared `putIdea` (echoes title/season, N-10).
 * The server re-validates plan-ready, steps check, season and slot and refuses with `ApiError.reasons`.
 * When Griswold #787 exposes bring-in, only `startBuild` changes.
 */
import { putIdea, type Warning } from './ideasApi';
import { readUpdatedAt, type Idea } from '../config/lifecycle';

type Current = Pick<Idea, 'id' | 'title' | 'season' | 'updatedAt' | 'updated_at'>;

/** C11: a stale tab gets 409 STALE_WRITE instead of overwriting. */
const guard = (c: Current) => ({ expectedUpdatedAt: readUpdatedAt(c) });

export interface StageResult {
  idea: Idea;
  warnings: Warning[];
}

export async function startBuild(current: Current): Promise<StageResult> {
  const { data, warnings } = await putIdea(current, { status: 'Building' }, guard(current));
  return { idea: data, warnings };
}

export async function sendBack(
  current: Current,
  opts: { reason?: string; targetYear?: number } = {},
): Promise<StageResult> {
  const patch: Record<string, unknown> = { status: 'Planning', send_back: true };
  if (opts.reason) patch.send_back_reason = opts.reason;
  if (typeof opts.targetYear === 'number') patch.target_year = opts.targetYear;
  const { data, warnings } = await putIdea(current, patch, guard(current));
  return { idea: data, warnings };
}

/** Warning code -> toast copy (non-blocking, X-12). Unknown codes show the code. */
export function warningText(w: Warning): string {
  if (w.code === 'TARGET_YEAR_MISMATCH') return 'The target year does not match the season window.';
  return String(w.code);
}

export const STALE_COPY = 'This idea changed elsewhere. Reload to see the latest.';

/** True for a 409 STALE_WRITE (either error shape). */
export function isStaleWrite(e: { status?: number; code?: string; reasons?: Array<{ code: string }> }): boolean {
  return e.code === 'STALE_WRITE' || !!e.reasons?.some((r) => r.code === 'STALE_WRITE');
}
