// Detail-page "Ready for the workbench" checklist (#943): a thin wrapper over the shared GateChecklist model.
import type { ChecklistCtx } from '../../config/gates';
import type { Idea } from '../../config/lifecycle';
import { GateChecklist } from '../gates/GateChecklist';

export function ReadyChecklist({ idea, ctx, onChanged }: { idea: Idea; ctx?: ChecklistCtx; onChanged?: (next: Idea) => void }) {
  return <GateChecklist idea={idea} ctx={ctx} onChanged={onChanged} />;
}
