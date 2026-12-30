// Scratchpad card (#927, D20): free notes + Tidy up. Idea and Planning only; hidden in Building,
// read-only in Built/Passed. The text is only ever removed by the user's own Clear.
import { useState } from 'react';
import { Button, Chip, Textarea } from '@heroui/react';
import { SectionCard } from '@spookydecs/ui';
import { ApiError, getIdea } from '../../api/ideasApi';
import { tidy, type TidyResult } from '../../api/proposalsApi';
import { reasonText, type Idea } from '../../config/lifecycle';

export const SCRATCHPAD_MAX = 8000;

interface Props {
  idea: Idea;
  dirty: boolean;
  scratchpad: string;
  onScratchpadChange: (next: string) => void;
  onSaveFirst: () => Promise<boolean>;
  /** Adopt a fresh server record only when the page has no unsaved edits; false = kept for after Save. */
  adoptIfClean: (next: Idea) => boolean;
}

/** Plain-language text for a drafting refusal (DR1 envelope, REASON_COPY first, server message after). */
export function refusalText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.reasons.length > 0) return reasonText(e.reasons[0]);
    if (e.status === 429) return 'Too many requests right now. Try again in a little while.';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong. Try again.';
}

export default function ScratchpadCard({ idea, dirty, scratchpad, onScratchpadChange, onSaveFirst, adoptIfClean }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canForce, setCanForce] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const stage = idea.status;
  if (stage === 'Building') return null;
  const editable = stage === 'Idea' || stage === 'Planning';
  if (!editable && !scratchpad.trim()) return null;

  const unprocessed = idea.scratchpad_unprocessed ?? !idea.scratchpad_processed_at;
  const chip = dirty
    ? { label: 'Unsaved changes', color: 'warning' as const }
    : !scratchpad.trim()
      ? null
      : unprocessed
        ? { label: 'Unprocessed changes', color: 'warning' as const }
        : { label: 'Processed', color: 'success' as const };

  const run = async (force: boolean) => {
    setError(null);
    setNotice(null);
    setCanForce(false);
    setBusy(true);
    try {
      if (dirty && !(await onSaveFirst())) return;
      let result: TidyResult;
      try {
        result = await tidy(idea.id, { force });
      } catch (e) {
        if (e instanceof ApiError && e.reasons.some((r) => r.code === 'ALREADY_PROCESSED')) {
          setCanForce(true);
          setError(refusalText(e));
          return;
        }
        if (e instanceof ApiError && e.reasons.length > 0) {
          setError(refusalText(e));
          return;
        }
        // Gateway timeout / network: the write is atomic, so it either landed or it did not. Re-read.
        const fresh = (await getIdea(idea.id).catch(() => null)) as unknown as Idea | null;
        if (fresh) adoptIfClean(fresh);
        setError(
          fresh && fresh.scratchpad_unprocessed === false
            ? 'Tidy finished. Check the drafts below.'
            : `${refusalText(e)} Try Tidy up again.`,
        );
        return;
      }
      const fresh = (await getIdea(idea.id)) as unknown as Idea | null;
      const adopted = fresh ? adoptIfClean(fresh) : false;
      const added = result.proposals.length;
      const skipped = result.skipped.length;
      setNotice(
        `Tidy added ${added} draft${added === 1 ? '' : 's'}` +
          (skipped ? `; ${skipped} skipped` : '') +
          (adopted ? '.' : '. Save your changes to load them.'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard
      id="scratchpad"
      title="Scratchpad"
      actions={
        chip ? (
          <Chip size="sm" variant="flat" color={chip.color} data-testid="scratchpad-state">
            {chip.label}
          </Chip>
        ) : undefined
      }
    >
      {editable ? (
        <>
          <Textarea
            aria-label="Scratchpad"
            data-testid="scratchpad-input"
            minRows={5}
            maxLength={SCRATCHPAD_MAX}
            placeholder="Dump your notes here: steps, materials, sizes. Tidy up turns them into drafts to review."
            value={scratchpad}
            onValueChange={(v) => onScratchpadChange(v.slice(0, SCRATCHPAD_MAX))}
            description={
              <span data-testid="scratchpad-counter">
                {scratchpad.length} / {SCRATCHPAD_MAX}
              </span>
            }
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              color="primary"
              className="h-11 sm:h-10"
              data-testid="tidy-up"
              isLoading={busy}
              isDisabled={busy || !scratchpad.trim()}
              onPress={() => void run(false)}
            >
              {dirty ? 'Save and Tidy up' : 'Tidy up'}
            </Button>
            {canForce && (
              <Button variant="flat" className="h-11 sm:h-10" data-testid="tidy-force" isDisabled={busy} onPress={() => void run(true)}>
                Run again
              </Button>
            )}
            {scratchpad && (
              <Button variant="light" className="h-11 sm:h-10" data-testid="scratchpad-clear" isDisabled={busy} onPress={() => onScratchpadChange('')}>
                Clear
              </Button>
            )}
          </div>
          {error && (
            <p className="mt-2 text-small text-danger" role="alert" data-testid="tidy-error">
              {error}
            </p>
          )}
          {notice && !error && (
            <p className="mt-2 text-small text-default-600" data-testid="tidy-notice">
              {notice}
            </p>
          )}
        </>
      ) : (
        <p className="whitespace-pre-wrap text-small text-foreground/80" data-testid="scratchpad-readonly">
          {scratchpad}
        </p>
      )}
    </SectionCard>
  );
}
