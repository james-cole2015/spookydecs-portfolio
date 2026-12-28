// Edit-page draft model (#926, UC5): seed from a record, build the allow-listed PUT patch, and the
// Building-idea merge / conflict helpers. Pure and framework-free so it is unit-testable.
import type { Idea, PlanStep } from '../../config/lifecycle';
import { normalizeMaterials, type NormalizedMaterial } from '../../lib/format';

export interface DescriptionAttest {
  what: boolean;
  size: boolean;
  where: boolean;
  look: boolean;
}

export interface EditDraft {
  title: string;
  season: string;
  /** undefined = never set; the key is then never sent (server 400s on null). */
  target_year?: number;
  link: string;
  tags: string[];
  estimated_cost: string;
  remaining_units: string;
  notes: string;
  description: string;
  description_check: DescriptionAttest;
  steps: PlanStep[];
  materials: NormalizedMaterial[];
  materials_none: boolean;
  /** Carried unchanged so the explicit allow-list PUT never drops it (#927 owns editing it). */
  scratchpad?: string;
}

/** Fields the user can change on this page; the unit of conflict comparison (UC5.3). */
export type DraftKey = keyof EditDraft;
export const DRAFT_KEYS: DraftKey[] = [
  'title',
  'season',
  'target_year',
  'link',
  'tags',
  'estimated_cost',
  'remaining_units',
  'notes',
  'description',
  'description_check',
  'steps',
  'materials',
  'materials_none',
  'scratchpad',
];

