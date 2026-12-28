// "Accept all estimates" (#943): one call through the SAME accept path as the Drafts panel (UC10).
// The id selection is selectAcceptAllIds (no second selector); the call is proposalsApi.acceptProposals.
// step_attrs proposals only carry est_min/location, so accepting them does not stale the steps check.
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '@heroui/react';
import { Sparkles } from 'lucide-react';
import { acceptProposals, type FailedRow } from '../../api/proposalsApi';
import { reasonText, type Idea } from '../../config/lifecycle';
import { selectAcceptAllIds } from '../../lib/proposalSelection';

interface Result {
  accepted: number;
  total: number;
  failed: Array<{ proposal_id: string; text: string }>;
}

function stepTitle(idea: Idea, proposalId: string): string | undefined {
  const p = (idea.proposals ?? []).find((x) => x.proposal_id === proposalId);
  const target = p?.payload?.target_step_id;
  if (typeof target !== 'string') return undefined;
  return (idea.build_instructions ?? []).find((s) => s.step_id === target)?.title;
}

export function AcceptEstimatesBanner({ idea, onChanged }: { idea: Idea; onChanged: (next: Idea) => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  const ids = selectAcceptAllIds(idea, { kinds: ['step_attrs'] });
  const needsAttrs = (idea.plan_gaps ?? []).some((g) => g.code === 'STEP_NEEDS_EST' || g.code === 'STEP_NEEDS_LOCATION');

  async function accept() {
    setBusy(true);
    setError('');
    const total = ids.length;
    try {
      const res = await acceptProposals(idea.id, ids);
      const failed = res.failed.map((f: FailedRow) => {
        const title = stepTitle(idea, f.proposal_id);
        const text = reasonText({ code: f.code, message: f.message });
        return { proposal_id: f.proposal_id, text: title ? `${title}: ${text}` : text };
      });
      setResult({ accepted: total - failed.length, total, failed });
      if (res.item) onChanged(res.item);
    } catch (e) {
      const err = e as { reasons?: Array<{ code: string; message?: string; proposal_id?: string }>; message?: string };
      const rows = (err.reasons ?? []).filter((r) => typeof r.proposal_id === 'string');
      if (rows.length > 0) {
        setResult({
          accepted: 0,
          total,
          failed: rows.map((r) => ({ proposal_id: r.proposal_id as string, text: reasonText(r) })),
        });
      } else {
        setError(err.message || 'Could not accept the estimates. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  const resultBlock = result && (
    <div role="status" className="flex flex-col gap-1 text-small" data-testid="accept-estimates-result">
      {result.failed.length === 0 ? (
        <p className="text-success">
          {result.accepted} estimate{result.accepted === 1 ? '' : 's'} and location{result.accepted === 1 ? '' : 's'} accepted.
          Your steps check is still current: estimates do not change it.
        </p>
      ) : (
        <>
          <p className="font-medium text-foreground">
            {result.accepted} of {result.total} accepted. {result.failed.length} could not be applied.
          </p>
          <ul className="list-disc pl-5 text-default-600">
            {result.failed.map((f) => (
              <li key={f.proposal_id}>{f.text}</li>
            ))}
          </ul>
          <RouterLink to={`/${idea.id}/edit#steps`} className="w-fit text-primary hover:underline">
            Fix on the edit page
          </RouterLink>
        </>
      )}
    </div>
  );

  if (ids.length > 0) {
    return (
      <div className="flex flex-col gap-2 rounded-medium border border-primary-200 bg-primary/10 p-3" data-testid="accept-estimates">
        <div className="flex items-start gap-2 text-small">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-foreground">
            Igor suggested estimates and locations for {ids.length} step{ids.length === 1 ? '' : 's'}. Accepting fills in every step.
            You can change any of them later.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" color="primary" isLoading={busy} onPress={accept} data-testid="accept-estimates-btn">
            {busy ? 'Accepting...' : 'Accept all estimates'}
          </Button>
          <RouterLink to={`/${idea.id}/edit#drafts`} className="text-small text-primary hover:underline">
            Review one by one
          </RouterLink>
        </div>
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
        {resultBlock}
      </div>
    );
  }

  if (result) return <div className="rounded-medium border border-divider p-3">{resultBlock}</div>;

  if (!needsAttrs) return null;
  return (
    <div className="rounded-medium border border-divider p-3 text-small text-default-600" data-testid="accept-estimates-none">
      <p>
        No estimates yet. <RouterLink to={`/${idea.id}/edit#steps`} className="text-primary hover:underline">Fill these in on the edit page</RouterLink>
        {idea.description_robust === true && (
          <>
            , or ask Igor to draft them:{' '}
            <RouterLink to={`/${idea.id}/edit#drafts`} className="text-primary hover:underline">
              Open Drafts
            </RouterLink>
          </>
        )}
        .
      </p>
    </div>
  );
}
