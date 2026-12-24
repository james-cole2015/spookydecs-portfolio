/**
 * DeploymentIntakePrompt — post-create "is this for a current deployment?" step (#694,
 * feature deploy-operating-model C4/C5). Shared by the items CreatePage (modal) and the two
 * ideas wizards (inline, as a sub-state of the success step).
 *
 * It only ever stages through `POST /deployments/{id}/stage {item_ids}` and never writes
 * `item.status` (staging records a loose STAGING row; the item advances at declaration).
 * The route returns HTTP 200 even when items fail, so the outcome is read from
 * `items_staged` / `items_failed` (see `interpretStageResponse`), never the status code.
 *
 * States: nothing to offer (no builder role / no active deployment / lookup error) renders
 * nothing and reports `onDone({status:'none'})`; confirm (1 match) or picker (2+); staging;
 * partial failure (stays open, per-item errors, "Retry failed"); all failed; success;
 * and a packed-item link-out (no stage call) for items that end up in a storage unit.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Select,
  SelectItem,
  Spinner,
} from '@heroui/react';
import { AlertTriangle, CheckCircle2, ExternalLink, Package } from 'lucide-react';
import { useConfig } from '../providers/ConfigProvider';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { useActiveDeployments } from '../hooks/useActiveDeployments';
import { SeasonChip, StatusChip } from './chips';
import {
  deploymentsStagingUrl,
  interpretStageResponse,
  resolveDeploymentsOrigin,
  type IntakeDeployment,
  type StageFailure,
} from '../lib/deploymentIntake';

export interface DeploymentIntakeItem {
  id: string;
  name: string;
  /** Canonical casing: Halloween | Christmas | Shared. */
  season: string;
  /** Truthy when the item ends creation inside a storage unit (tote/single-packed): link-out only. */
  packed?: boolean | { unit_id?: string };
}

export type DeploymentIntakeStatus = 'none' | 'skipped' | 'staged' | 'partial' | 'failed' | 'link-out';

export interface DeploymentIntakeResult {
  status: DeploymentIntakeStatus;
  deploymentId?: string;
  staged: string[];
  failed: StageFailure[];
}

export interface DeploymentIntakePromptProps {
  items: DeploymentIntakeItem[];
  /** `modal` (default) opens a HeroUI Modal; `inline` renders a section inside a wizard step. */
  variant?: 'modal' | 'inline';
  /** Modal only: controls visibility (default true). */
  isOpen?: boolean;
  /** Fired once when the prompt is finished (skip, done, close) or immediately with `none`. */
  onDone: (result: DeploymentIntakeResult) => void;
}

type Phase = 'confirm' | 'staging' | 'result';

const ITEM_CAP = 3;
const READY_COLORS = { Ready: 'success' as const };

function depLabel(d: IntakeDeployment): string {
  return d.year ? `${d.season} ${d.year}` : d.season;
}

