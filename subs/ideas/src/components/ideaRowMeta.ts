// Shared per-row presentation helpers for the table and the phone card (#767).
import { readinessFraction, workLoggedMin, type Idea } from '../config/lifecycle';
import { ideaStage } from '../lib/listFilters';

export interface RowProgress {
  fraction: number;
  label: string;
  ready: boolean;
}

/**
 * Idea/Planning: plan readiness from `plan_gaps` (X of 6). Building: steps done / steps.
 * Built/Passed: none.
 */
export function rowProgress(idea: Idea): RowProgress | null {
  const stage = ideaStage(idea);
  const steps = idea.build_instructions ?? [];
  if (stage === 'Building') {
    if (steps.length === 0) return null;
    const done = steps.filter((s) => s.status === 'done').length;
    return { fraction: done / steps.length, label: `${done}/${steps.length} steps`, ready: done === steps.length };
  }
  if (stage === 'Idea' || stage === 'Planning') {
    const r = readinessFraction(idea.plan_gaps, steps.length);
    return { fraction: r.fraction, label: `${r.met}/${r.total}`, ready: !!idea.plan_ready };
  }
  return null;
}

export function loggedLabel(idea: Idea): string {
  const min = workLoggedMin(idea);
  if (!min) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}
