// Ready-to-build checklist from the server's plan_gaps, "as of last save" (#926). Never predicts unsaved edits.
import { Chip } from '@heroui/react';
import { Check, Circle } from 'lucide-react';
import { SectionCard } from '@spookydecs/ui';
import { GAP_CODES, GAP_LABELS, type GapCode, type Idea } from '../../config/lifecycle';

export default function ReadyToBuildCard({ idea, dirty, todos }: { idea: Pick<Idea, 'plan_ready' | 'plan_gaps'>; dirty: boolean; todos?: string[] }) {
  const present = new Set((idea.plan_gaps ?? []).map((g) => g.code));
  const known = idea.plan_ready !== undefined || idea.plan_gaps !== undefined;
  return (
    <SectionCard
      id="ready"
      title="Ready to build"
      actions={
        known ? (
          <Chip size="sm" variant="flat" color={idea.plan_ready ? 'success' : 'warning'}>
            {idea.plan_ready ? 'Plan ready' : `${present.size} to go`}
          </Chip>
        ) : undefined
      }
    >
      <p className="mb-2 text-tiny text-default-500">{dirty ? 'As of last save (you have unsaved changes).' : 'As of last save.'}</p>
      {!known ? (
        <p className="text-small text-default-500">Save to see what is left.</p>
      ) : (
        <ul className="space-y-1.5" data-testid="ready-list">
          {GAP_CODES.map((code: GapCode) => {
            const ok = !present.has(code) && !(code !== 'NO_STEPS' && present.has('NO_STEPS') && ['STEP_NEEDS_EST', 'STEP_NEEDS_LOCATION', 'DEP_UNRESOLVED'].includes(code));
            return (
              <li key={code} className="flex items-center gap-2 text-small" data-testid={`gap-${code}`} data-met={ok}>
                {ok ? <Check size={16} className="text-success" /> : <Circle size={16} className="text-default-400" />}
                <span className={ok ? 'text-default-500' : 'text-foreground'}>{GAP_LABELS[code]}</span>
              </li>
            );
          })}
        </ul>
      )}
      {todos && todos.length > 0 && (
        <div className="mt-3 rounded-medium border border-warning-200 p-3" data-testid="plan-todos">
          <p className="text-small font-semibold">Before this can move to Planning</p>
          <ul className="mt-1 list-disc pl-5 text-small">
            {todos.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}
