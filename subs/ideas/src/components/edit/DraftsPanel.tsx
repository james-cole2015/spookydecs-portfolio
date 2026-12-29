// Drafts panel (#927): the single review queue for Igor and Tidy up proposals (D7, D20).
// Accept all is ONE call with the ids from selectAcceptAllIds (UC10). Accept bumps updatedAt, so the
// page adopts data.item (via onChanged -> readUpdatedAt); reject/Tidy/draft completion do not.
import { useEffect, useRef, useState } from 'react';
import { Button, Chip, Tooltip } from '@heroui/react';
import { SectionCard } from '@spookydecs/ui';
import { ApiError, getIdea } from '../../api/ideasApi';
import { acceptProposals, rejectProposals, startDraftPlan, type FailedRow } from '../../api/proposalsApi';
import { planDraftState, reasonText, type Idea, type PlanDraft, type Proposal, type ProposalKind } from '../../config/lifecycle';
import { selectAcceptAllIds } from '../../lib/proposalSelection';
import { HELD_REASON, isStaleSaved } from '../../lib/descriptionEval';
import { refusalText } from './ScratchpadCard';
import TidyAcceptAlert from './TidyAcceptAlert';

const POLL_MS = 3000;

const OUTDATED_COPY: Record<string, string> = {
  description_changed: 'Description changed',
  superseded: 'Replaced by a newer Tidy up',
};

const GROUPS: Array<{ kind: ProposalKind; label: string }> = [
  { kind: 'step', label: 'Steps' },
  { kind: 'material', label: 'Materials' },
  { kind: 'description', label: 'Description' },
  { kind: 'step_attrs', label: 'Step settings' },
];

const PROMPT_LABELS: Record<string, string> = { what: 'What it is', size: 'Size', where: 'Where', look: 'Look' };

