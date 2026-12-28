// One stage-transition card (#943): source -> destination chips, heading, summary, requirement count and rows.
// Rows are static (no controls): this page is a reference guide, not the actionable per-idea checklist.
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { Card, CardBody } from '@heroui/react';
import { StatusChip, Typography } from '@spookydecs/ui';
import { STAGE_COLOR } from '../../config/lifecycle';
import type { GateRequirement } from '../../config/gates';
import { requirementCopy } from './workflowModel';

export function TransitionCard({
  testId,
  id,
  from,
  to,
  heading,
  description,
  countLabel,
  compact,
  children,
}: {
  testId: string;
  id?: string;
  from: string;
  to: string;
  heading: string;
  description: string;
  countLabel: string;
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card as="section" shadow="none" id={id} className="scroll-mt-24 border border-divider bg-content1" data-testid={testId} aria-label={heading}>
      <CardBody className={`gap-4 ${compact ? 'p-4' : 'p-4 sm:p-5'}`}>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5" aria-label={`${from} to ${to}`}>
              <StatusChip value={from} colorMap={STAGE_COLOR} />
              <ArrowRight size={14} className="text-default-400" aria-hidden="true" />
              <StatusChip value={to} colorMap={STAGE_COLOR} />
            </div>
            <span className="text-tiny text-default-500" data-testid={`${testId}-count`}>
              {countLabel}
            </span>
          </div>
          <Typography type="h5">{heading}</Typography>
          <p className="text-small text-default-600">{description}</p>
        </div>
        {children}
      </CardBody>
    </Card>
  );
}

/** A requirement row: name (medium), optional explanation, muted location hint. `icon` marks system rows. */
export function RequirementRow({ req, icon }: { req: GateRequirement; icon?: ReactNode }) {
  const c = requirementCopy(req);
  return (
    <li className="flex gap-3" data-testid={`gate-row-${req.id}`} data-codes={req.codes.join(' ')}>
      <span className="mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center text-default-500" aria-hidden="true">
        {icon ?? <span className="h-1.5 w-1.5 rounded-full bg-default-400" />}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5 text-small">
        <span className="font-medium text-foreground">{c.label}</span>
        {c.detail && <span className="text-default-600">{c.detail}</span>}
        <span className="text-tiny text-default-500">{c.where}</span>
      </div>
    </li>
  );
}

export function RequirementGroup({ title, icon, count, children }: { title: string; icon: ReactNode; count: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3" data-testid={`group-${title.toLowerCase().replace(/\s+/g, '-')}`}>
      <div className="flex items-center gap-2 border-b border-divider pb-2">
        <span className="text-default-500" aria-hidden="true">
          {icon}
        </span>
        <h4 className="text-small font-semibold text-foreground">{title}</h4>
        <span className="text-tiny text-default-500">{count}</span>
      </div>
      <ul className="flex flex-col gap-3" data-testid="gate-rows">
        {children}
      </ul>
    </div>
  );
}
