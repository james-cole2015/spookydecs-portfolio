// Evaluate button row under the description counter (UC14, #945): the 120-character gate, save-first helper,
// running state, the held-result note, refusals and the Confirm checklist button (stale only).
import { Button, Progress } from '@heroui/react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { shortDate } from '../../config/gates';
import { MIN_DESCRIPTION_CHARS } from '../../config/lifecycle';
import { canEvaluate, charsToGo } from '../../lib/descriptionEval';
import type { DescriptionCheckController } from './useDescriptionCheck';

interface Props {
  ctl: DescriptionCheckController;
  /** The live draft text (the counter's expression gates the button). */
  text: string;
  dirty: boolean;
  /** The saved checklist is out of date: Confirm checklist is offered. */
  stale: boolean;
}

export default function DescriptionEvaluate({ ctl, text, dirty, stale }: Props) {
  const { busy, error, unchanged, held } = ctl;
  const working = busy !== null;
  const enough = canEvaluate(text);
  const evaluating = busy === 'saving' || busy === 'evaluating';

  return (
    <div className="mt-3 flex flex-col gap-2" data-testid="description-evaluate">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          color="primary"
          className="h-11 sm:h-10"
          data-testid="evaluate-description"
          startContent={evaluating ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
          isDisabled={!enough || working}
          onPress={() => void ctl.evaluate()}
        >
          {evaluating ? 'Evaluating...' : 'Evaluate'}
        </Button>
        {stale && (
          <Button
            variant="bordered"
            className="h-11 sm:h-10"
            data-testid="confirm-checklist"
            isDisabled={working}
            isLoading={busy === 'confirming'}
            onPress={() => void ctl.confirm()}
          >
            {busy === 'confirming' ? 'Confirming...' : 'Confirm checklist'}
          </Button>
        )}
      </div>

      {!enough ? (
        <p className="text-small text-default-500" data-testid="evaluate-hint">
          Write at least {MIN_DESCRIPTION_CHARS} characters to evaluate ({charsToGo(text)} to go).
        </p>
      ) : (
        dirty &&
        !working && (
          <p className="text-small text-default-500" data-testid="evaluate-saves-first">
            Your changes are saved first.
          </p>
        )
      )}
      {stale && (
        <p className="text-small text-default-500">
          Confirm checklist keeps your ticks as they are and marks them as checked against this text. No model call.
        </p>
      )}

      {working && (
        <div className="flex flex-col gap-2" role="status" data-testid="evaluate-running">
          <p className="text-small text-default-600">
            {busy === 'saving'
              ? 'Saving your changes, then checking.'
              : busy === 'confirming'
                ? 'Confirming your checklist.'
                : 'Igor is reading your description. This usually takes a few seconds.'}
          </p>
          {busy !== 'confirming' && <Progress size="sm" isIndeterminate aria-label="Evaluating" />}
        </div>
      )}

      {held && (
        <div role="status" className="rounded-medium bg-warning/10 p-3 text-small text-foreground" data-testid="evaluate-held">
          <strong>The evaluation finished, but you have unsaved changes.</strong> Save, then evaluate again. Your edits were not replaced by the result.
        </div>
      )}
      {unchanged && (
        <div role="status" className="rounded-medium bg-primary/10 p-3 text-small text-foreground" data-testid="evaluate-unchanged">
          Your description has not changed since the last check
          {unchanged.evaluatedAt ? ` (${shortDate(unchanged.evaluatedAt)})` : ''}, so the result would be the same.{' '}
          <Button
            size="sm"
            variant="light"
            color="primary"
            className="h-11 px-1 sm:h-8"
            data-testid="evaluate-again"
            isDisabled={working}
            onPress={() => void ctl.evaluate(true)}
          >
            Evaluate again anyway
          </Button>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-medium bg-warning/10 p-3 text-small text-foreground" data-testid="evaluate-error">
          {error}
        </div>
      )}
    </div>
  );
}
