import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Card, CardBody, Chip } from '@heroui/react';
import {
  Breadcrumbs,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  PageHeader,
  useToast,
  type Filters,
} from '@spookydecs/ui';
import { getDeployment, getStagingTotes, stageItems, stageTote } from '../api/deploymentsApi';
import { LockedFlowNotice } from '../components/LockedFlowNotice';
import { isFlowOpen, lockReason } from '../lib/deploymentLock';
import { getStageFailureMessage, type Deployment } from '../config/deploymentsConfig';

interface Tote {
  id: string;
  /** Storage record display name (API field is `name`, e.g. "Fiery Reaper (Original Box)"). */
  name?: string;
  season?: string;
  location?: string;
  size?: string;
  contents_count?: number;
  contents?: string[];
  contents_details?: { id: string; short_name: string; class_type?: string; status?: string }[];
}

/** Large & Oversized (non-packable) item — lives in no storage unit, staged directly. */
interface NonPackableItem {
  id: string;
  short_name?: string;
  season?: string;
  location?: string;
  class_type?: string;
  status?: string;
}

function PropCard({
  item,
  isStaged,
  onStage,
  stageDisabled,
}: {
  item: NonPackableItem;
  isStaged: boolean;
  onStage?: () => void;
  stageDisabled?: boolean;
}) {
  return (
    <Card className={isStaged ? 'opacity-90' : ''} data-testid={`item-card-${item.id}`}>
      <CardBody className="gap-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-foreground">{item.short_name || item.id}</h3>
            <div className="mt-1 flex flex-wrap gap-1">
              {item.season && (
                <Chip size="sm" variant="flat">
                  {item.season}
                </Chip>
              )}
              {item.class_type && (
                <Chip size="sm" variant="flat">
                  {item.class_type}
                </Chip>
              )}
              {item.location && (
                <Chip size="sm" variant="flat">
                  {item.location}
                </Chip>
              )}
            </div>
          </div>
          {isStaged ? (
            <Chip color="success" variant="flat">
              ✓ Staged
            </Chip>
          ) : (
            <Button size="sm" color="primary" onPress={onStage} isDisabled={stageDisabled}>
              Stage Item
            </Button>
          )}
        </div>
        <span className="text-sm text-default-500">{item.id}</span>
      </CardBody>
    </Card>
  );
}

