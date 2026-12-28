// "How ideas move" (#943): a workflow guide. The requirement rows are rendered from config/gates.ts (GATES), the
// same definitions the per-idea checklist uses; display copy and page prose live in components/workflow.
// Static reference (no data), a route and not admin-only (decided 2026-12-28).
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Button } from '@heroui/react';
import { CalendarClock, ClipboardList, Cog, Info, LayoutGrid } from 'lucide-react';
import { Breadcrumbs, PageHeader } from '@spookydecs/ui';
import { GATES } from '../config/gates';
import { READY_HEADING } from '../config/lifecycle';
import { LifecycleDiagram } from '../components/workflow/LifecycleDiagram';
import { OtherTransitions } from '../components/workflow/OtherTransitions';
import { RequirementsReference } from '../components/workflow/RequirementsReference';
import { RequirementGroup, RequirementRow, TransitionCard } from '../components/workflow/TransitionCard';
import { CARD_COPY, PLAUSIBILITY_NOTE, WORKFLOW_INTRO, groupRequirements, requirementCount } from '../components/workflow/workflowModel';

const plural = (n: number) => `${n} requirement${n === 1 ? '' : 's'}`;
const SYSTEM_ICON: Record<string, JSX.Element> = {
  window: <CalendarClock size={14} />,
  slot: <LayoutGrid size={14} />,
};

export default function WorkflowPage() {
  const navigate = useNavigate();
  const a = GATES['Idea->Planning'];
  const b = GATES['Planning->Building'];
  const c = GATES['Building->Built'];
  const bGroups = groupRequirements('Planning->Building');
  return (
    <div className="flex flex-col gap-8" data-testid="workflow-page">
      <div className="flex flex-col gap-2">
        <Breadcrumbs crumbs={[{ label: 'Ideas', to: '/' }, { label: 'How stages work' }]} />
        <PageHeader
          title="How ideas move"
          subtitle={WORKFLOW_INTRO}
          actions={
            <Button size="sm" variant="flat" onPress={() => navigate('/list')}>
              Browse ideas
            </Button>
          }
        />
      </div>

      <LifecycleDiagram />

      <div className="flex flex-col gap-4">
        <TransitionCard
          testId="gate-Idea->Planning"
          from={a.from}
          to={a.to}
          heading={CARD_COPY.ideaToPlanning.heading}
          description={CARD_COPY.ideaToPlanning.description}
          countLabel={plural(requirementCount('Idea->Planning'))}
        >
          <ul className="flex flex-col gap-3" data-testid="gate-rows">
            {a.requirements.map((r) => (
              <RequirementRow key={r.id} req={r} />
            ))}
          </ul>
        </TransitionCard>

        <TransitionCard
          id="ready"
          testId="gate-Planning->Building"
          from={b.from}
          to={b.to}
          heading={READY_HEADING}
          description={CARD_COPY.planningToBuilding.description}
          countLabel={plural(requirementCount('Planning->Building'))}
        >
          <RequirementGroup title="Project readiness" icon={<ClipboardList size={14} />} count={bGroups.project.length}>
            {bGroups.project.map((r) => (
              <RequirementRow key={r.id} req={r} />
            ))}
          </RequirementGroup>
          <RequirementGroup title="System requirements" icon={<Cog size={14} />} count={bGroups.system.length}>
            {bGroups.system.map((r) => (
              <RequirementRow key={r.id} req={r} icon={SYSTEM_ICON[r.id] ?? <Info size={14} />} />
            ))}
          </RequirementGroup>
          <div className="flex gap-3 rounded-medium border border-divider bg-content2/40 p-3 text-small" data-testid="override-note">
            <Info size={16} className="mt-0.5 shrink-0 text-default-500" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <span className="font-medium text-foreground">{PLAUSIBILITY_NOTE.title}</span>
              <span className="text-default-600">{PLAUSIBILITY_NOTE.body}</span>
            </div>
          </div>
        </TransitionCard>

        <TransitionCard
          testId="gate-Building->Built"
          from={c.from}
          to={c.to}
          heading={CARD_COPY.buildingToBuilt.heading}
          description={CARD_COPY.buildingToBuilt.description}
          countLabel="No prerequisites"
          compact
        >
          <p className="text-small text-default-600" data-testid="no-prerequisites">
            {CARD_COPY.buildingToBuilt.note}
          </p>
        </TransitionCard>
      </div>

      <OtherTransitions />

      <RequirementsReference />

      <p className="text-small text-default-500">
        Back to <RouterLink to="/" className="text-primary hover:underline">Ideas</RouterLink>.
      </p>
    </div>
  );
}
