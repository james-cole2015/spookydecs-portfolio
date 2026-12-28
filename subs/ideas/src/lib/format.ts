// Small framework-agnostic helpers ported from the vanilla idea-detail-utils.js.

/** Format an ISO date (date-only or datetime) as "Mon D, YYYY". */
export function formatDate(iso?: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso + (iso.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

/** Format a duration in minutes as "Xh Ym" / "Ym". */
export function formatDuration(minutes?: number): string {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Extract a YouTube video ID from a URL, or return null. */
export function getYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    let id: string | null = null;
    if (u.hostname === 'youtu.be') {
      id = u.pathname.slice(1).split('?')[0];
    } else if (u.hostname.endsWith('youtube.com')) {
      if (u.pathname.startsWith('/shorts/')) id = u.pathname.split('/shorts/')[1].split('?')[0];
      else if (u.pathname.startsWith('/embed/')) id = u.pathname.split('/embed/')[1].split('?')[0];
      else id = u.searchParams.get('v');
    }
    return id && /^[\w-]{5,15}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** The hero image URL for an idea: first image → YouTube thumb → null (placeholder). */
export function heroImageUrl(images: string[] | undefined, link?: string): string | null {
  if (images && images.length) return images[0];
  const yt = getYoutubeId(link);
  return yt ? `https://img.youtube.com/vi/${yt}/hqdefault.jpg` : null;
}

/** A normalized material: always `name` + `done`; `status`, `needed_for` and any unknown key survive (N-2). */
export interface NormalizedMaterial {
  name: string;
  done: boolean;
  status?: 'have' | 'to_buy';
  needed_for?: string[];
  [key: string]: unknown;
}

/**
 * Normalize a materials list (bare strings or objects) to objects. A bare string becomes
 * `{ name, done: false }`; an object keeps every key it carries (`status`, `needed_for`, unknown
 * keys) so the next edit never erases what the server stored (N-2). Safe for undefined/null.
 */
export function normalizeMaterials(
  materials?: Array<({ name: string; done?: boolean } & Record<string, unknown>) | string> | null,
): NormalizedMaterial[] {
  return (materials || []).map((m) =>
    typeof m === 'string' ? { name: m, done: false } : ({ ...m, name: m.name, done: !!m.done } as NormalizedMaterial),
  );
}
