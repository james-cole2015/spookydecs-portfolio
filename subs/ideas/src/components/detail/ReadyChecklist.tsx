// "Ready to build" checklist for Idea/Planning. Rows come from the server's `plan_gaps`
// (C2) through GAP_LABELS; the page never recomputes plan-ready.
import { Link as RouterLink } from 'react-router-dom';
import { Card, CardBody, CardHeader } from '@heroui/react';
import { Check, Circle } from 'lucide-react';
import { GAP_CODES, GAP_LABELS, readinessFraction, type GapCode, type Idea } from '../../config/lifecycle';

const PER_STEP: string[] = ['STEP_NEEDS_EST', 'STEP_NEEDS_LOCATION', 'DEP_UNRESOLVED'];

export function ReadyChecklist({ idea }: { idea: Idea }) {
  if (idea.status !== 'Idea' && idea.status !== 'Planning') return null;
  const stepCount = (idea.build_instructions ?? []).length;
  const gapCodes = new Set((idea.plan_gaps ?? []).map((g) => g.code));
  const { met, total } = readinessFraction(idea.plan_gaps, stepCount);
  const rows = GAP_CODES.map((code: GapCode) => ({
    code,
    ok: !gapCodes.has(code) && !(stepCount <= 0 && PER_STEP.includes(code)),
  }));

  return (
    <Card shadow="sm" data-testid="ready-checklist">
      <CardHeader className="flex items-center justify-between gap-2">
        <h3 className="text-medium font-semibold text-foreground">Ready to build</h3>
        <span className="text-small text-default-500">
          {idea.plan_ready ? 'Plan is ready' : `${met} of ${total}`}
        </span>
      </CardHeader>
      <CardBody className="gap-2 pt-0">
        <ul className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <li key={r.code} className="flex items-start gap-2 text-small" data-testid={`gap-${r.code}`}>
              {r.ok ? (
                <Check size={16} className="mt-0.5 shrink-0 text-success" aria-label="Done" />
              ) : (
                <Circle size={16} className="mt-0.5 shrink-0 text-default-400" aria-label="To do" />
              )}
              <span className={r.ok ? 'text-default-400 line-through' : 'text-foreground/80'}>
                {GAP_LABELS[r.code]}
              </span>
            </li>
          ))}
        </ul>
        {!idea.plan_ready && (
          <RouterLink to={`/${idea.id}/edit`} className="w-fit text-small text-primary hover:underline">
            Fill these in on the edit page
          </RouterLink>
        )}
      </CardBody>
    </Card>
  );
}
