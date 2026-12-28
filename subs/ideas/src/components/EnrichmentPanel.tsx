/**
 * EnrichmentPanel — the "Ask Igor" UI (#334 task 9).
 *
 * Trigger → POST /ideas/{id}/enrich (202, optimistic in_progress) → poll
 * GET /ideas/{id} to render the agent_enrichment contract (photos,
 * purchase_links, materials, instructions, estimated_cost, tags) with
 * loading / partial / failed states.
 *
 * Polling (via the shared useResumablePoll hook, #396/#572) is elapsed-time
 * based (from agent_enrichment.started_at), not tick counted, so a remount
 * mid-flight resumes in the correct phase: a fast 4s cadence for the first
 * POLL_FAST_PHASE_MS (covers the common case), then a sparser
 * POLL_SLOW_INTERVAL_MS cadence out to POLL_CEILING_MS — sized just past the
 * backend worker's 900s Lambda timeout, since nothing can still be running
 * past that. Past the ceiling, automatic polling stops and a manual "Check
 * now" button takes over — the backend's single atomic agent_enrichment
 * write means one fresh GET either has the answer or not.
 */
import { useEffect, useState } from 'react';
import { Accordion, AccordionItem, Button, Chip, Spinner } from '@heroui/react';
import { Wand2, RefreshCw } from 'lucide-react';
import { PhotoLightbox, useResumablePoll, useToast, type LightboxPhoto } from '@spookydecs/ui';
import { ApiError, getIdea, startEnrichment } from '../api/ideasApi';
import { REASON_COPY } from '../config/lifecycle';
import { HELD_REASON } from '../lib/descriptionEval';
import type { AgentEnrichment, EnrichmentLink, EnrichmentStep } from '../config/ideasConfig';

const POLL_FAST_INTERVAL_MS = 4000;
const POLL_FAST_PHASE_MS = 2 * 60 * 1000; // 2 min
const POLL_SLOW_INTERVAL_MS = 20 * 1000;
const POLL_CEILING_MS = 930 * 1000; // just past the worker's 900s Lambda timeout

const SUB_AGENT_ROWS = [
  { key: 'photos', label: 'Photos' },
  { key: 'purchase_links', label: 'Purchase Links' },
  { key: 'research', label: 'Research' },
];

/** Copy for `description_unmet` / `unmet[]` codes (drafting DR9). */
const UNMET_COPY: Record<string, string> = {
  what: 'Say what it is.',
  size: 'Give its size.',
  where: 'Say where it goes.',
  look: 'Describe how it looks.',
  length: 'Write a longer description.',
};

function unmetLines(unmet?: string[]): string[] {
  return (unmet ?? []).map((u) => UNMET_COPY[u] ?? u);
}

