// Stale review (#928): one screen, grouped by the server's `review_reason` (C5). Nothing is deleted.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Breadcrumbs, EmptyState, ErrorState, LoadingState, PageHeader } from '@spookydecs/ui';
import { listIdeasV2 } from '../api/ideasApi';
import type { Idea } from '../config/lifecycle';
import { ReviewGroup } from '../components/review/ReviewGroup';
import { REASON_ORDER, groupByReason, isReason } from '../components/review/reviewGroups';

export default function StaleReviewPage() {
  const [queue, setQueue] = useState<Idea[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Session-local count of entries resolved so far; resolved entries leave the queue.
  const [resolved, setResolved] = useState(0);
  const now = useMemo(() => new Date(), []);

  const load = useCallback(() => {
    listIdeasV2()
      .then((ideas) => {
        setError(null);
        setQueue(ideas.filter((i) => isReason(i.review_reason)));
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load ideas.'));
  }, []);

  useEffect(load, [load]);

  const onResolved = useCallback((id: string) => {
    setQueue((q) => (q ? q.filter((i) => i.id !== id) : q));
    setResolved((n) => n + 1);
  }, []);
  const onUpdated = useCallback((idea: Idea) => {
    setQueue((q) => (q ? q.map((i) => (i.id === idea.id ? idea : i)) : q));
  }, []);

  if (error && !queue) return <ErrorState message={error} onRetry={load} />;
  if (!queue) return <LoadingState />;

  const groups = groupByReason(queue);
  const total = queue.length + resolved;

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs crumbs={[{ label: 'Ideas', to: '/' }, { label: 'Review' }]} />
      <PageHeader
        title="Review ideas"
        subtitle={total > 0 ? `${resolved} of ${total} reviewed. Nothing is deleted.` : 'Nothing is deleted.'}
      />
      {queue.length === 0 ? (
        <EmptyState
          icon="✅"
          title="Nothing to review"
          message={
            resolved > 0
              ? `All ${total} reviewed.`
              : 'Ideas show up here after a year untouched, when a build is left over at season close, or when a target year passes.'
          }
        />
      ) : (
        REASON_ORDER.map((reason) => (
          <ReviewGroup
            key={reason}
            reason={reason}
            ideas={groups[reason]}
            now={now}
            onResolved={onResolved}
            onUpdated={onUpdated}
            onStaleWrite={load}
          />
        ))
      )}
      {queue.length === 0 && (
        <p className="text-center text-small">
          <Link to="/list" className="text-primary hover:underline">
            Browse ideas
          </Link>
        </p>
      )}
    </div>
  );
}
