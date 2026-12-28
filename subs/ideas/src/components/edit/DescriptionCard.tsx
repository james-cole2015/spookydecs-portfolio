// Description with the 120-char counter and four attestation chips (#926, D16/D28).
// "Robust" is READ from the server's description_robust / description_unmet; the counter is presentation only.
import { Chip, Textarea } from '@heroui/react';
import { Check, Circle } from 'lucide-react';
import { SectionCard } from '@spookydecs/ui';
import type { DescriptionUnmet, Idea } from '../../config/lifecycle';
import type { DescriptionAttest, EditDraft } from './draft';

export const DESCRIPTION_MIN = 120;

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
  idea: Pick<Idea, 'description_robust' | 'description_unmet' | 'igor_description'>;
  /** Unmet codes from a refused transition (DESCRIPTION_NOT_ROBUST), overriding the saved ones. */
  refusedUnmet?: string[];
  error?: string;
}

export default function DescriptionCard({ draft, onChange, idea, refusedUnmet, error }: Props) {
  const len = draft.description.trim().length;
  const unmet = new Set<string>((refusedUnmet ?? idea.description_unmet ?? []) as DescriptionUnmet[]);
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
            {idea.description_robust ? 'Robust' : 'Not robust yet'}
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
        description={
          <span data-testid="desc-counter" className={len >= DESCRIPTION_MIN ? 'text-success' : undefined}>
            {len} / {DESCRIPTION_MIN} characters minimum
          </span>
        }
      />
      <p className="mb-2 mt-4 text-small text-default-500">Tick what the description covers:</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Description coverage">
        {PROMPTS.map((p) => {
          const on = draft.description_check[p.key];
          const missing = unmet.has(p.key);
          return (
            <Chip
              key={p.key}
              as="button"
              role="checkbox"
              aria-checked={on}
              data-testid={`attest-${p.key}`}
              variant={on ? 'flat' : 'bordered'}
              color={on ? 'success' : missing ? 'danger' : 'default'}
              startContent={on ? <Check size={14} /> : <Circle size={14} />}
              className="h-11 cursor-pointer px-2 sm:h-8"
              onClick={() => setCheck(p.key, !on)}
            >
              {p.label}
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
      {idea.igor_description && (
        <div className="mt-4 rounded-medium border border-divider p-3">
          <p className="text-tiny font-semibold uppercase text-default-500">Igor&apos;s description (read-only)</p>
          <p className="mt-1 whitespace-pre-wrap text-small text-foreground/80">{idea.igor_description}</p>
        </div>
      )}
    </SectionCard>
  );
}
