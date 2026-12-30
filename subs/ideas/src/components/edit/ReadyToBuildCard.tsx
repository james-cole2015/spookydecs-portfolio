// Edit-page checklist (#926, #943): the same GateChecklist model, read-only and "as of last save". Never predicts unsaved edits.
import { Chip } from '@heroui/react';
import { SectionCard } from '@spookydecs/ui';
import { checklistCounter } from '../../config/gates';
import { READY_HEADING, readyToBuild, type Idea } from '../../config/lifecycle';
import { GateChecklistBody } from '../gates/GateChecklist';

export default function ReadyToBuildCard({ idea, dirty, todos }: { idea: Idea; dirty: boolean; todos?: string[] }) {
  const known = idea.plan_ready !== undefined || idea.plan_gaps !== undefined || idea.status === 'Idea';
  const { met, total } = checklistCounter(idea);
  const ready = idea.status === 'Planning' && readyToBuild(idea);
  return (
    <SectionCard
      id="ready"
      title={READY_HEADING}
      actions={
        known ? (
          <Chip size="sm" variant="flat" color={ready ? 'success' : 'warning'}>
            {ready ? 'Ready to start' : `${met} of ${total}`}
          </Chip>
        ) : undefined
      }
    >
      <p className="mb-2 text-tiny text-default-500">
        {idea.status === 'Idea' ? 'To move to Planning. ' : ''}
        {dirty ? 'As of last save (you have unsaved changes).' : 'As of last save.'}
      </p>
      {!known ? <p className="text-small text-default-500">Save to see what is left.</p> : <GateChecklistBody idea={idea} />}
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
