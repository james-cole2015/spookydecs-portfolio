// StageActions slot (UC4, #929): Start build (Planning) and Send back to Planning (Building).
// Named export; mounted by SummaryHeader. Refusals come from ApiError.reasons through reasonText.
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '@heroui/react';
import { useToast } from '@spookydecs/ui';
import { ApiError, getIdeaV2, type GateReason } from '../api/ideasApi';
import { STALE_COPY, isStaleWrite, sendBack, startBuild, warningText } from '../api/lifecycleApi';
import { reasonText, seasonState, type Idea } from '../config/lifecycle';
import { SendBackModal, type SendBackError } from './SendBackModal';

export interface StageActionsProps {
  idea: Idea;
  onChanged: (next: Idea) => void;
}

function toRefusal(err: unknown): { message: string; reasons: GateReason[]; stale?: boolean } {
  if (err instanceof ApiError && isStaleWrite(err)) return { message: STALE_COPY, reasons: [], stale: true };
  if (err instanceof ApiError) return { message: err.message, reasons: err.reasons };
  return { message: err instanceof Error ? err.message : 'Something went wrong', reasons: [] };
}

function formatOpens(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function StageActions({ idea, onChanged }: StageActionsProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ message: string; reasons: GateReason[]; stale?: boolean } | null>(null);
  const [sendBackOpen, setSendBackOpen] = useState(false);
  const [sendBackError, setSendBackError] = useState<SendBackError | null>(null);

  if (idea.status !== 'Planning' && idea.status !== 'Building') return null;

  const season = seasonState();

  async function reload() {
    try {
      const fresh = await getIdeaV2(idea.id);
      if (fresh) {
        setRefusal(null);
        setSendBackError(null);
        setSendBackOpen(false);
        onChanged(fresh);
      }
    } catch {
      toast.showError('Could not reload. Refresh the page.');
    }
  }

  async function onStart() {
    setBusy(true);
    setRefusal(null);
    try {
      const { idea: next, warnings } = await startBuild(idea);
      warnings.forEach((w) => toast.showWarning(warningText(w)));
      toast.showSuccess('Build started');
      onChanged(next);
    } catch (e) {
      setRefusal(toRefusal(e));
    } finally {
      setBusy(false);
    }
  }

  async function onSendBack(v: { reason?: string; targetYear?: number }) {
    setBusy(true);
    setSendBackError(null);
    try {
      const { idea: next, warnings } = await sendBack(idea, { reason: v.reason, targetYear: v.targetYear });
      warnings.forEach((w) => toast.showWarning(warningText(w)));
      toast.showSuccess('Slot freed. Steps and work log kept.');
      setSendBackOpen(false);
      onChanged(next);
    } catch (e) {
      const r = toRefusal(e);
      if (r.stale) {
        // The modal has no room for an action; refetch, close it and say why.
        toast.showWarning(STALE_COPY);
        await reload();
      } else {
        setSendBackError(r);
      }
    } finally {
      setBusy(false);
    }
  }

  if (idea.status === 'Planning') {
    return (
      <div className="flex flex-col items-start gap-1" data-testid="stage-actions">
        <Button
          size="sm"
          color="primary"
          isLoading={busy}
          isDisabled={!season.open}
          onPress={onStart}
          data-testid="start-build"
        >
          Start build
        </Button>
        {!season.open && (
          <p className="text-tiny text-default-500" data-testid="start-build-helper">
            Builds open on {formatOpens(season.opensOn)}
          </p>
        )}
        {refusal && (
          <div role="alert" className="flex max-w-xs flex-col gap-1 text-small text-danger" data-testid="start-build-refusal">
            {refusal.reasons.length > 0 ? (
              refusal.reasons.map((r, i) => <p key={`${r.code}-${i}`}>{reasonText(r)}</p>)
            ) : (
              <p>{refusal.message}</p>
            )}
            {refusal.stale ? (
              <Button size="sm" variant="flat" onPress={reload} data-testid="stale-reload">
                Reload
              </Button>
            ) : (
              <RouterLink to={`/${idea.id}`} className="w-fit text-primary hover:underline">
                See what is missing
              </RouterLink>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <Button
        size="sm"
        variant="flat"
        color="warning"
        onPress={() => {
          setSendBackError(null);
          setSendBackOpen(true);
        }}
        data-testid="send-back"
      >
        Send back to Planning
      </Button>
      <SendBackModal
        variant="sendBack"
        title={idea.title}
        isOpen={sendBackOpen}
        onClose={() => setSendBackOpen(false)}
        onConfirm={onSendBack}
        defaultTargetYear={idea.target_year}
        isLoading={busy}
        error={sendBackError}
      />

    </>
  );
}
