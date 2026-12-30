// Drafts-waiting and Ready-to-complete banners. Counts and flags are read from the server
// (proposal_counts absent = zero; ready_to_complete / ready_notified_at never recomputed).
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '@heroui/react';
import { pendingCount, type Idea } from '../../config/lifecycle';
import { formatDate } from '../../lib/format';

export function Banners({ idea, onCompleteBuild }: { idea: Idea; onCompleteBuild: () => void }) {
  const pending = pendingCount(idea);
  const showDrafts = pending > 0 && idea.status !== 'Built' && idea.status !== 'Passed';
  const showReady = idea.status === 'Building' && !!idea.ready_to_complete;
  if (!showDrafts && !showReady) return null;

  return (
    <div className="flex flex-col gap-3">
      {showDrafts && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-medium bg-primary/10 px-4 py-3 text-small text-foreground"
          data-testid="banner-drafts"
        >
          <span>
            <strong>Drafts waiting.</strong> Igor has {pending} draft{pending === 1 ? '' : 's'} for you to review.
          </span>
          <Button as={RouterLink} to={`/${idea.id}/edit`} size="sm" color="primary" variant="flat">
            Review drafts
          </Button>
        </div>
      )}
      {showReady && (
        <div
          className="flex flex-col gap-3 rounded-medium bg-success/10 px-4 py-3 text-small"
          data-testid="banner-ready"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-semibold text-success">All steps are done</span>
            <div className="flex flex-wrap gap-2">
              <Button as={RouterLink} to={`/${idea.id}/edit`} size="sm" variant="flat">
                Not yet, add a step
              </Button>
              <Button size="sm" color="primary" onPress={onCompleteBuild} data-testid="banner-complete-build">
                Complete build
              </Button>
            </div>
          </div>
          {idea.ready_notified_at && (
            <span className="text-tiny text-default-500">
              Slack nudge sent {formatDate(idea.ready_notified_at.slice(0, 10))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
