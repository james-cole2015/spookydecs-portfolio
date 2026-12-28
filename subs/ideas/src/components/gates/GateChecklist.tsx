// "Ready for the workbench" checklist (#943). Renders `checklistFor(idea, ctx)` from config/gates.ts: the same
// rows the /workflow page shows. The server owns the gates; this only presents plan_gaps and the steps_* fields.
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Card, CardBody, CardHeader, Chip, Progress } from '@heroui/react';
import { Check, Circle, HelpCircle } from 'lucide-react';
import { checklistCounter, checklistFor, type ChecklistCtx, type ChecklistItem } from '../../config/gates';
import { READY_HEADING, readyToBuild, type Idea } from '../../config/lifecycle';
import { AcceptEstimatesBanner } from './AcceptEstimatesBanner';
import { STEPS_CHECK_PANEL_ID } from './StepsCheckPanel';

function Row({ item, panelLink }: { item: ChecklistItem; panelLink: boolean }) {
  const met = item.met === true;
  const unknown = item.met === 'unknown';
  const lines = !met && item.lines && item.lines.length > 0 ? item.lines : null;
  const jumpToPanel = panelLink && item.id === 'steps_check' && !met && item.value && !item.value.startsWith('Add ');
  return (
    <li className="flex items-start gap-2 text-small" data-testid={`check-${item.id}`} data-met={String(item.met)}>
      {met ? (
        <Check size={16} className="mt-0.5 shrink-0 text-success" aria-label="Done" />
      ) : unknown ? (
        <HelpCircle size={16} className="mt-0.5 shrink-0 text-default-400" aria-label="Checked later" />
      ) : (
        <Circle size={16} className="mt-0.5 shrink-0 text-default-400" aria-label="To do" />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {lines ? (
          lines.map((l) => (
            <span key={l.text} className="flex flex-wrap items-baseline gap-x-2 text-foreground/80" data-testid={`gap-line-${item.id}`}>
              {l.text}
              {l.href && (
                <RouterLink to={l.href} className="text-primary hover:underline">
                  {item.hrefLabel ?? 'Fix'}
                </RouterLink>
              )}
            </span>
          ))
        ) : (
          <span className={met ? 'text-default-400 line-through' : 'text-foreground/80'}>{item.label}</span>
        )}
        {(item.value || item.todo) && (
          <span className="text-tiny text-default-500">
            {item.value}
            {item.value && item.todo ? '. ' : ''}
            {item.todo}
          </span>
        )}
      </div>
      {item.counts === 0 && <span className="shrink-0 text-tiny text-default-400">not counted</span>}
      {!lines && !met && item.href && (
        <RouterLink to={item.href} className="shrink-0 text-primary hover:underline">
          {item.hrefLabel ?? 'Edit'}
        </RouterLink>
      )}
      {jumpToPanel && (
        <a
          href={`#${STEPS_CHECK_PANEL_ID}`}
          className="shrink-0 text-primary hover:underline"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById(STEPS_CHECK_PANEL_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        >
          See why
        </a>
      )}
    </li>
  );
}

/** Rows + counter, shared by the detail card and the edit page's read-only card. */
export function GateChecklistBody({
  idea,
  ctx,
  onChanged,
  headerExtra,
}: {
  idea: Idea;
  ctx?: ChecklistCtx;
  onChanged?: (next: Idea) => void;
  headerExtra?: ReactNode;
}) {
  const items = checklistFor(idea, ctx);
  const { met, total } = checklistCounter(idea);
  const ready = idea.status === 'Planning' && readyToBuild(idea);
  const gapsToFill = items.some((i) => i.met !== true && (i.id === 'est_location' || i.lines));
  return (
    <>
      {headerExtra}
      <Progress
        aria-label={`${met} of ${total} criteria met`}
        size="sm"
        value={Math.round((met / total) * 100)}
        color={ready ? 'success' : 'primary'}
        className="mb-3"
      />
      {onChanged && idea.status === 'Planning' && gapsToFill && (
        <div className="mb-3">
          <AcceptEstimatesBanner idea={idea} onChanged={onChanged} />
        </div>
      )}
      <ul className="flex flex-col gap-2" data-testid="ready-list">
        {items.map((item) => (
          <Row key={item.id} item={item} panelLink={!!onChanged} />
        ))}
      </ul>
    </>
  );
}

export function GateChecklist({
  idea,
  ctx,
  onChanged,
}: {
  idea: Idea;
  ctx?: ChecklistCtx;
  onChanged?: (next: Idea) => void;
}) {
  if (idea.status !== 'Idea' && idea.status !== 'Planning') return null;
  const { met, total } = checklistCounter(idea);
  const ready = idea.status === 'Planning' && readyToBuild(idea);
  return (
    <Card shadow="sm" data-testid="ready-checklist" id="ready-checklist" className="scroll-mt-24">
      <CardHeader className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-medium font-semibold text-foreground">{READY_HEADING}</h3>
          {idea.status === 'Idea' && <p className="text-tiny text-default-500">To move to Planning</p>}
          <RouterLink to="/workflow" className="text-tiny text-primary hover:underline" data-testid="how-stages-work">
            How stages work
          </RouterLink>
        </div>
        {ready ? (
          <Chip size="sm" variant="flat" color="success" data-testid="ready-chip">
            Ready to start
          </Chip>
        ) : (
          <span className="text-small text-default-500" data-testid="ready-counter">
            {met} of {total}
          </span>
        )}
      </CardHeader>
      <CardBody className="pt-0">
        <GateChecklistBody idea={idea} ctx={ctx} onChanged={onChanged} />
      </CardBody>
    </Card>
  );
}
