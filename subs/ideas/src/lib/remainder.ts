// Pure helpers for the wizard's partial-remainder idea (#770, feature plan "Amended 2026-12-28" PD4).

/**
 * Steps are copied WITH their `step_id`s: ids are unique per record, so a copy in a new record is valid,
 * and `depends_on` stays resolvable (the server 400s on a dangling reference). Nothing else is rewritten.
 * `build_sessions` are NOT copied by the caller.
 */
export function copyStepsForRemainder<T extends Record<string, unknown>>(steps: T[] | undefined | null): T[] {
  return (steps ?? []).map((s) => ({ ...s }));
}

/** Materials restart as not done; `needed_for` (step ids) and other keys stay intact. */
export function copyMaterialsForRemainder(
  materials: Array<string | { name: string; [k: string]: unknown }> | undefined | null,
): Array<{ name: string; done: boolean; [k: string]: unknown }> {
  return (materials ?? []).map((m) => (typeof m === 'string' ? { name: m, done: false } : { ...m, done: false }));
}

/** `{ target_year }` only when the parent's is a number >= the current UTC year; otherwise `{}` (never null). */
export function remainderTargetYear(parent: unknown, now: Date = new Date()): { target_year?: number } {
  return typeof parent === 'number' && Number.isFinite(parent) && parent >= now.getUTCFullYear()
    ? { target_year: parent }
    : {};
}
