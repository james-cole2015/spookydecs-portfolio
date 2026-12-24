import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Tooltip } from '@heroui/react';
import { Breadcrumbs, ErrorState, LoadingState, PageHeader } from '@spookydecs/ui';
import { getDeployment } from '../api/deploymentsApi';
import { DeploymentDates } from '../components/DeploymentDates';
import { StatusChip } from '../components/StatusChip';
import { isFlowOpen, lockReason, type LockFlow } from '../lib/deploymentLock';
import DeploymentSchematic from './DeploymentSchematic';

/**
 * /builder/:id — the live deployment workspace (#638). One graph per zone: items are added to
 * a zone from the picker (which declares them), wired by dragging, and managed from the side
 * panel. Staging, Complete and Teardown stay their own pages.
 */
export default function DeploymentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const deploymentId = id!;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const res = await getDeployment(deploymentId, ['zones']);
      if (!res?.success) throw new Error('Failed to load deployment');
      setMeta(res.data.metadata || res.data);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load deployment');
    } finally {
      setLoading(false);
    }
  }, [deploymentId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading deployment…" />;
  if (error || !meta) return <ErrorState message={error || 'Deployment not found'} onRetry={() => navigate('/')} />;

  const status = meta.status || 'unknown';

  // Staging / Complete / Teardown are write flows: closed (disabled + reason tooltip) outside their phase (#753).
  // Review & Complete stays enabled on `completed` so it can be reviewed; archived closes it too.
  const flowButton = (flow: LockFlow, label: string, path: string, testId: string, open: boolean) => {
    const button = (
      <Button variant="flat" isDisabled={!open} onPress={() => navigate(`/builder/${deploymentId}/${path}`)} data-testid={testId}>
        {label}
      </Button>
    );
    if (open) return button;
    return (
      <Tooltip content={lockReason(status, flow)}>
        <span className="inline-flex" tabIndex={0}>{button}</span>
      </Tooltip>
    );
  };
  const stagingOpen = isFlowOpen(status, 'staging');
  const completeOpen = status !== 'archived';

  return (
    <>
      <Breadcrumbs crumbs={[{ label: 'Deployments', to: '/' }, { label: meta.deployment_id || deploymentId }]} />
      <PageHeader
        title={meta.deployment_id || deploymentId}
        subtitle={`${meta.season || 'Unknown'} · ${meta.year ?? 'N/A'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={status} size="md" />
            <Button variant="flat" onPress={() => navigate(`/builder/${deploymentId}/items`)} data-testid="admin-card-items">
              Items &amp; Photos
            </Button>
            {flowButton('staging', 'Staging', 'staging', 'admin-card-staging', stagingOpen)}
            {flowButton('complete', 'Review & Complete', 'complete', 'admin-card-complete', completeOpen)}
            {flowButton('teardown', 'Teardown', 'teardown', 'admin-card-teardown', isFlowOpen(status, 'teardown'))}
          </div>
        }
      />
      <DeploymentDates
        deploymentId={deploymentId}
        startDate={meta.start_date}
        setupCompletedAt={meta.setup_completed_at}
        readOnly={status === 'archived'}
        onSaved={load}
      />
      <DeploymentSchematic embedded />
    </>
  );
}
