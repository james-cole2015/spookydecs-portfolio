// Summary header: title, chips, id, and the header actions (UC4 split, UI-5):
// Edit, Pass on this (UC5c dialog composed inline), Restore, Complete build, <StageActions>.
// The server owns every gate; refusals are shown from ApiError.reasons.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Chip, Textarea } from '@heroui/react';
import { ConfirmDialog, SeasonChip, StatusChip, useToast } from '@spookydecs/ui';
import { ApiError, putIdea } from '../../api/ideasApi';
import { STALE_COPY, isStaleWrite } from '../../api/lifecycleApi';
import { STAGE_COLOR, readUpdatedAt, reasonText, type Idea } from '../../config/lifecycle';
import { StageActions } from '../StageActions';

/** Bench size shown in the header caption and the checklist's slot row (the server owns the real cap). */
export const BENCH_MAX = 3;

export function SummaryHeader({
  idea,
  benchCount,
  onChanged,
  onCompleteBuild,
}: {
  idea: Idea;
  /** count(Building) from one listIdeas() call (UI-7); undefined while loading or on failure. */
  benchCount?: number;
  onChanged: (next: Idea) => void;
  onCompleteBuild: () => void;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [passOpen, setPassOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string[]>([]);

  const stage = idea.status;
  const canEdit = stage !== 'Passed';
  const canPass = stage !== 'Built' && stage !== 'Passed';
  const ready = !!idea.ready_to_complete;

  function describeError(err: unknown): string[] {
    if (err instanceof ApiError && isStaleWrite(err)) return [STALE_COPY];
    if (err instanceof ApiError && err.reasons.length > 0) return err.reasons.map((r) => reasonText(r));
    return [(err as Error).message || 'Something went wrong'];
  }

  async function pass() {
    setBusy(true);
    setRefusal([]);
    try {
      const text = reason.trim();
      const { data } = await putIdea(idea, { status: 'Passed', ...(text ? { passed_reason: text } : {}) }, { expectedUpdatedAt: readUpdatedAt(idea) });
      toast.showSuccess('Passed on this idea');
      setPassOpen(false);
      setReason('');
      onChanged(data);
    } catch (err) {
      setRefusal(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    try {
      const { data } = await putIdea(idea, { status: 'Idea' }, { expectedUpdatedAt: readUpdatedAt(idea) });
      toast.showSuccess('Restored to Idea');
      onChanged(data);
    } catch (err) {
      toast.showError(describeError(err).join(' '));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3" data-testid="summary-header">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip value={stage} colorMap={STAGE_COLOR} size="md" />
        <SeasonChip value={idea.season} size="md" />
        {idea.target_year != null && (
          <Chip size="md" variant="flat">
            {idea.target_year} offseason
          </Chip>
        )}
        {ready && stage === 'Building' && (
          <Chip size="md" variant="flat" color="success">
            Ready to complete
          </Chip>
        )}
        {idea.stale && (
          <Chip size="md" variant="flat" color="warning">
            Stale
          </Chip>
        )}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold text-foreground">{idea.title}</h1>
          <p className="mt-1 break-all font-mono text-tiny text-default-400">{idea.id}</p>
          {stage === 'Building' && benchCount !== undefined && (
            <p className="mt-1 text-small text-default-500" title="Counts ideas only, not repairs">
              Bench slot {benchCount} of {BENCH_MAX} <span className="text-tiny text-default-400">(ideas only)</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button size="sm" variant="flat" onPress={() => navigate(`/${idea.id}/edit`)}>
              Edit
            </Button>
          )}
          {stage === 'Building' && (
            <Button
              size="sm"
              color={ready ? 'primary' : 'default'}
              variant={ready ? 'solid' : 'flat'}
              onPress={onCompleteBuild}
              data-testid="header-complete-build"
            >
              Complete build
            </Button>
          )}
          {stage === 'Passed' && (
            <Button size="sm" variant="flat" color="primary" isLoading={busy} onPress={restore}>
              Restore
            </Button>
          )}
          {canPass && (
            <Button
              size="sm"
              variant="flat"
              color="warning"
              onPress={() => {
                setRefusal([]);
                setPassOpen(true);
              }}
            >
              Pass on this
            </Button>
          )}
          <StageActions idea={idea} onChanged={onChanged} />
        </div>
      </div>

      <ConfirmDialog
        isOpen={passOpen}
        title={`Pass on this idea? ${idea.title}`}
        confirmLabel="Pass"
        confirmColor="warning"
        isLoading={busy}
        onConfirm={pass}
        onClose={() => (busy ? undefined : setPassOpen(false))}
        confirmTestId="pass-confirm"
        body={
          <div className="flex flex-col gap-3">
            <p className="text-small text-default-500">You can restore it later from the Passed list.</p>
            <Textarea
              label="Reason (optional)"
              minRows={2}
              value={reason}
              onValueChange={setReason}
              classNames={{ input: 'text-base' }}
            />
            {refusal.length > 0 && (
              <ul className="list-disc pl-5 text-small text-danger" role="alert">
                {refusal.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        }
      />
    </div>
  );
}