export function seedDraft(idea: Idea): EditDraft {
  const chk = idea.description_check;
  return {
    title: idea.title ?? '',
    season: idea.season ?? '',
    target_year: typeof idea.target_year === 'number' ? idea.target_year : undefined,
    link: idea.link ?? '',
    tags: [...(idea.tags ?? [])],
    estimated_cost: idea.estimated_cost != null ? String(idea.estimated_cost) : '',
    remaining_units: idea.remaining_units != null ? String(idea.remaining_units) : '',
    notes: idea.notes ?? '',
    description: idea.description ?? '',
    description_check: {
      what: !!chk?.what,
      size: !!chk?.size,
      where: !!chk?.where,
      look: !!chk?.look,
    },
    steps: (idea.build_instructions ?? []).map((s) => ({ ...s })),
    materials: normalizeMaterials(idea.materials as never),
    materials_none: !!idea.materials_none,
    scratchpad: typeof idea.scratchpad === 'string' ? idea.scratchpad : undefined,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Keys whose value differs between two drafts. */
export function changedKeys(a: EditDraft, b: EditDraft): DraftKey[] {
  return DRAFT_KEYS.filter((k) => !same(a[k], b[k]));
}

export function isDirty(base: EditDraft, draft: EditDraft): boolean {
  return changedKeys(base, draft).length > 0;
}

function isSet(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** Drop unset values from a step (defaults are never sent, UC5.1) and renumber `step` by position. */
export function cleanStep(step: PlanStep, index: number): PlanStep {
  const out: PlanStep = {};
  for (const [k, v] of Object.entries(step)) {
    if (k === 'weather') {
      const w = Object.fromEntries(Object.entries((v as object) ?? {}).filter(([, wv]) => wv !== undefined && wv !== '' && !(typeof wv === 'number' && !Number.isFinite(wv))));
      if (Object.keys(w).length) out.weather = w;
      continue;
    }
    if (isSet(v) || typeof v === 'boolean') out[k] = v;
  }
  if (typeof out.title === 'string') out.title = out.title.trim();
  out.step = index + 1;
  return out;
}

function cleanMaterial(m: NormalizedMaterial): NormalizedMaterial {
  const out: NormalizedMaterial = { ...m, name: m.name.trim() };
  if (!out.status) delete out.status;
  if (!out.needed_for || out.needed_for.length === 0) delete out.needed_for;
  return out;
}

function numOrNull(text: string, base: number | null | undefined, parse: (s: string) => number): number | null | undefined {
  const t = text.trim();
  if (t === '') return base != null ? null : undefined; // explicit clear only when the record had a value
  const n = parse(t);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * The PUT patch (everything except id/title/season/expected_updated_at, which `putIdea` adds).
 * An explicit allow-list: no server-managed or derived field can leak into the body (UC5.4, X-05).
 * `description_check` carries the four booleans only, never `attested_at`.
 */
export function buildPatch(draft: EditDraft, idea: Pick<Idea, 'estimated_cost' | 'remaining_units'>): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    description: draft.description,
    description_check: {
      what: draft.description_check.what,
      size: draft.description_check.size,
      where: draft.description_check.where,
      look: draft.description_check.look,
    },
    notes: draft.notes,
    link: draft.link,
    tags: draft.tags,
    materials: draft.materials.filter((m) => m.name.trim() !== '').map(cleanMaterial),
    materials_none: draft.materials_none,
    build_instructions: draft.steps.filter((s) => (s.title ?? '').trim() !== '').map(cleanStep),
  };
  if (typeof draft.target_year === 'number') patch.target_year = draft.target_year;
  const cost = numOrNull(draft.estimated_cost, idea.estimated_cost, parseFloat);
  if (cost !== undefined) patch.estimated_cost = cost;
  const units = numOrNull(draft.remaining_units, idea.remaining_units, (s) => parseInt(s, 10));
  if (units !== undefined) patch.remaining_units = units;
  if (draft.scratchpad !== undefined) patch.scratchpad = draft.scratchpad;
  return patch;
}

/**
 * Building ideas (UC5.3): the assistant can mark steps done while the page is open. Take the
 * workbench-owned keys (`status`, `completed_at`, `sessions`) from the fresh copy for every step
 * that still exists in both, so a stale tab cannot reopen a done step.
 */
export function mergeBuildingSteps(steps: PlanStep[], fresh: PlanStep[] | undefined): PlanStep[] {
  const byId = new Map((fresh ?? []).filter((s) => s.step_id).map((s) => [s.step_id as string, s]));
  return steps.map((s) => {
    const f = s.step_id ? byId.get(s.step_id) : undefined;
    if (!f) return s;
    const merged: Record<string, unknown> = { ...s };
    for (const k of ['status', 'completed_at', 'sessions']) {
      if (f[k] !== undefined) merged[k] = f[k];
      else delete merged[k];
    }
    return merged as PlanStep;
  });
}

/**
 * 409 STALE_WRITE decision (UC5.3): `mine` = keys the user changed since `base`; `theirs` = keys that
 * changed on the server since `base`. Disjoint -> the user's edits can be re-applied on the fresh copy.
 */
export function canAutoReapply(base: EditDraft, draft: EditDraft, fresh: EditDraft): boolean {
  const mine = new Set(changedKeys(base, draft));
  return changedKeys(base, fresh).every((k) => !mine.has(k));
}

/** Overlay the user's changed keys (vs `base`) on a fresh draft. */
export function overlayMine(base: EditDraft, draft: EditDraft, fresh: EditDraft): EditDraft {
  const out: EditDraft = { ...fresh };
  for (const k of changedKeys(base, draft)) (out as unknown as Record<string, unknown>)[k] = draft[k];
  return out;
}

/** Remove references to a deleted step from other rows and from materials. */
export function dropStepRefs(draft: Pick<EditDraft, 'steps' | 'materials'>, stepId: string): Pick<EditDraft, 'steps' | 'materials'> {
  return {
    steps: draft.steps
      .filter((s) => s.step_id !== stepId)
      .map((s) => (s.depends_on?.includes(stepId) ? { ...s, depends_on: s.depends_on.filter((d) => d !== stepId) } : s)),
    materials: draft.materials.map((m) =>
      m.needed_for?.includes(stepId) ? { ...m, needed_for: m.needed_for.filter((d) => d !== stepId) } : m,
    ),
  };
}

export type CardKey = 'basics' | 'description' | 'steps' | 'materials';

/**
 * Best-effort routing of a handler validation message to the card it is about. Materials are tested
 * before steps: "materials[i].needed_for references unknown step_id" mentions both and belongs to Materials.
 */
export function cardFor(message: string): CardKey | undefined {
  const m = message.toLowerCase();
  if (/description/.test(m)) return 'description';
  if (/material|needed_for/.test(m)) return 'materials';
  if (/step|build_instructions|depends_on/.test(m)) return 'steps';
  if (/title|season|target|link|tag|cost|units|notes/.test(m)) return 'basics';
  return undefined;
}
