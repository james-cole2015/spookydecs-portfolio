// Description block near the top of the detail page (UC15, #945): the text, whether it counts, and the way to
// the edit page's description card. No Evaluate here (it needs the edit page's save-first and tick adoption);
// Confirm checklist is offered while the check is out of date, because it needs no draft. The server owns every
// flag shown: nothing is derived on the client.
import { useNavigate } from 'react-router-dom';
import { Button, Chip } from '@heroui/react';
import { Lock } from 'lucide-react';
import { SectionCard } from '@spookydecs/ui';
import { descriptionTodo, shortDate } from '../../config/gates';
import type { Idea } from '../../config/lifecycle';
import { isCheckStage, isStaleSaved } from '../../lib/descriptionEval';
import { useDescriptionCheck } from '../edit/useDescriptionCheck';

export const DESCRIPTION_BLOCK_ID = 'description-block';

/** The one caption under the text (Idea and Planning), or null when there is nothing to say. */
function caption(idea: Idea): { text: string; warn?: boolean } | null {
  if (isStaleSaved(idea)) {
    return {
      text: 'You changed the description after the last check. Your ticks are kept but do not count. Evaluate it again on the edit page, or confirm the checklist here.',
      warn: true,
    };
  }
  if (idea.description_robust !== true) {
    const todo = descriptionTodo(idea.description_unmet);
    return todo ? { text: todo } : null;
  }
  const state = idea.description_check_state;
  if (state === 'evaluated' || (idea.description_check_overridden && idea.description_eval?.evaluated_at)) {
    const when = shortDate(idea.description_eval?.evaluated_at);
    if (idea.description_check_overridden) return { text: `Igor checked this${when ? ` on ${when}` : ''}. You changed the verdict.` };
    return { text: `Checked by Igor${when ? ` on ${when}` : ''}` };
  }
  if (state === 'manual') {
    const when = shortDate(idea.description_check?.attested_at);
    return when ? { text: `Ticked by you on ${when}` } : null;
  }
  return null; // grandfathered (no date or source to show) or no check
}

export function DescriptionBlock({ idea, onChanged }: { idea: Idea; onChanged: (next: Idea) => void }) {
  const navigate = useNavigate();
  const ctl = useDescriptionCheck({ idea, onChanged });

  const text = (idea.description ?? '').trim() ? idea.description! : '';
  const checkable = isCheckStage(idea.status);
  const stale = isStaleSaved(idea);
  const cap = checkable ? caption(idea) : null;
  const canEdit = idea.status !== 'Passed';

  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        id={DESCRIPTION_BLOCK_ID}
        title="Description"
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {checkable && (
              <Chip size="sm" variant="flat" color={stale ? 'warning' : idea.description_robust ? 'success' : 'warning'} data-testid="description-chip">
                {stale ? 'Out of date' : idea.description_robust ? 'Robust' : 'Not robust yet'}
              </Chip>
            )}
            {canEdit && (
              <Button
                size="sm"
                variant="flat"
                className="h-11 sm:h-8"
                data-testid="update-description"
                onPress={() => navigate(`/${idea.id}/edit#description`)}
              >
                {text ? 'Update description' : 'Add description'}
              </Button>
            )}
            {checkable && stale && (
              <Button
                size="sm"
                variant="bordered"
                className="h-11 sm:h-8"
                data-testid="confirm-checklist"
                isLoading={ctl.busy === 'confirming'}
                isDisabled={ctl.busy !== null}
                onPress={() => void ctl.confirm()}
              >
                Confirm checklist
              </Button>
            )}
          </div>
        }
      >
        <p
          className={`whitespace-pre-wrap break-words text-small ${text ? 'text-foreground/80' : 'text-default-400'}`}
          data-testid="description-text"
        >
          {text || 'No description yet.'}
        </p>
        {cap && (
          <p className={`mt-2 text-tiny ${cap.warn ? 'text-warning-600' : 'text-default-500'}`} data-testid="description-caption">
            {cap.text}
          </p>
        )}
        {ctl.error && (
          <p role="alert" className="mt-2 text-small text-danger" data-testid="description-confirm-error">
            {ctl.error}
          </p>
        )}
      </SectionCard>
      {checkable && stale && (
        <div
          className="flex items-start gap-2 rounded-medium bg-warning/10 px-4 py-3 text-small text-foreground"
          role="status"
          data-testid="description-held"
        >
          <Lock size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />
          <span>
            <strong>Some actions are held</strong> until the description check is current: Idea to Planning, Enrich, Check my steps and Draft steps with Igor.
          </span>
        </div>
      )}
    </div>
  );
}
