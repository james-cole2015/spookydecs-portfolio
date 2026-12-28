// UC10 (#927): the one "accept all" id selector. The Drafts panel calls it with no `kinds`;
// #943's accept-all-estimates calls it with `kinds: ['step_attrs']`. Do not write a second one.
import type { Idea, ProposalKind } from '../config/lifecycle';

/** Server bound for `proposal_ids` on accept/reject (H-5): equal to the per-idea proposal cap. */
export const MAX_PROPOSAL_IDS = 100;

/**
 * `proposal_id`s of proposals whose effective status is `pending`, that are not flagged similar
 * (`similar_to`) and not outdated, optionally limited to `opts.kinds`; capped at 100. Pure.
 */
export function selectAcceptAllIds(
  idea: Pick<Idea, 'proposals'>,
  opts: { kinds?: ProposalKind[] } = {},
): string[] {
  const kinds = opts.kinds && opts.kinds.length > 0 ? new Set<ProposalKind>(opts.kinds) : null;
  const ids: string[] = [];
  for (const p of idea.proposals ?? []) {
    if (p.status !== 'pending') continue;
    if (p.outdated_reason) continue;
    if (p.similar_to != null) continue;
    if (kinds && !kinds.has(p.kind)) continue;
    ids.push(p.proposal_id);
    if (ids.length >= MAX_PROPOSAL_IDS) break;
  }
  return ids;
}
