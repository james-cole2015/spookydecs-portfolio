/**
 * liveMeta (#731) — pure derivation of a System Map card's live status from the
 * shared stats. Returns null when the number is missing so the card renders no status.
 */
export type MetaTone = 'warning' | 'danger';

export interface LiveMeta {
  label: string;
  /** Optional status dot color; omitted for neutral text-only status. */
  tone?: MetaTone;
}

export interface LiveMetaSources {
  items?: { total_items?: number } | null;
  workbench?: { active?: number; seasons?: Record<string, { active?: number }> } | null;
  maintenance?: { records?: { count?: number } } | null;
  inspector?: { total_open?: number } | null;
}

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmt = (v: number) => v.toLocaleString('en-US');

export function liveMeta(statsKey: string | undefined, src: LiveMetaSources): LiveMeta | null {
  switch (statsKey) {
    case 'items': {
      const v = n(src.items?.total_items);
      return v === null ? null : { label: `${fmt(v)} items` };
    }
    case 'workbench': {
      // /stats/workbench reports active per season; the card shows the total across seasons.
      const seasons = src.workbench?.seasons;
      const v = seasons
        ? Object.values(seasons).reduce<number>((sum, x) => sum + (n(x?.active) ?? 0), 0)
        : n(src.workbench?.active);
      return v === null ? null : { label: `${fmt(v)} active` };
    }
    case 'maintenance': {
      const v = n(src.maintenance?.records?.count);
      return v === null ? null : { label: `${fmt(v)} overdue`, ...(v > 0 ? { tone: 'warning' as const } : {}) };
    }
    case 'inspector': {
      const v = n(src.inspector?.total_open);
      return v === null ? null : { label: `${fmt(v)} open`, ...(v > 0 ? { tone: 'danger' as const } : {}) };
    }
    default:
      return null;
  }
}
