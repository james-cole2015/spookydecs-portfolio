// Shared per-row presentation helpers for the table and the phone card (#767).
import { ideaStageFraction, readinessFraction, readyToBuild, workLoggedMin, type Idea } from '../config/lifecycle';
import { ideaStage } from '../lib/listFilters';

export interface RowProgress {
  fraction: number;
  label: string;
  ready: boolean;
}

/**
 * Planning: the seven content criteria (`plan_gaps` + the server's `steps_gate_ok`), N/7. Idea: target year +
 * robust description, N/2. Building: steps done / steps.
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
  if (stage === 'Idea') {
    const r = ideaStageFraction(idea);
    return { fraction: r.fraction, label: `${r.met}/${r.total}`, ready: r.met === r.total };
  }
  if (stage === 'Planning') {
    const r = readinessFraction(idea.plan_gaps, steps.length, { stepsGateOk: idea.steps_gate_ok === true });
    return { fraction: r.fraction, label: `${r.met}/${r.total}`, ready: readyToBuild(idea) };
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