interface Props {
  idea: Idea;
  dirty: boolean;
  onSaveFirst: () => Promise<boolean>;
  /** Force-adopt a server record (the caller has just saved, or the response is authoritative). */
  onChanged: (next: Idea) => void;
  /** Adopt only if the page has no unsaved edits; false = kept for after Save. */
  adoptIfClean: (next: Idea) => boolean;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function attrText(a: Record<string, unknown> | null | undefined): string {
  if (!a) return '';
  const parts: string[] = [];
  const est = num(a.est_min);
  if (est != null) parts.push(`est ${est} min`);
  if (typeof a.location === 'string') parts.push(a.location === 'either' ? 'indoor or outdoor' : a.location);
  const cure = num(a.cure_hours);
  if (cure != null) parts.push(`cure ${cure} h`);
  if (Array.isArray(a.depends_on) && a.depends_on.length > 0) parts.push(`after ${a.depends_on.length} step${a.depends_on.length === 1 ? '' : 's'}`);
  if (typeof a.estimate_confidence === 'string') parts.push(`${a.estimate_confidence} confidence`);
  return parts.join(', ');
}

function stepLabel(idea: Idea, ref: string): string {
  const steps = idea.build_instructions ?? [];
  const i = steps.findIndex((s) => s.step_id === ref);
  if (i >= 0) return steps[i].title ? `"${steps[i].title}"` : `step ${i + 1}`;
  return ref;
}

/** Headline (and attribute line) for one proposal. */
function describe(idea: Idea, p: Proposal): { title: string; attrs?: string; hints?: string } {
  const pl = p.payload ?? {};
  const hints = attrText(p.suggested as Record<string, unknown> | null | undefined) || undefined;
  switch (p.kind) {
    case 'step':
      return { title: str(pl.title) || 'Untitled step', attrs: attrText(pl) || undefined, hints };
    case 'material': {
      const name = typeof pl === 'string' ? pl : str(pl.name);
      return { title: name || 'Unnamed material', hints };
    }
    case 'description':
      return { title: str(pl.text) || 'Description' };
    case 'step_attrs': {
      const target = str(pl.target_step_id);
      const steps = idea.build_instructions ?? [];
      const i = steps.findIndex((s) => s.step_id === target);
      const where = i >= 0 ? `Set on step ${i + 1}` : 'Set on a step that is gone';
      return { title: `${where}: ${attrText(pl.attrs as Record<string, unknown>) || 'no values'}` };
    }
    default:
      return { title: p.kind };
  }
}

function similarText(idea: Idea, p: Proposal): string | null {
  const s = p.similar_to;
  if (!s) return null;
  return `Similar to ${s.kind === 'step' ? stepLabel(idea, s.ref) : s.ref}`;
}

export default function DraftsPanel({ idea, dirty, onSaveFirst, onChanged, adoptIfClean }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [draftPlan, setDraftPlan] = useState<PlanDraft | undefined>();
  const [draftNote, setDraftNote] = useState<string | null>(null);
  // A Tidy description proposal was accepted this visit: the text changed, so the checklist went stale (#945).
  const [acceptedDescription, setAcceptedDescription] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const plan = draftPlan ?? idea.plan_draft;
  const draftState = planDraftState({ plan_draft: plan });
  const running = starting || draftState === 'running';

  // Poll GET /ideas/{id} every 3 s until plan_draft is terminal or older than 15 minutes (DR5).
  useEffect(() => {
    if (draftState !== 'running') return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      try {
        const fresh = (await getIdea(idea.id)) as unknown as Idea | null;
        if (stop) return;
        const state = planDraftState({ plan_draft: fresh?.plan_draft ?? plan });
        if (fresh && state !== 'running') {
          setDraftPlan(fresh.plan_draft);
          const adopted = adoptIfClean(fresh);
          setDraftNote(finishNote(fresh.plan_draft, state, adopted));
          return;
        }
        if (state === 'stale') {
          setDraftNote('Igor took too long. Try again.');
          setDraftPlan(plan ? { ...plan, status: 'failed' } : undefined);
          return;
        }
      } catch {
        // transient: keep polling until the 15-minute stale rule ends it
      }
      if (!stop) timer = setTimeout(tick, POLL_MS);
    };
    let timer: ReturnType<typeof setTimeout> = setTimeout(tick, POLL_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftState, idea.id]);

  const proposals = (idea.proposals ?? []).filter((p) => p.status === 'pending' || p.status === 'outdated');
  const acceptAllIds = selectAcceptAllIds(idea);
  const tidyLast = idea.tidy_last;
  const gaps = (tidyLast?.gaps ?? []) as Array<{ topic?: string; question?: string; step_id?: string }>;
  const coverage = tidyLast?.prompt_coverage ?? {};

  const unmet = idea.description_unmet ?? [];
  const canDraft = !running && !dirty && idea.description_robust === true;
  const draftHint = dirty
    ? 'Save your changes first.'
    : isStaleSaved(idea)
      ? HELD_REASON
      : idea.description_robust !== true
        ? `Describe the idea first${unmet.length ? ` (still needed: ${unmet.join(', ')})` : ''}.`
        : null;

  const ensureSaved = async () => !dirty || (await onSaveFirst());

  const resolve = async (kind: 'accept' | 'reject', ids: string[], key: string) => {
    if (ids.length === 0) return;
    setError(null);
    setRowErrors({});
    setBusy(key);
    try {
      if (!(await ensureSaved())) return;
      const res = kind === 'accept' ? await acceptProposals(idea.id, ids) : await rejectProposals(idea.id, ids);
      const next = res.item ?? ((await getIdea(idea.id)) as unknown as Idea | null);
      if (next) onChanged(next);
      if (kind === 'accept' && (idea.proposals ?? []).some((p) => p.kind === 'description' && ids.includes(p.proposal_id))) {
        setAcceptedDescription(true);
      }
      if (res.failed.length > 0) setRowErrors(failureMap(res.failed));
    } catch (e) {
      if (e instanceof ApiError) {
        const rows = e.reasons.filter((r) => typeof r.proposal_id === 'string');
        if (rows.length > 0) {
          setRowErrors(failureMap(rows.map((r) => ({ proposal_id: r.proposal_id as string, code: r.code, message: r.message }))));
          setError(refusalText(e));
          return;
        }
      }
      setError(refusalText(e));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const draft = async () => {
    setError(null);
    setDraftNote(null);
    setStarting(true);
    try {
      if (!(await ensureSaved())) return;
      const started = await startDraftPlan(idea.id);
      setDraftPlan(started ?? { status: 'in_progress', started_at: new Date().toISOString() });
    } catch (e) {
      setError(refusalText(e));
    } finally {
      if (alive.current) setStarting(false);
    }
  };

  const empty = proposals.length === 0;

  return (
    <SectionCard
      id="drafts"
      title="Drafts"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="flat"
            className="h-11 sm:h-8"
            data-testid="igor-draft"
            isLoading={running}
            isDisabled={!canDraft}
            onPress={() => void draft()}
          >
            {running ? 'Igor is drafting...' : 'Draft steps with Igor'}
          </Button>
          <Button
            size="sm"
            color="primary"
            className="h-11 sm:h-8"
            data-testid="accept-all"
            isLoading={busy === 'all'}
            isDisabled={acceptAllIds.length === 0 || busy !== null}
            onPress={() => void resolve('accept', acceptAllIds, 'all')}
          >
            {`Accept all (${acceptAllIds.length})`}
          </Button>
        </div>
      }
    >
      {acceptedDescription && isStaleSaved(idea) && !dirty && (
        <div className="mb-2">
          <TidyAcceptAlert idea={idea} onChanged={onChanged} />
        </div>
      )}
      {draftHint && !running && (
        <p className="mb-2 text-small text-default-500" data-testid="igor-hint">
          {draftHint}
        </p>
      )}
      {running && (
        <p className="mb-2 text-small text-default-600" role="status" data-testid="igor-running">
          Igor is drafting. This can take a minute; you can keep working.
        </p>
      )}
      {draftNote && !running && (
        <p className="mb-2 text-small text-default-600" data-testid="igor-result">
          {draftNote}
        </p>
      )}
      {error && (
        <p className="mb-2 text-small text-danger" role="alert" data-testid="drafts-error">
          {error}
        </p>
      )}

      {empty ? (
        <p className="text-small text-default-500" data-testid="drafts-empty">
          Nothing waiting. Write notes and Tidy up, or ask Igor.
        </p>
      ) : (
        GROUPS.map((g) => {
          const rows = proposals.filter((p) => p.kind === g.kind);
          if (rows.length === 0) return null;
          return (
            <section key={g.kind} className="mb-4 last:mb-0" aria-label={g.label} data-testid={`drafts-group-${g.kind}`}>
              <h3 className="mb-2 text-small font-semibold text-default-600">
                {g.label} ({rows.length})
              </h3>
              <ul className="flex flex-col gap-2">
                {rows.map((p) => (
                  <ProposalRow
                    key={p.proposal_id}
                    idea={idea}
                    p={p}
                    error={rowErrors[p.proposal_id]}
                    busy={busy !== null}
                    working={busy === p.proposal_id}
                    onAccept={() => void resolve('accept', [p.proposal_id], p.proposal_id)}
                    onReject={() => void resolve('reject', [p.proposal_id], p.proposal_id)}
                  />
                ))}
              </ul>
            </section>
          );
        })
      )}

      {tidyLast && (gaps.length > 0 || Object.keys(coverage).length > 0) && (
        <div className="mt-4 rounded-medium border border-divider p-3" data-testid="tidy-last">
          <p className="text-tiny font-semibold uppercase text-default-500">Last Tidy up</p>
          {Object.keys(coverage).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2" aria-label="Notes cover">
              {Object.keys(PROMPT_LABELS).map((k) => (
                <Chip key={k} size="sm" variant="flat" color={coverage[k] ? 'success' : 'default'} data-testid={`coverage-${k}`}>
                  {PROMPT_LABELS[k]}: {coverage[k] ? 'covered' : 'not covered'}
                </Chip>
              ))}
            </div>
          )}
          {gaps.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-small text-foreground/80" data-testid="tidy-gaps">
              {gaps.map((gap, i) => (
                <li key={i}>
                  {gap.topic === 'existing_step' && gap.step_id ? `Note on ${stepLabel(idea, gap.step_id)}: ` : ''}
                  {gap.question}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </SectionCard>
  );
}

function failureMap(rows: FailedRow[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const r of rows) {
    m[r.proposal_id] = reasonText({ code: r.code, message: r.message });
  }
  return m;
}

function finishNote(plan: PlanDraft | undefined, state: string, adopted: boolean): string {
  if (state === 'failed') return plan?.error ? `Igor could not draft this: ${plan.error}` : 'Igor could not draft this. Try again.';
  const added = plan?.proposals_added ?? 0;
  const dropped = plan?.dropped?.length ?? 0;
  return (
    `Igor added ${added} draft${added === 1 ? '' : 's'}` +
    (dropped ? `; ${dropped} dropped as invalid` : '') +
    (adopted ? '.' : '. Save your changes to load them.')
  );
}

interface RowProps {
  idea: Idea;
  p: Proposal;
  error?: string;
  busy: boolean;
  working: boolean;
  onAccept: () => void;
  onReject: () => void;
}

function ProposalRow({ idea, p, error, busy, working, onAccept, onReject }: RowProps) {
  const d = describe(idea, p);
  const outdated = p.status === 'outdated' || !!p.outdated_reason;
  const similar = similarText(idea, p);
  const evidence = p.evidence ? Object.entries(p.evidence).map(([k, v]) => `${k}: "${v}"`).join('\n') : '';
  const title = (
    <span className={p.kind === 'description' ? 'line-clamp-3' : undefined}>{d.title}</span>
  );
  return (
    <li className="rounded-medium border border-divider p-3" data-testid="draft-row" data-proposal-id={p.proposal_id} data-kind={p.kind}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-small font-medium text-foreground">{evidence ? <Tooltip content={<span className="whitespace-pre-wrap">{evidence}</span>}>{title}</Tooltip> : title}</p>
          {d.attrs && <p className="text-small text-default-600">{d.attrs}</p>}
          {d.hints && (
            <p className="text-small italic text-default-500" data-testid="draft-hints">
              <span className="border-b border-dotted border-default-400">{d.hints}</span> (guess)
            </p>
          )}
          {p.rationale && <p className="text-tiny text-default-500">{p.rationale}</p>}
        </div>
        <div className="flex flex-wrap gap-1">
          <Chip size="sm" variant="flat" color={p.source === 'igor' ? 'secondary' : 'primary'} data-testid="draft-source">
            {p.source === 'igor' ? 'Igor' : 'Tidy up'}
          </Chip>
          {similar && (
            <Chip size="sm" variant="flat" color="warning" data-testid="draft-similar">
              {similar}
            </Chip>
          )}
          {outdated && (
            <Chip size="sm" variant="flat" color="default" data-testid="draft-outdated">
              {OUTDATED_COPY[p.outdated_reason ?? ''] ?? 'Out of date'}
            </Chip>
          )}
          {String(p.confidence) === 'low' && (
            <Chip size="sm" variant="flat" color="warning" data-testid="draft-low">
              Low confidence
            </Chip>
          )}
        </div>
      </div>
      {error && (
        <p className="mt-1 text-small text-danger" role="alert" data-testid="draft-error">
          {error}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <Button size="sm" color="primary" variant="flat" className="h-11 flex-1 sm:h-8 sm:flex-none" data-testid="draft-accept" isLoading={working} isDisabled={busy || outdated} onPress={onAccept}>
          Accept
        </Button>
        <Button size="sm" variant="light" className="h-11 flex-1 sm:h-8 sm:flex-none" data-testid="draft-reject" isDisabled={busy} onPress={onReject}>
          Reject
        </Button>
      </div>
    </li>
  );
}
