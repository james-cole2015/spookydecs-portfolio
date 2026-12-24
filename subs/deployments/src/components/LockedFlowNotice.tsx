import { useNavigate } from 'react-router-dom';
import { Button } from '@heroui/react';
import { EmptyState } from '@spookydecs/ui';
import { lockReason, type LockFlow } from '../lib/deploymentLock';

/**
 * Shown instead of a write flow's page when the deployment's status closes it (#753, A6).
 * A notice rather than a redirect, so the user sees why the page did not open.
 */
export function LockedFlowNotice({
  deploymentId,
  status,
  flow,
}: {
  deploymentId: string;
  status: string;
  flow: LockFlow;
}) {
  const navigate = useNavigate();
  const archived = status === 'archived';
  return (
    <div data-testid="locked-flow-notice">
      <EmptyState
        icon="🔒"
        title={archived ? 'This deployment is archived and read-only' : lockReason(status, flow)}
        message={archived ? 'Its record lives on the Historical page.' : undefined}
      />
      <div className="flex flex-wrap justify-center gap-2">
        {archived && (
          <Button variant="flat" onPress={() => navigate(`/historical/${deploymentId}`)} data-testid="locked-flow-historical">
            View on Historical
          </Button>
        )}
        <Button variant="flat" onPress={() => navigate(`/builder/${deploymentId}/items`)} data-testid="locked-flow-items">
          Items &amp; Photos
        </Button>
      </div>
    </div>
  );
}
