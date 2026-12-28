// After a Tidy description proposal is accepted the text changed, so the saved checklist is out of date (#945).
// Offered here (inside the Drafts area, not a toast, so it survives navigation): Evaluate or Confirm checklist.
import { Button } from '@heroui/react';
import { Check } from 'lucide-react';
import type { Idea } from '../../config/lifecycle';
import { canEvaluate } from '../../lib/descriptionEval';
import { useDescriptionCheck } from './useDescriptionCheck';

export default function TidyAcceptAlert({ idea, onChanged }: { idea: Idea; onChanged: (next: Idea) => void }) {
  // Only rendered while the page is clean (the accept just saved and adopted the record).
  const ctl = useDescriptionCheck({ idea, onChanged });
  const working = ctl.busy !== null;
  return (
    <div className="flex flex-col gap-2 rounded-medium bg-success/10 p-3 text-small text-foreground" role="status" data-testid="tidy-accept-alert">
      <span className="flex items-start gap-2">
        <Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />
        <span>
          <strong>Description updated.</strong> Your checklist is now out of date because the text changed.
        </span>
      </span>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" color="primary" variant="flat" className="h-11 sm:h-8" data-testid="tidy-evaluate" isDisabled={working || !canEvaluate(idea.description)} isLoading={ctl.busy === 'evaluating'} onPress={() => void ctl.evaluate()}>
          Evaluate
        </Button>
        <Button size="sm" variant="bordered" className="h-11 sm:h-8" data-testid="tidy-confirm" isDisabled={working} isLoading={ctl.busy === 'confirming'} onPress={() => void ctl.confirm()}>
          Confirm checklist
        </Button>
      </div>
      {ctl.unchanged && <p className="text-default-600">Your description has not changed since the last check, so the result would be the same.</p>}
      {ctl.error && (
        <p role="alert" className="text-danger" data-testid="tidy-accept-error">
          {ctl.error}
        </p>
      )}
    </div>
  );
}
