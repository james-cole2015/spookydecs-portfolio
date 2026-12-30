// Pure list-page logic (#767): URL param parsing (UC3) + filter/sort pipeline.
// Derived flags (stale, plan_ready, steps_gate_ok, ready_to_complete) are read from the server, never recomputed.
import { STAGES, toStage, pendingCount, readyToBuild, type Idea, type Stage } from '../config/lifecycle';

export type StageTab = 'active' | Stage;
export type ListSort = 'newest' | 'oldest' | 'az' | 'target';

export const ACTIVE_STAGES: readonly Stage[] = ['Idea', 'Planning', 'Building'];
export const SORTS: readonly ListSort[] = ['newest', 'oldest', 'az', 'target'];

export interface ListParams {
  stage: StageTab;
  season: string; // 'all' | season name
  sort: ListSort;
  search: string;
  showStale: boolean;
  planNeeds: boolean;
  ready: boolean;
  drafts: boolean;
}

/** Parse the UC3 query params. Legacy status values map through LEGACY_TO_STAGE; unknown -> active. */
export function parseListParams(params: URLSearchParams): ListParams {
  const rawStatus = params.get('status');
  const stage: StageTab = rawStatus === 'active' || !rawStatus ? 'active' : (toStage(rawStatus) ?? 'active');
  const rawSort = params.get('sort') as ListSort | null;
  return {
    stage,
    season: params.get('season') || 'all',
    sort: rawSort && SORTS.includes(rawSort) ? rawSort : 'newest',
    search: params.get('search') || '',
    showStale: params.get('stale') === 'show',
    planNeeds: params.get('plan') === 'needs',
    ready: params.get('ready') === '1',
    drafts: params.get('drafts') === '1',
  };
}

/** Values that are the default for a key (dropped from the URL). */
export function isDefaultParam(key: string, value: string): boolean {
  if (!value) return true;
  return (
    (key === 'status' && value === 'active') ||
    (key === 'sort' && value === 'newest') ||
    (key === 'season' && value === 'all') ||
    (key === 'stale' && value !== 'show') ||
    (key === 'plan' && value !== 'needs') ||
    ((key === 'ready' || key === 'drafts') && value !== '1')
  );
}

export function ideaStage(idea: Pick<Idea, 'status'>): Stage | undefined {
  return toStage(idea.status as string);
}

function time(v?: string): number {
  const t = Date.parse(v ?? '');
  return Number.isFinite(t) ? t : 0;
}

export function sortIdeas(list: Idea[], sort: ListSort): Idea[] {
  const out = [...list];
  out.sort((a, b) => {
    if (sort === 'oldest') return time(a.createdAt ?? a.created_at) - time(b.createdAt ?? b.created_at);
    if (sort === 'az') return (a.title || '').localeCompare(b.title || '');
    if (sort === 'target') {
      const ay = a.target_year ?? Infinity;
      const by = b.target_year ?? Infinity;
      if (ay !== by) return ay < by ? -1 : 1;
      return (a.title || '').localeCompare(b.title || '');
    }
    return time(b.createdAt ?? b.created_at) - time(a.createdAt ?? a.created_at);
  });
  return out;
}

export interface ListResult {
  rows: Idea[];
  /** Stale ideas that match every other filter but are hidden (drives "Show stale (N)"). */
  staleHidden: number;
  /** Stale ideas matching every other filter, shown or not. */
  staleTotal: number;
}

export function applyListFilters(ideas: Idea[], p: ListParams): ListResult {
  const q = p.search.toLowerCase();
  const base = ideas.filter((idea) => {
    const st = ideaStage(idea);
    if (!st) return false;
    if (p.stage === 'active' ? !ACTIVE_STAGES.includes(st) : st !== p.stage) return false;
    if (p.season !== 'all' && idea.season !== p.season) return false;
    if (p.planNeeds && !(st === 'Planning' && !readyToBuild(idea))) return false;
    if (p.ready && !(st === 'Building' && idea.ready_to_complete)) return false;
    if (p.drafts && pendingCount(idea) <= 0) return false;
    if (q) {
      const hit =
        (idea.title || '').toLowerCase().includes(q) ||
        (idea.description || '').toLowerCase().includes(q) ||
        (idea.tags || []).some((t) => t.toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  });
  const staleTotal = base.filter((i) => i.stale).length;
  const visible = p.showStale ? base : base.filter((i) => !i.stale);
  return { rows: sortIdeas(visible, p.sort), staleHidden: p.showStale ? 0 : staleTotal, staleTotal };
}

export const STAGE_TABS: Array<{ key: StageTab; label: string }> = [
  { key: 'active', label: 'Active' },
  ...STAGES.map((s) => ({ key: s as StageTab, label: s })),
];

export const SEASON_FILTER_OPTIONS = [
  { value: 'all', label: 'All seasons' },
  { value: 'Halloween', label: 'Halloween' },
  { value: 'Christmas', label: 'Christmas' },
  { value: 'Shared', label: 'Shared' },
];

export const SORT_FILTER_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'az', label: 'A to Z' },
  { value: 'target', label: 'Target year' },
];

/** "2027 offseason" or an em dash. */
export function targetLabel(year?: number): string {
  return typeof year === 'number' ? `${year} offseason` : '—';
}
