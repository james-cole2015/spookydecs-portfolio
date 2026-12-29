// Description with the 120-char counter, Evaluate / Confirm checklist, Igor's verdict and four tick chips
// (#926; the evaluator and the chips-as-override are #945, UC14). "Robust" is READ from the server's
// description_robust / description_unmet / description_check_state; the counter is presentation only.
import { Chip, Textarea } from '@heroui/react';
import { Check, Circle } from 'lucide-react';
import { SectionCard } from '@spookydecs/ui';
import { MIN_DESCRIPTION_CHARS, type DescriptionUnmet, type Idea } from '../../config/lifecycle';
import { isCheckStage, isStalePending, isStaleSaved } from '../../lib/descriptionEval';
import DescriptionEvaluate from './DescriptionEvaluate';
import DescriptionVerdict, { StaleBanner } from './DescriptionVerdict';
import { useDescriptionCheck } from './useDescriptionCheck';
import { readDescriptionVerdict } from '../../api/descriptionCheckApi';
import type { DescriptionAttest, EditDraft } from './draft';

export const DESCRIPTION_MIN = MIN_DESCRIPTION_CHARS;

const PROMPTS: Array<{ key: keyof DescriptionAttest; label: string; hint: string }> = [
  { key: 'what', label: 'What it is', hint: 'What is it?' },
  { key: 'size', label: 'Size', hint: 'How big?' },
  { key: 'where', label: 'Where it goes', hint: 'Where does it go?' },
  { key: 'look', label: 'How it looks', hint: 'What should it look like?' },
];

interface Props {
  draft: EditDraft;
  onChange: (patch: Partial<EditDraft>) => void;
  /** The saved record: server-derived robust flags and the Igor description. */
  idea: Idea;
  /** Unmet codes from a refused transition (DESCRIPTION_NOT_ROBUST), overriding the saved ones. */
  refusedUnmet?: string[];
  error?: string;
  /** True while the page has unsaved edits: Evaluate saves first. */
  dirty: boolean;
  /** Saves the page; resolves true on success, false on refusal (UC5b). */
  onSaveFirst: () => Promise<boolean>;
  /** Hand the page the refreshed record (editors re-seed; adopted only while the page is clean). */
  onChanged: (next: Idea) => void;
}

export default function DescriptionCard({ draft, onChange, idea, refusedUnmet, error, dirty, onSaveFirst, onChanged }: Props) {
  const ctl = useDescriptionCheck({ idea, dirty, onSaveFirst, onChanged });
  const checkable = isCheckStage(idea.status);
  const staleSaved = isStaleSaved(idea);
  const stalePending = isStalePending(idea, draft.description, draft.description_check);
  const hasVerdict = checkable && readDescriptionVerdict(idea) !== null;
  const locked = ctl.busy !== null;
  const len = draft.description.trim().length;
  // While the checklist is out of date the server lists all four prompts unmet; that is not a to-do list.
  const unmet = new Set<string>((refusedUnmet ?? (staleSaved ? [] : idea.description_unmet) ?? []) as DescriptionUnmet[]);
  const hasServerState = refusedUnmet !== undefined || idea.description_robust !== undefined || idea.description_unmet !== undefined;
  const setCheck = (k: keyof DescriptionAttest, v: boolean) =>
    onChange({ description_check: { ...draft.description_check, [k]: v } });

  return (
    <SectionCard
      id="description"
      title="Description"
      actions={
        hasServerState ? (
          <Chip size="sm" variant="flat" color={idea.description_robust ? 'success' : 'warning'}>
            {idea.description_robust ? 'Robust' : staleSaved ? 'Out of date' : 'Not robust yet'}
          </Chip>
        ) : undefined
      }
    >
      {error && <p className="mb-3 text-small text-danger">{error}</p>}
      <Textarea
        aria-label="Description"
        minRows={4}
        placeholder="Describe what you are building: what it is, how big, where it goes, how it looks."
        value={draft.description}
        onValueChange={(v) => onChange({ description: v })}
        isReadOnly={locked}
        description={
          <span data-testid="desc-counter" className={len >= DESCRIPTION_MIN ? 'text-success' : undefined}>
            {len} / {DESCRIPTION_MIN} characters minimum
          </span>
        }
      />
      {checkable && (
        <DescriptionEvaluate ctl={ctl} text={draft.description} dirty={dirty} stale={staleSaved} />
      )}
      {checkable && !hasVerdict && (staleSaved || stalePending) && (
        <div className="mt-3">
          <StaleBanner pending={!staleSaved} />
        </div>
      )}
      <p className="mb-2 mt-4 text-small text-default-500">
        {checkable
          ? 'Tick what the description covers. Evaluate sets these for you; change one to override Igor\u2019s check.'
          : 'Tick what the description covers:'}
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Description coverage">
        {PROMPTS.map((p) => {
          const on = draft.description_check[p.key];
          const missing = unmet.has(p.key);
          const kept = staleSaved && on;
          return (
            <Chip
              key={p.key}
              as="button"
              role="checkbox"
              aria-checked={on}
              aria-disabled={locked || undefined}
              data-testid={`attest-${p.key}`}
              data-stale={kept ? 'true' : undefined}
              variant={on && !kept ? 'flat' : 'bordered'}
              color={kept ? 'warning' : on ? 'success' : missing ? 'danger' : 'default'}
              startContent={on ? <Check size={14} /> : <Circle size={14} />}
              className={`h-11 px-2 sm:h-8 ${locked ? 'pointer-events-none opacity-60' : 'cursor-pointer'} ${kept ? 'border-dashed' : ''}`}
              onClick={() => setCheck(p.key, !on)}
            >
              {p.label}
              {kept ? ' (kept, not counting)' : ''}
            </Chip>
          );
        })}
      </div>
      {unmet.size > 0 && (
        <ul className="mt-3 list-disc pl-5 text-small text-danger" data-testid="desc-unmet">
          {[...unmet].map((u) => (
            <li key={u}>{u === 'length' ? `Needs at least ${DESCRIPTION_MIN} characters` : `Not yet covered: ${PROMPTS.find((p) => p.key === u)?.label ?? u}`}</li>
          ))}
        </ul>
      )}
      {hasVerdict && <DescriptionVerdict idea={idea} ticks={draft.description_check} staleSaved={staleSaved} stalePending={stalePending} />}
      {idea.igor_description && (
        <div className="mt-4 rounded-medium border border-divider p-3">
          <p className="text-tiny font-semibold uppercase text-default-500">Igor&apos;s description (read-only)</p>
          <p className="mt-1 whitespace-pre-wrap text-small text-foreground/80">{idea.igor_description}</p>
        </div>
      )}
    </SectionCard>
  );
}
