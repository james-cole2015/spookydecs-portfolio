// Paste-a-list parser for the edit page's quick entry (#926, UC5.1). Pure: text in, rows out.
//
// One line per row. Tokens are split on ` · `, a bare middot or `|`; the first token is the
// title. Recognised shorthand (anything else is kept in the title and flagged):
//   duration  45m | 45 min | 1h30 | 1.5h | 2 hrs      -> est_min (stated, so it IS sent)
//   location  indoor | outdoor | either                -> location
//   cure 4h                                            -> cure_hours (4)
//   after 3 | after 2,4                                -> depends_on (ordinal -> step_id)
//   low | medium | high                                -> estimate_confidence
// Unparsed fields are simply omitted: they stay defaulted in the editor, are never sent, and do
// not count toward plan-ready (UC5.1).
import type { PlanStep } from '../config/lifecycle';

export interface ParseResult<T> {
  rows: T[];
  warnings: string[];
}

export type PastedStep = PlanStep & { step_id: string; title: string };
export interface PastedMaterial {
  name: string;
  status?: 'have' | 'to_buy';
}

/** 32-char lowercase hex, the format of the server's `uuid4().hex` (X1). */
export function generateStepId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, '');
  let out = '';
  for (let i = 0; i < 32; i++) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

const LIST_MARKER = /^\s*(?:[-*\u2022]|\d+[.)])\s+/;
const SPLIT = /\s*(?:\u00b7|\|)\s*/;

/** Duration text to minutes, or null. Accepts `45m`, `45 min(s)`, `1h`, `1h30`, `1h 30m`, `1.5h`, `2 hrs`. */
export function parseDurationMin(text: string): number | null {
  const t = text.trim().toLowerCase();
  let m = t.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)$/);
  if (m) return Math.round(parseFloat(m[1]));
  m = t.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)(?:\s*(\d+)\s*(?:m|min|mins|minutes?)?)?$/);
  if (m) {
    const mins = Math.round(parseFloat(m[1]) * 60) + (m[2] ? parseInt(m[2], 10) : 0);
    return mins;
  }
  return null;
}

function stripMarker(line: string): string {
  return line.replace(LIST_MARKER, '').trim();
}

/**
 * Parse pasted step lines. `existingStepIds` is the ordered list of the rows already in the
 * editor; `after N` resolves against existing rows first, then the pasted rows (1-based), so
 * `after 3` on a fresh paste points at the third row of the combined list. An ordinal that does
 * not exist (`after 99`) or points at the row itself is dropped with a warning.
 */
export function parseStepList(
  text: string,
  existingStepIds: string[] = [],
  newId: () => string = generateStepId,
): ParseResult<PastedStep> {
  const warnings: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map(stripMarker)
    .filter((l) => l.length > 0);

  // Pre-assign ids so `after N` can point forward or backward within the paste.
  const ids = lines.map(() => newId());
  const combined = [...existingStepIds, ...ids];
  const rows: PastedStep[] = [];

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    const tokens = line.split(SPLIT).map((t) => t.trim()).filter(Boolean);
    const row: PastedStep = { step_id: ids[idx], title: tokens[0] ?? line };
    const selfOrdinal = existingStepIds.length + idx + 1;

    for (const token of tokens.slice(1)) {
      const lower = token.toLowerCase();

      const mins = parseDurationMin(token);
      if (mins !== null) {
        row.est_min = mins;
        continue;
      }
      if (lower === 'indoor' || lower === 'outdoor' || lower === 'either') {
        row.location = lower;
        continue;
      }
      if (lower === 'low' || lower === 'medium' || lower === 'high') {
        row.estimate_confidence = lower;
        continue;
      }
      const cure = lower.match(/^cure\s+(.+)$/);
      if (cure) {
        const cm = parseDurationMin(cure[1]);
        if (cm !== null) {
          row.cure_hours = Math.round((cm / 60) * 100) / 100;
          continue;
        }
        // "cure 4" with no unit: hours is the only sensible reading
        const bare = cure[1].match(/^(\d+(?:\.\d+)?)$/);
        if (bare) {
          row.cure_hours = parseFloat(bare[1]);
          continue;
        }
      }
      const after = lower.match(/^after\s+(\d+(?:\s*(?:,|&|and)\s*\d+)*)$/);
      if (after) {
        const ordinals = after[1].split(/\s*(?:,|&|and)\s*/).map((n) => parseInt(n, 10));
        const deps: string[] = [];
        for (const n of ordinals) {
          if (n === selfOrdinal) {
            warnings.push(`Line ${lineNo}: "after ${n}" points at the row itself; ignored.`);
          } else if (n < 1 || n > combined.length) {
            warnings.push(`Line ${lineNo}: "after ${n}" has no matching row; ignored.`);
          } else if (!deps.includes(combined[n - 1])) {
            deps.push(combined[n - 1]);
          }
        }
        if (deps.length) row.depends_on = [...(row.depends_on ?? []), ...deps];
        continue;
      }

      // Ambiguous: keep it in the title and flag it.
      row.title = `${row.title} \u00b7 ${token}`;
      warnings.push(`Line ${lineNo}: could not read "${token}"; kept in the title.`);
    }
    rows.push(row);
  });

  return { rows, warnings };
}

/** Parse pasted material lines: `Name` or `Name · have` / `Name · to buy`. One name per line. */
export function parseMaterialList(text: string): ParseResult<PastedMaterial> {
  const warnings: string[] = [];
  const rows: PastedMaterial[] = [];
  const lines = text
    .split(/\r?\n/)
    .map(stripMarker)
    .filter((l) => l.length > 0);
  lines.forEach((line, idx) => {
    const tokens = line.split(SPLIT).map((t) => t.trim()).filter(Boolean);
    const row: PastedMaterial = { name: tokens[0] ?? line };
    for (const token of tokens.slice(1)) {
      const lower = token.toLowerCase().replace(/[\s_-]+/g, ' ');
      if (lower === 'have' || lower === 'in stock') row.status = 'have';
      else if (lower === 'to buy' || lower === 'buy' || lower === 'need') row.status = 'to_buy';
      else {
        row.name = `${row.name} \u00b7 ${token}`;
        warnings.push(`Line ${idx + 1}: could not read "${token}"; kept in the name.`);
      }
    }
    rows.push(row);
  });
  return { rows, warnings };
}
