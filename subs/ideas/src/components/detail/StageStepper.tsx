// Stage stepper (Idea - Planning - Building - Built). Passed is an outcome, shown as a chip
// instead of a step. Reuses the shared Stepper (UC9); display only.
import { Stepper, StatusChip } from '@spookydecs/ui';
import { STAGE_COLOR, type Idea } from '../../config/lifecycle';
import { formatDate } from '../../lib/format';

const STEPS = ['Idea', 'Planning', 'Building', 'Built'];

export function StageStepper({ idea }: { idea: Idea }) {
  if (idea.status === 'Passed') {
    return (
      <div className="flex flex-wrap items-center gap-2" data-testid="stage-stepper">
        <StatusChip value="Passed" colorMap={STAGE_COLOR} size="md" />
        <span className="text-small text-default-500">
          {idea.passed_at ? `Passed on ${formatDate(idea.passed_at.slice(0, 10))}` : 'Passed'}
          {idea.passed_reason ? `: ${idea.passed_reason}` : ''}
        </span>
      </div>
    );
  }
  const current = Math.max(1, STEPS.indexOf(idea.status) + 1);
  return (
    <div data-testid="stage-stepper">
      <Stepper steps={STEPS} current={current} compact className="mb-0" />
    </div>
  );
}
