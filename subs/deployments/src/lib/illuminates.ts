/**
 * Illuminates, dual-read (#695 C6).
 *
 * New writes live on the light's PLACEMENT (`PATCH /placements/{pid} {illuminates}`, replace
 * semantics). Pre-#695 data lives on the light's inbound CONNECTION. The graph payload projects
 * both raw, so every reader goes through `effectiveIlluminates()` (placement list first, then
 * legacy connection entries, de-duplicated). This file has no other imports so graphDerivation
 * and graphPorts can both use it without a cycle.
 */
import type { GraphInput } from './graphDerivation';

export function effectiveIlluminates(lightId: string, input: GraphInput): string[] {
  const out: string[] = [];
  const add = (ids?: string[]) => (ids || []).forEach((id) => out.includes(id) || out.push(id));
  input.placements
    .filter((p) => p.item_id === lightId && (p.placement_type ?? 'deployment') === 'deployment')
    .forEach((p) => add(p.illuminates));
  input.connections
    .filter((c) => c.to_item_id === lightId && (c.connection_type ?? 'deployment') === 'deployment')
    .forEach((c) => add(c.illuminates));
  return out;
}

/** A spotlight lights at most three decorations. Mirrors MAX_ILLUMINATES in the server's
 *  connection_limits.py (write routes + Lurch validator, #642) — change them together. */
export const MAX_ILLUMINATES = 3;
