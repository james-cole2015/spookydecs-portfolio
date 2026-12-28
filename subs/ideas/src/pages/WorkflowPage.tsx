// "How ideas move" (#943): the five stages and the gate into each, rendered from config/gates.ts, the same
// definitions the per-idea checklist uses. Static reference (no data), a route and not admin-only (decided 2026-12-28).
import { Fragment, type ReactNode } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Button, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react';
import { ChevronRight } from 'lucide-react';
import { Breadcrumbs, PageHeader, SectionCard, StatusChip } from '@spookydecs/ui';
import { GATES, allRequirements, requirementColumn, type GateKey, type GateRequirement } from '../config/gates';
import { READY_HEADING, STAGES, STAGE_COLOR } from '../config/lifecycle';

function RequirementList({ reqs }: { reqs: GateRequirement[] }) {
  return (
    <ul className="flex flex-col gap-3" data-testid="gate-rows">
      {reqs.map((r) => (
        <li key={r.id} className="flex flex-col gap-0.5 text-small" data-testid={`gate-row-${r.id}`} data-codes={r.codes.join(' ')}>
          <span className="font-medium text-foreground">{r.label}</span>
          {r.detail && <span className="text-default-600">{r.detail}</span>}
          <span className="text-tiny text-default-500">{r.where}</span>
        </li>
      ))}
    </ul>
  );
}

function GateSection({ gateKey, title, children }: { gateKey: GateKey; title: string; children?: ReactNode }) {
  const gate = GATES[gateKey];
  return (
    <div data-testid={`gate-${gateKey}`}>
      <SectionCard id={gateKey === 'Planning->Building' ? 'ready' : undefined} title={title}>
        <p className="mb-3 text-small text-default-600">{gate.summary}</p>
        {gate.requirements.length > 0 && <RequirementList reqs={gate.requirements} />}
        {children}
      </SectionCard>
    </div>
  );
}

export default function WorkflowPage() {
  const navigate = useNavigate();
  const reqs = allRequirements();
  return (
    <div className="flex flex-col gap-4" data-testid="workflow-page">
      <Breadcrumbs crumbs={[{ label: 'Ideas', to: '/' }, { label: 'How stages work' }]} />
      <PageHeader
        title="How ideas move"
        subtitle="What each stage needs before the next one opens. These rules are the same ones the checklist on every idea uses."
        actions={
          <Button size="sm" variant="flat" onPress={() => navigate('/list')}>
            Browse ideas
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2" aria-label="Stages" data-testid="stage-strip">
        {STAGES.map((s, i) => (
          <Fragment key={s}>
            {i > 0 && <ChevronRight size={14} className="text-default-400" aria-hidden="true" />}
            <StatusChip value={s} colorMap={STAGE_COLOR} />
          </Fragment>
        ))}
      </div>

      <GateSection gateKey="Idea->Planning" title="Idea to Planning" />

      <GateSection gateKey="Planning->Building" title={READY_HEADING}>
        <div className="mt-4 rounded-medium border border-warning-200 p-3 text-small" data-testid="override-note">
          <span className="font-semibold">You can confirm the plausibility check yourself.</span> If Check my steps says the plan has a gap
          and you disagree, confirm the steps are plausible. The confirmation is recorded with the date and goes stale if you change the steps.
        </div>
      </GateSection>

      <GateSection gateKey="Building->Built" title="Building to Built" />

      <SectionCard title="Send back, Pass, Restore">
        <dl className="flex flex-col gap-3 text-small" data-testid="gate-informational">
          <div>
            <dt className="font-medium text-foreground">Send back</dt>
            <dd className="text-default-600">Building returns to Planning and frees the bench slot. Asks for confirmation.</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">Pass</dt>
            <dd className="text-default-600">{GATES['any->Passed'].summary}</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">Restore</dt>
            <dd className="text-default-600">Passed returns to Idea.</dd>
          </div>
        </dl>
      </SectionCard>

      <SectionCard title="Required information by stage">
        <div className="overflow-x-auto">
          <Table aria-label="Required information by stage" removeWrapper data-testid="gate-table">
            <TableHeader>
              <TableColumn>INFORMATION</TableColumn>
              <TableColumn>IDEA TO PLANNING</TableColumn>
              <TableColumn>PLANNING TO BUILDING</TableColumn>
              <TableColumn>WHERE TO FILL IT IN</TableColumn>
            </TableHeader>
            <TableBody>
              {reqs.map((r) => (
                <TableRow key={r.id} data-testid={`gate-table-row-${r.id}`}>
                  <TableCell>{r.label}</TableCell>
                  <TableCell>{requirementColumn(r, 'Idea->Planning')}</TableCell>
                  <TableCell>{requirementColumn(r, 'Planning->Building')}</TableCell>
                  <TableCell>{r.where}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      <p className="text-small text-default-500">
        Back to <RouterLink to="/" className="text-primary hover:underline">Ideas</RouterLink>.
      </p>
    </div>
  );
}