function ToteCard({
  tote,
  isStaged,
  onStage,
  stageDisabled,
}: {
  tote: Tote;
  isStaged: boolean;
  onStage?: () => void;
  stageDisabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const itemCount = tote.contents_count || 0;
  return (
    <Card className={isStaged ? 'opacity-90' : ''} data-testid={`tote-card-${tote.id}`}>
      <CardBody className="gap-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-foreground">{tote.name || tote.id}</h3>
            <div className="mt-1 flex flex-wrap gap-1">
              {tote.season && (
                <Chip size="sm" variant="flat">
                  {tote.season}
                </Chip>
              )}
              {tote.location && (
                <Chip size="sm" variant="flat">
                  {tote.location}
                </Chip>
              )}
              {tote.size && (
                <Chip size="sm" variant="flat">
                  {tote.size}
                </Chip>
              )}
            </div>
          </div>
          {isStaged ? (
            <Chip color="success" variant="flat">
              ✓ Staged
            </Chip>
          ) : (
            <Button size="sm" color="primary" onPress={onStage} isDisabled={stageDisabled}>
              Stage Tote
            </Button>
          )}
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-default-500">
            {itemCount} item{itemCount !== 1 ? 's' : ''}
          </span>
          {itemCount > 0 && (
            <Button size="sm" variant="light" onPress={() => setExpanded((v) => !v)}>
              {expanded ? 'Hide Items' : 'See Items'}
            </Button>
          )}
        </div>
        {expanded && (
          <ul className="flex flex-col gap-1 border-t border-default-200 pt-2 text-sm">
            {(tote.contents_details || []).length === 0 ? (
              <li className="text-default-500">No item details available.</li>
            ) : (
              (tote.contents_details || []).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2">
                  <span className="text-foreground">
                    {item.id}: {item.short_name}
                  </span>
                  <span className="text-xs text-default-400">{item.class_type || ''}</span>
                </li>
              ))
            )}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export default function StagingPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const deploymentId = id!;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [totes, setTotes] = useState<Tote[]>([]);
  const [stagedTotes, setStagedTotes] = useState<Tote[]>([]);
  const [nonPackable, setNonPackable] = useState<NonPackableItem[]>([]);
  const [stagedNonPackable, setStagedNonPackable] = useState<NonPackableItem[]>([]);
  const [looseReady, setLooseReady] = useState<NonPackableItem[]>([]);
  const [stagedLooseReady, setStagedLooseReady] = useState<NonPackableItem[]>([]);
  const [readyFilters, setReadyFilters] = useState<Filters>({ search: '', season: 'All' });
  const [confirmTote, setConfirmTote] = useState<Tote | null>(null);
  const [confirmItem, setConfirmItem] = useState<NonPackableItem | null>(null);
  const [staging, setStaging] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [deploymentRes, totesRes] = await Promise.all([
          getDeployment(deploymentId),
          getStagingTotes(deploymentId),
        ]);
        if (cancelled) return;
        setDeployment(deploymentRes.data?.metadata || deploymentRes.data);
        setTotes(totesRes.data.totes || []);
        setStagedTotes(totesRes.data.staged_totes || []);
        setNonPackable(totesRes.data.non_packable_items || []);
        setStagedNonPackable(totesRes.data.staged_non_packable || []);
        setLooseReady(totesRes.data.loose_ready_items || []);
        setStagedLooseReady(totesRes.data.staged_loose_ready || []);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to load staging area');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deploymentId]);

  async function handleStage() {
    if (!confirmTote) return;
    const tote = confirmTote;
    setStaging(true);
    try {
      await stageTote(deploymentId, { tote_id: tote.id, item_ids: tote.contents || [] });
      // Move the tote from available → staged. Items stay Packed (#470) — the tote's own
      // staged-ness (array membership here) is what "staged" means for its contents.
      setTotes((prev) => prev.filter((t) => t.id !== tote.id));
      setStagedTotes((prev) => [...prev, tote]);
      setConfirmTote(null);
    } catch (e: any) {
      console.error('[Staging] Stage failed:', e);
      toast.showError(e?.message || 'Failed to stage tote. Please try again.');
    } finally {
      setStaging(false);
    }
  }

  async function handleStageItem() {
    if (!confirmItem) return;
    const item = confirmItem;
    setStaging(true);
    try {
      const res = await stageItems(deploymentId, [item.id]);
      // POST /stage returns 200 even when the item failed (#776) — branch on the counts.
      const failure = getStageFailureMessage(res);
      if (failure) throw new Error(failure);
      // Move the item from available → staged. No status stamp (#470) — staged-ness for
      // loose items (L&O and Ready, #776) is the STAGING record's existence, not item.status;
      // array membership here already reflects that.
      if (looseReady.some((i) => i.id === item.id)) {
        setLooseReady((prev) => prev.filter((i) => i.id !== item.id));
        setStagedLooseReady((prev) => [...prev, item]);
      } else {
        setNonPackable((prev) => prev.filter((i) => i.id !== item.id));
        setStagedNonPackable((prev) => [...prev, item]);
      }
      setConfirmItem(null);
    } catch (e: any) {
      console.error('[Staging] Stage item failed:', e);
      toast.showError(e?.message || 'Failed to stage item. Please try again.');
    } finally {
      setStaging(false);
    }
  }

  if (loading) return <LoadingState label="Loading staging area…" />;
  if (error) return <ErrorState message={error} onRetry={() => navigate(`/builder/${deploymentId}`)} />;

  if (deployment?.status === 'archived') {
    return <LockedFlowNotice deploymentId={deploymentId} status="archived" flow="staging" />;
  }
  // Staging is open only in SETUP (server A1 `stage`); outside it the stage buttons are disabled.
  const stageClosed = !isFlowOpen(deployment?.status, 'staging');

  const readySeasons = ['All', ...Array.from(new Set(looseReady.map((i) => i.season).filter(Boolean) as string[])).sort()];
  const readyQuery = (readyFilters.search || '').trim().toLowerCase();
  const filteredReady = looseReady.filter((i) => {
    if (readyFilters.season && readyFilters.season !== 'All' && i.season !== readyFilters.season) return false;
    if (!readyQuery) return true;
    return [i.id, i.short_name, i.location, i.class_type].some((v) => (v || '').toLowerCase().includes(readyQuery));
  });
  const stagedCount = stagedTotes.length + stagedNonPackable.length + stagedLooseReady.length;
  const seasonLabel = `${deployment?.season || ''} ${deployment?.year || ''}`.trim();

  return (
    <>
      <Breadcrumbs
        crumbs={[
          { label: 'Deployments', to: '/' },
          { label: seasonLabel || deploymentId, to: `/builder/${deploymentId}` },
          { label: 'Staging' },
        ]}
      />
      <PageHeader
        title="Staging Area"
        subtitle="Stage totes for deployment, or review what's already been staged."
      />
      {stageClosed && (
        <Chip color="warning" variant="flat" className="mb-4" data-testid="staging-closed-notice">
          {lockReason(deployment?.status, 'staging')}
        </Chip>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Available to Stage</h2>
              <span className="text-sm text-default-500">
                {totes.length} tote{totes.length !== 1 ? 's' : ''}
              </span>
            </div>
            {totes.length === 0 ? (
              <EmptyState icon="📦" title="No totes available to stage." />
            ) : (
              <div className="flex flex-col gap-3">
                {totes.map((tote) => (
                  <ToteCard key={tote.id} tote={tote} isStaged={false} onStage={() => setConfirmTote(tote)} stageDisabled={stageClosed} />
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Large &amp; Oversized</h2>
              <span className="text-sm text-default-500">
                {nonPackable.length} item{nonPackable.length !== 1 ? 's' : ''}
              </span>
            </div>
            {nonPackable.length === 0 ? (
              <EmptyState icon="🎃" title="No oversized items available to stage." />
            ) : (
              <div className="flex flex-col gap-3">
                {nonPackable.map((item) => (
                  <PropCard key={item.id} item={item} isStaged={false} onStage={() => setConfirmItem(item)} stageDisabled={stageClosed} />
                ))}
              </div>
            )}
          </div>

          <div data-testid="ready-items-section">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Ready items (not packed)</h2>
              <span className="text-sm text-default-500">
                {looseReady.length} item{looseReady.length !== 1 ? 's' : ''}
              </span>
            </div>
            {looseReady.length > 0 && (
              <FilterBar
                filters={readyFilters}
                show={['season']}
                options={{ season: readySeasons }}
                onChange={setReadyFilters}
                searchPlaceholder="Search by name, ID, location…"
                resultCount={filteredReady.length}
                resultNoun="item"
              />
            )}
            {looseReady.length === 0 ? (
              <EmptyState icon="📋" title="No loose Ready items available to stage." />
            ) : filteredReady.length === 0 ? (
              <EmptyState icon="🔍" title="No Ready items match your filters." />
            ) : (
              <div className="flex flex-col gap-3">
                {filteredReady.map((item) => (
                  <PropCard key={item.id} item={item} isStaged={false} onStage={() => setConfirmItem(item)} stageDisabled={stageClosed} />
                ))}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-foreground">Already Staged</h2>
            <span className="text-sm text-default-500">
              {stagedCount} item{stagedCount !== 1 ? 's' : ''}
            </span>
          </div>
          {stagedCount === 0 ? (
            <EmptyState icon="✅" title="Nothing has been staged yet." />
          ) : (
            <div className="flex flex-col gap-3">
              {stagedTotes.map((tote) => (
                <ToteCard key={tote.id} tote={tote} isStaged />
              ))}
              {stagedNonPackable.map((item) => (
                <PropCard key={item.id} item={item} isStaged />
              ))}
              {stagedLooseReady.map((item) => (
                <PropCard key={item.id} item={item} isStaged />
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={!!confirmTote}
        title={`Stage "${confirmTote?.name || confirmTote?.id || ''}"?`}
        body={`This will mark ${confirmTote?.contents?.length || 0} item${
          (confirmTote?.contents?.length || 0) !== 1 ? 's' : ''
        } as Staged and open the tote.`}
        confirmLabel="Stage Tote"
        confirmTestId="staging-confirm-tote"
        isLoading={staging}
        onConfirm={handleStage}
        onClose={() => setConfirmTote(null)}
      />

      <ConfirmDialog
        isOpen={!!confirmItem}
        title={`Stage "${confirmItem?.short_name || confirmItem?.id || ''}"?`}
        body="This will stage this item, making it available to place or connect in the deployment. Its status changes when you declare it."
        confirmLabel="Stage Item"
        confirmTestId="staging-confirm-item"
        isLoading={staging}
        onConfirm={handleStageItem}
        onClose={() => setConfirmItem(null)}
      />
    </>
  );
}