function titleCase(raw: string): string {
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function SubAgentChip({ state }: { state: string }) {
  const map: Record<string, { color: 'default' | 'success' | 'danger' | 'warning'; label: string }> = {
    pending: { color: 'warning', label: 'Pending' },
    complete: { color: 'success', label: '✓ Complete' },
    empty: { color: 'default', label: 'None found' },
    failed: { color: 'danger', label: '✗ Failed' },
  };
  const m = map[state] || { color: 'default' as const, label: state };
  return (
    <Chip size="sm" variant="flat" color={m.color}>
      {m.label}
    </Chip>
  );
}

function SubAgentPanel({ subAgents }: { subAgents?: Record<string, string> }) {
  if (!subAgents) return null;
  return (
    <div className="flex flex-wrap gap-4 rounded-medium bg-default-100 px-4 py-3">
      {SUB_AGENT_ROWS.map((r) => (
        <div key={r.key} className="flex items-center gap-2">
          <span className="text-small text-default-500">{r.label}</span>
          <SubAgentChip state={subAgents[r.key] || 'pending'} />
        </div>
      ))}
    </div>
  );
}

function PhotosBlock({ photos }: { photos: NonNullable<AgentEnrichment['photos']> }) {
  const lb: LightboxPhoto[] = photos.map((p) => ({ url: p.url, alt: p.alt, caption: p.source }));
  return (
    <Block label="Photos">
      <PhotoLightbox
        photos={lb}
        className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2"
        thumbnailClassName="aspect-square h-full w-full rounded-medium object-cover"
      />
    </Block>
  );
}

function LinksBlock({ links }: { links: EnrichmentLink[] }) {
  const byCategory: Record<string, EnrichmentLink[]> = {};
  for (const l of links) {
    const cat = titleCase(l.category || 'Other');
    (byCategory[cat] ||= []).push(l);
  }
  return (
    <Block label="Purchase Links">
      <div className="flex flex-col gap-4">
        {Object.entries(byCategory).map(([cat, items]) => (
          <LinkGroup key={cat} category={cat} items={items} />
        ))}
      </div>
    </Block>
  );
}

function LinkGroup({ category, items }: { category: string; items: EnrichmentLink[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, 3);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-tiny font-semibold uppercase tracking-wide text-default-400">{category}</p>
      {visible.map((l, i) => (
        <div key={i} className="flex items-center gap-2 text-small">
          <span className="font-medium text-foreground">{l.retailer}</span>
          <span className="flex-1 truncate text-default-500">{l.product}</span>
          {l.price_usd != null && (
            <span className="text-default-400">${Number(l.price_usd).toFixed(2)}</span>
          )}
          <a
            href={l.url || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            Buy ↗
          </a>
        </div>
      ))}
      {items.length > 3 && (
        <Button size="sm" variant="light" className="w-fit" onPress={() => setExpanded((e) => !e)}>
          {expanded ? 'Show less' : `Show ${items.length - 3} more`}
        </Button>
      )}
    </div>
  );
}

function MaterialsBlock({ materials }: { materials: NonNullable<AgentEnrichment['materials']> }) {
  return (
    <Block label="Materials">
      <ul className="list-disc pl-5 text-small text-default-600">
        {materials.map((m, i) => {
          const meta = [m.quantity, m.notes].filter(Boolean).join(' — ');
          return (
            <li key={i}>
              {m.item}
              {meta && <span className="text-default-400"> · {meta}</span>}
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

function InstructionsBlock({ steps }: { steps: EnrichmentStep[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? steps : steps.slice(0, 3);
  return (
    <Block label="Instructions">
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-small">
        {visible.map((s, i) => (
          <li key={i}>
            <span className="font-medium text-foreground">{s.title || `Step ${s.step ?? i + 1}`}</span>
            {s.detail && <p className="text-default-500">{s.detail}</p>}
          </li>
        ))}
      </ol>
      {steps.length > 3 && (
        <Button size="sm" variant="light" className="w-fit" onPress={() => setExpanded((e) => !e)}>
          {expanded ? 'Show less' : `Show ${steps.length - 3} more steps`}
        </Button>
      )}
    </Block>
  );
}

function CostBlock({ cost }: { cost: NonNullable<AgentEnrichment['estimated_cost']> }) {
  const { diy_build: diy, pre_made_alternative: pre } = cost;
  if (!diy && !pre) return null;
  const row = (label: string, obj?: { range_usd?: string; notes?: string }) =>
    obj ? (
      <div className="flex flex-col gap-0.5 rounded-medium bg-default-100 px-3 py-2">
        <span className="text-tiny uppercase tracking-wide text-default-400">{label}</span>
        <span className="text-medium font-semibold text-foreground">{obj.range_usd}</span>
        {obj.notes && <span className="text-tiny text-default-400">{obj.notes}</span>}
      </div>
    ) : null;
  return (
    <Block label="Estimated Cost">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {row('DIY Build', diy)}
        {row('Pre-made', pre)}
      </div>
    </Block>
  );
}

function TagsBlock({ tags }: { tags: string[] }) {
  return (
    <Block label="AI-Suggested Tags">
      <div className="flex flex-wrap gap-1.5">
        {tags.map((t) => (
          <Chip key={t} size="sm" variant="flat" color="primary">
            {t}
          </Chip>
        ))}
      </div>
    </Block>
  );
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-small font-semibold text-foreground">{label}</p>
      {children}
    </div>
  );
}

function hasAnyResults(ae: AgentEnrichment): boolean {
  return Boolean(
    ae.photos?.length ||
      ae.purchase_links?.length ||
      ae.materials?.length ||
      ae.instructions?.length ||
      ae.estimated_cost?.diy_build ||
      ae.estimated_cost?.pre_made_alternative ||
      ae.tags?.length,
  );
}

export function EnrichmentPanel({
  ideaId,
  initial,
  readOnly = false,
  descriptionRobust,
  descriptionUnmet,
  descriptionStale = false,
}: {
  ideaId: string;
  initial?: AgentEnrichment;
  /** Server-derived (DR9). `false` disables Ask Igor; absent = unknown, button stays enabled. */
  descriptionRobust?: boolean;
  /** Unmet description criteria (`what|size|where|look|length`) shown while the gate is closed. */
  descriptionUnmet?: string[];
  /** The checklist is out of date (DR11): the gate is closed for that reason, not four missing prompts. */
  descriptionStale?: boolean;
  /** Suppress the "Ask Igor" / "Re-fetch" trigger buttons (matrix: agent_enrichment readonly). */
  readOnly?: boolean;
}) {
  const toast = useToast();
  const [ae, setAe] = useState<AgentEnrichment | undefined>(initial);
  const [starting, setStarting] = useState(false);
  const [refusal, setRefusal] = useState<string[]>([]);
  const gateClosed = descriptionRobust === false;
  const gateLines = descriptionStale ? [HELD_REASON] : [REASON_COPY.DESCRIPTION_NOT_ROBUST, ...unmetLines(descriptionUnmet)];

  const { pastCeiling, checkingNow, startPolling, stopPolling, checkNow } = useResumablePoll({
    fastIntervalMs: POLL_FAST_INTERVAL_MS,
    fastPhaseMs: POLL_FAST_PHASE_MS,
    slowIntervalMs: POLL_SLOW_INTERVAL_MS,
    ceilingMs: POLL_CEILING_MS,
    checkNow: async () => {
      const refreshed = await getIdea(ideaId);
      const next = refreshed?.agent_enrichment;
      if (next) setAe(next);
      return Boolean(next && next.status !== 'in_progress');
    },
  });

  // Resume polling if we mount mid-flight (from the record's own started_at,
  // so we land in the correct phase); always clean up on unmount.
  useEffect(() => {
    if (initial?.status === 'in_progress' && initial.started_at) startPolling(initial.started_at);
    return stopPolling;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.status, initial?.started_at]);

  async function handleEnrich() {
    setStarting(true);
    setRefusal([]);
    try {
      await startEnrichment(ideaId);
      const startedAt = new Date().toISOString();
      setAe({
        status: 'in_progress',
        started_at: startedAt,
        sub_agents: { photos: 'pending', purchase_links: 'pending', research: 'pending' },
      });
      startPolling(startedAt);
    } catch (err) {
      const robust = err instanceof ApiError ? err.reasons.find((r) => r.code === 'DESCRIPTION_NOT_ROBUST') : undefined;
      if (robust) {
        // Server refusal (shown even if the button was forced): reasons[] / unmet[] via copy.
        const unmet = (robust.unmet as string[] | undefined) ?? (err as ApiError).details?.unmet;
        setRefusal([REASON_COPY.DESCRIPTION_NOT_ROBUST, ...unmetLines(unmet)]);
      } else {
        toast.showError((err as Error).message || 'Igor failed to start');
      }
    } finally {
      setStarting(false);
    }
  }

  const status = ae?.status;

  const header = (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Wand2 size={18} className="text-primary" />
        <h3 className="text-medium font-semibold text-foreground">Ask Igor</h3>
      </div>
      {status === 'in_progress' && (
        <Chip size="sm" variant="flat" color="warning" startContent={<Spinner size="sm" color="warning" />}>
          Igor is researching…
        </Chip>
      )}
      {status === 'complete' && (
        <Chip size="sm" variant="flat" color="success">
          Complete
        </Chip>
      )}
      {status === 'partial' && (
        <Chip size="sm" variant="flat" color="warning">
          Partial
        </Chip>
      )}
      {status === 'failed' && (
        <Chip size="sm" variant="flat" color="danger">
          Failed
        </Chip>
      )}
    </div>
  );

  return (
    <Accordion variant="bordered" defaultExpandedKeys={status ? ['igor'] : []}>
      <AccordionItem key="igor" aria-label="Ask Igor" title={header}>
        <div className="flex flex-col gap-4 pb-2">
          {!status && (
            <>
              <p className="text-small text-default-500">
                Igor researches the web to gather reference photos, purchase links, materials, build
                instructions, and a cost estimate for this idea.
              </p>
              {!readOnly && (
                <Button
                  color="primary"
                  startContent={<Wand2 size={16} />}
                  onPress={handleEnrich}
                  isLoading={starting}
                  isDisabled={gateClosed}
                  className="w-fit"
                >
                  Ask Igor
                </Button>
              )}
              {!readOnly && (gateClosed || refusal.length > 0) && (
                <ul className="list-disc pl-5 text-small text-warning-700 dark:text-warning" data-testid="igor-gate-reason">
                  {(refusal.length > 0 ? refusal : gateLines).map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {status === 'in_progress' && (
            <>
              <SubAgentPanel subAgents={ae?.sub_agents} />
              {pastCeiling && (
                <div className="flex items-center gap-2">
                  <p className="text-small text-default-400">
                    Igor is taking longer than usual — this can happen on a big fan-out.
                  </p>
                  <Button
                    size="sm"
                    variant="light"
                    startContent={<RefreshCw size={14} />}
                    onPress={checkNow}
                    isLoading={checkingNow}
                  >
                    Check now
                  </Button>
                </div>
              )}
            </>
          )}

          {(status === 'complete' || status === 'partial') && ae && (
            <>
              <div className="flex items-center justify-between">
                <SubAgentPanel subAgents={ae.sub_agents} />
                {!readOnly && (
                  <Button
                    size="sm"
                    variant="bordered"
                    startContent={<RefreshCw size={14} />}
                    onPress={handleEnrich}
                    isLoading={starting}
                    isDisabled={gateClosed}
                  >
                    Re-fetch
                  </Button>
                )}
              </div>
              {ae.photos?.length ? <PhotosBlock photos={ae.photos} /> : null}
              {ae.purchase_links?.length ? <LinksBlock links={ae.purchase_links} /> : null}
              {ae.materials?.length ? <MaterialsBlock materials={ae.materials} /> : null}
              {ae.instructions?.length ? <InstructionsBlock steps={ae.instructions} /> : null}
              {ae.estimated_cost ? <CostBlock cost={ae.estimated_cost} /> : null}
              {ae.tags?.length ? <TagsBlock tags={ae.tags} /> : null}
              {!hasAnyResults(ae) && (
                <p className="text-small text-default-400">
                  Igor didn’t turn up anything this time — ask again to retry.
                </p>
              )}
              {status === 'partial' && hasAnyResults(ae) && (
                <p className="text-small text-default-400">
                  Igor came up empty on some sources — ask again to retry.
                </p>
              )}
            </>
          )}

          {status === 'failed' && (
            <>
              <p className="text-small text-danger">
                Igor hit a snag — the response came back malformed. Try asking again.
              </p>
              {!readOnly && (
                <Button
                  color="primary"
                  startContent={<RefreshCw size={16} />}
                  onPress={handleEnrich}
                  isLoading={starting}
                  isDisabled={gateClosed}
                  className="w-fit"
                >
                  Re-fetch
                </Button>
              )}
            </>
          )}
        </div>
      </AccordionItem>
    </Accordion>
  );
}
