// Horizontal lifecycle: Idea -> Planning -> Building -> Built, with Passed as a dashed side branch (#943).
// Stage colors come from STAGE_COLOR via the shared StatusChip. Decorative connectors are aria-hidden; the
// sr-only sentence carries the same meaning for assistive tech.
import { ChevronRight } from 'lucide-react';
import { StatusChip } from '@spookydecs/ui';
import { STAGE_COLOR } from '../../config/lifecycle';
import { PASSED_NOTE, PRIMARY_STAGES, STAGE_TAGLINE } from './workflowModel';

const DASH = 'border-dashed border-default-300';

function StageNode({ stage, tagline, dashed }: { stage: string; tagline: string; dashed?: boolean }) {
  return (
    <div
      className={`flex min-w-0 flex-col items-center gap-1 rounded-medium border bg-content1 px-1 py-2 sm:px-3 sm:py-3 ${dashed ? DASH : 'border-divider'}`}
      data-testid={`stage-node-${stage}`}
    >
      <StatusChip value={stage} colorMap={STAGE_COLOR} />
      <span className="text-tiny text-default-500">{tagline}</span>
    </div>
  );
}

const COLS = 'grid grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]';

export function LifecycleDiagram() {
  return (
    <section aria-labelledby="lifecycle-heading" className="flex flex-col gap-3" data-testid="lifecycle">
      <h2 id="lifecycle-heading" className="sr-only">
        Lifecycle
      </h2>
      <p className="sr-only">
        An idea moves from Idea to Planning to Building to Built. Passed is a separate state reachable from any of those stages.
      </p>
      <div className="rounded-large border border-divider p-3 sm:p-5" data-testid="stage-strip">
        <div className={`${COLS} items-center`} aria-hidden="false">
          {PRIMARY_STAGES.map((s, i) => (
            <div key={s} className="contents">
              {i > 0 && (
                <span className="px-0.5 text-default-400 sm:px-2" aria-hidden="true">
                  <ChevronRight size={14} />
                </span>
              )}
              <StageNode stage={s} tagline={STAGE_TAGLINE[s]} />
            </div>
          ))}
        </div>

        {/* Dashed bracket: a stub under every primary stage, joined by a rail, dropping to Passed. */}
        <div className={COLS} aria-hidden="true" data-testid="passed-connector">
          <div className={`ml-[50%] h-5 rounded-bl-medium border-b border-l ${DASH}`} />
          <div className={`border-b ${DASH}`} />
          <div className={`flex justify-center border-b ${DASH}`}>
            <div className={`h-5 border-l ${DASH}`} />
          </div>
          <div className={`border-b ${DASH}`} />
          <div className={`flex justify-center border-b ${DASH}`}>
            <div className={`h-5 border-l ${DASH}`} />
          </div>
          <div className={`border-b ${DASH}`} />
          <div className={`mr-[50%] h-5 rounded-br-medium border-b border-r ${DASH}`} />
        </div>
        <div className="flex justify-center" aria-hidden="true">
          <div className={`h-4 border-l ${DASH}`} />
        </div>
        <div className="flex justify-center" data-testid="passed-branch">
          <div className="w-32">
            <StageNode stage="Passed" tagline="Set aside" dashed />
          </div>
        </div>
      </div>
      <p className="text-small text-default-500" data-testid="passed-note">
        {PASSED_NOTE}
      </p>
    </section>
  );
}
