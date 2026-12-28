// One reason section on the review screen (#928).
import type { Idea } from '../../config/lifecycle';
import { REASON_GROUP_HELP, REASON_LABEL, type Reason } from './reviewGroups';
import { ReviewRow, type ReviewRowProps } from './ReviewRow';

interface Props {
  reason: Reason;
  ideas: Idea[];
  now: Date;
  onResolved: ReviewRowProps['onResolved'];
  onUpdated: ReviewRowProps['onUpdated'];
  onStaleWrite: ReviewRowProps['onStaleWrite'];
}

export function ReviewGroup({ reason, ideas, now, onResolved, onUpdated, onStaleWrite }: Props) {
  if (ideas.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby={`review-${reason}`} data-testid={`review-group-${reason}`}>
      <div>
        <h2 id={`review-${reason}`} className="text-large font-semibold text-foreground">
          {REASON_LABEL[reason]} <span className="text-default-500">({ideas.length})</span>
        </h2>
        <p className="text-small text-default-500">{REASON_GROUP_HELP[reason]}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {ideas.map((idea) => (
          <li key={idea.id}>
            <ReviewRow
              idea={idea}
              reason={reason}
              now={now}
              onResolved={onResolved}
              onUpdated={onUpdated}
              onStaleWrite={onStaleWrite}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