export function DeploymentIntakePrompt({ items, variant = 'modal', isOpen = true, onDone }: DeploymentIntakePromptProps) {
  const config = useConfig();
  const auth = useAuth();
  const toast = useToast();
  const isBuilder = auth.hasMinRole('builder');
  const season = items[0]?.season;
  const { loading, deployments, error } = useActiveDeployments(season, isBuilder && items.length > 0);

  const stageable = useMemo(() => items.filter((i) => !i.packed), [items]);
  const packedMode = stageable.length === 0 && items.length > 0;

  const [phase, setPhase] = useState<Phase>('confirm');
  const [pickedId, setPickedId] = useState<string>('');
  const [staged, setStaged] = useState<string[]>([]);
  const [failed, setFailed] = useState<StageFailure[]>([]);
  const [requestError, setRequestError] = useState<string>('');
  const doneRef = useRef(false);

  const nothingToOffer = !isBuilder || items.length === 0 || (!loading && (!!error || deployments.length === 0));

  const finish = (result: DeploymentIntakeResult) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(result);
  };

  useEffect(() => {
    if (nothingToOffer) {
      if (error) console.warn('[694] active deployment lookup failed:', error);
      finish({ status: 'none', staged: [], failed: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nothingToOffer]);

  const origin = resolveDeploymentsOrigin(config);
  const deployment =
    deployments.length === 1 ? deployments[0] : deployments.find((d) => d.deployment_id === pickedId);
  const needPick = deployments.length > 1;
  const nameById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  async function stage(ids: string[]) {
    if (!deployment) return;
    setPhase('staging');
    setRequestError('');
    try {
      const res = await fetch(`${config.API_ENDPOINT}/deployments/${encodeURIComponent(deployment.deployment_id)}/stage`, {
        method: 'POST',
        headers: auth.buildHeaders(),
        body: JSON.stringify({ item_ids: ids }),
      });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        throw new Error(b?.error || b?.message || `HTTP ${res.status}`);
      }
      const body = await res.json();
      const outcome = interpretStageResponse(ids, body?.data ?? body);
      setStaged((prev) => Array.from(new Set([...prev, ...outcome.staged])));
      setFailed(outcome.failed);
      if (outcome.failed.length > 0) {
        toast.showError(`${outcome.failed.length} item${outcome.failed.length === 1 ? '' : 's'} could not be staged`);
      }
    } catch (e) {
      const msg = (e as Error).message;
      setRequestError(msg);
      setFailed(ids.map((id) => ({ item_id: id, error: msg })));
      toast.showError(`Staging failed: ${msg}`);
    }
    setPhase('result');
  }

  function close() {
    const status: DeploymentIntakeStatus = packedMode
      ? 'link-out'
      : phase !== 'result'
        ? 'skipped'
        : failed.length === 0
          ? 'staged'
          : staged.length > 0
            ? 'partial'
            : 'failed';
    finish({ status, deploymentId: deployment?.deployment_id, staged, failed });
  }

  if (nothingToOffer || loading || doneRef.current) {
    if (loading && !nothingToOffer && variant === 'inline') {
      return (
        <div className="flex items-center gap-2 py-2 text-small text-default-500">
          <Spinner size="sm" /> Checking for active deployments...
        </div>
      );
    }
    return null;
  }

  // ---- content pieces ----
  const failedById = new Map(failed.map((f) => [f.item_id, f.error]));
  const shown = items.slice(0, ITEM_CAP);
  const itemList = (
    <div className="flex flex-col gap-2">
      {shown.map((it) => {
        const err = phase === 'result' ? failedById.get(it.id) : undefined;
        const isStaged = phase === 'result' && staged.includes(it.id);
        return (
          <div
            key={it.id}
            className={`rounded-medium border p-2 ${err ? 'border-danger' : 'border-default-200'}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-small font-medium text-foreground">{it.name}</span>
              <span className="text-tiny text-default-400">{it.id}</span>
              <SeasonChip value={it.season} />
              {it.packed ? (
                <StatusChip value="Packed" colorMap={{}} />
              ) : (
                <>
                  <StatusChip value="Ready" colorMap={READY_COLORS} />
                  <span className="text-tiny text-default-400">No storage unit</span>
                </>
              )}
              {isStaged && <StatusChip value="Staged" colorMap={READY_COLORS} />}
            </div>
            {err && (
              <p className="mt-1 flex items-start gap-1 text-tiny text-danger">
                <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                <span>{err}</span>
              </p>
            )}
          </div>
        );
      })}
      {items.length > ITEM_CAP && (
        <p className="text-tiny text-default-400">
          and {items.length - ITEM_CAP} more, staged in the same request
        </p>
      )}
    </div>
  );

  const noun = stageable.length === 1 ? 'this item' : `these ${stageable.length} items`;
  const stagingLink = (d?: IntakeDeployment) =>
    origin ? deploymentsStagingUrl(origin, d?.deployment_id) : '';
  const openStaging = (d: IntakeDeployment | undefined, label: string) =>
    stagingLink(d) ? (
      <Button
        as="a"
        href={stagingLink(d)}
        target="_blank"
        rel="noopener noreferrer"
        variant="bordered"
        endContent={<ExternalLink size={16} aria-hidden="true" />}
      >
        {label}
      </Button>
    ) : null;

  let title: string;
  let subtitle: string;
  let body: ReactNode;
  let actions: ReactNode;

  if (packedMode) {
    const link = deployments.length === 1 ? deployments[0] : undefined;
    title = 'Packed in a tote';
    subtitle = 'This item is in a storage unit, so it is staged with its tote.';
    body = (
      <>
        {itemList}
        <div className="flex items-start gap-2 rounded-medium bg-default-100 p-3 text-small">
          <Package size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-default-500" />
          <span>
            <b>Stage the tote, not the item.</b>{' '}
            {link
              ? `Open the Staging page for ${depLabel(link)} and stage its tote.`
              : 'More than one deployment is active. Open the deployments list, choose one, and stage its tote on the Staging page.'}{' '}
            A loose record on a packed item would give it two stagers.
          </span>
        </div>
      </>
    );
    actions = (
      <>
        <Button variant="light" onPress={close}>
          Done
        </Button>
        {openStaging(link, link ? 'Open Staging page' : 'Open Deployments')}
      </>
    );
  } else if (phase === 'staging') {
    title = `Staging ${stageable.length} item${stageable.length === 1 ? '' : 's'}...`;
    subtitle = deployment ? `Adding to ${depLabel(deployment)}.` : '';
    body = (
      <>
        {itemList}
        <div className="flex items-center gap-2 rounded-medium bg-default-100 p-3 text-small">
          <Spinner size="sm" /> Writing staging records. This takes a moment.
        </div>
      </>
    );
    actions = (
      <>
        <Button variant="light" isDisabled>
          Skip
        </Button>
        <Button color="primary" isLoading>
          Staging
        </Button>
      </>
    );
  } else if (phase === 'result') {
    const label = deployment ? depLabel(deployment) : 'the deployment';
    if (failed.length === 0) {
      title = `${staged.length} item${staged.length === 1 ? '' : 's'} staged`;
      subtitle = `Added to ${label}.`;
      body = (
        <>
          {itemList}
          <div className="flex items-start gap-2 rounded-medium bg-success-50 p-3 text-small">
            <CheckCircle2 size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-success" />
            <span>
              <b>Ready to place.</b> Declare {staged.length === 1 ? 'it' : 'them'} on the schematic; its status moves to
              PreDeployment then.
            </span>
          </div>
        </>
      );
      actions = (
        <>
          {openStaging(deployment, 'Open Staging page')}
          <Button color="primary" onPress={close}>
            Done
          </Button>
        </>
      );
    } else {
      const none = staged.length === 0;
      title = none ? 'Nothing was staged' : `${staged.length} of ${stageable.length} items staged`;
      subtitle = none
        ? `None of ${stageable.length === 1 ? 'the item' : `the ${stageable.length} items`} could be added to ${label}.`
        : `${label} now has ${staged.length === 1 ? 'one' : staged.length} of these items. The rest could not be staged.`;
      body = (
        <>
          {itemList}
          {failed.some((f) => !nameById.has(f.item_id)) || failed.length > ITEM_CAP ? (
            <ul className="list-disc pl-5 text-tiny text-danger">
              {failed.map((f) => (
                <li key={f.item_id}>
                  {f.item_id}: {f.error}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex items-start gap-2 rounded-medium bg-warning-50 p-3 text-small">
            <AlertTriangle size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
            <span>
              {requestError
                ? `The request failed (${requestError}). Try again, or stage from the Staging page.`
                : 'Retry only re-sends the failed items. Items already staged are not touched.'}
            </span>
          </div>
        </>
      );
      actions = (
        <>
          <Button variant="light" onPress={close}>
            Close
          </Button>
          <Button variant="flat" color="primary" onPress={() => stage(failed.map((f) => f.item_id))}>
            {none ? 'Try again' : 'Retry failed'}
          </Button>
        </>
      );
    }
  } else {
    const canStage = !needPick || !!deployment;
    title = needPick ? 'Add to a deployment?' : `Add to ${deployment ? depLabel(deployment) : 'deployment'}?`;
    subtitle = needPick
      ? `More than one deployment is active. Choose where ${noun} ${stageable.length === 1 ? 'belongs' : 'belong'}.`
      : `${stageable.length === 1 ? 'It' : 'They'} can be staged on its own because ${stageable.length === 1 ? 'it is' : 'they are'} not in a storage unit.`;
    body = (
      <>
        {itemList}
        {needPick && (
          <Select
            label="Deployment"
            variant="bordered"
            placeholder="Choose a deployment"
            selectedKeys={pickedId ? [pickedId] : []}
            onSelectionChange={(keys) => setPickedId(String(Array.from(keys)[0] ?? ''))}
          >
            {deployments.map((d) => (
              <SelectItem key={d.deployment_id}>{`${depLabel(d)} (${d.status})`}</SelectItem>
            ))}
          </Select>
        )}
        <p className="text-tiny text-default-500">
          Staging records {noun} for the deployment. Status stays Ready until you declare{' '}
          {stageable.length === 1 ? 'it' : 'them'} on the schematic.
        </p>
      </>
    );
    actions = (
      <>
        <Button variant="light" onPress={close}>
          Skip
        </Button>
        <Button color="primary" isDisabled={!canStage} onPress={() => stage(stageable.map((i) => i.id))}>
          {deployment ? `Stage in ${depLabel(deployment)}` : `Stage ${stageable.length === 1 ? 'item' : `${stageable.length} items`}`}
        </Button>
      </>
    );
  }

  if (variant === 'inline') {
    return (
      <section className="flex w-full flex-col gap-3 rounded-medium border border-default-200 p-3 text-left" aria-label={title}>
        <div>
          <h3 className="text-medium font-semibold text-foreground">{title}</h3>
          {subtitle && <p className="text-small text-default-500">{subtitle}</p>}
        </div>
        {body}
        <div className="flex flex-wrap justify-end gap-2">{actions}</div>
      </section>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      placement="auto"
      size="lg"
      scrollBehavior="inside"
      isDismissable={phase !== 'staging'}
      hideCloseButton={phase === 'staging'}
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          {title}
          {subtitle && <span className="text-small font-normal text-default-500">{subtitle}</span>}
        </ModalHeader>
        <ModalBody className="gap-3">{body}</ModalBody>
        <ModalFooter>{actions}</ModalFooter>
      </ModalContent>
    </Modal>
  );
}
