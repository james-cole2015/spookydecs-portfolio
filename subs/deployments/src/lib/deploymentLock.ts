import { EDITABLE_STATUSES } from './loadGraph';

/**
 * Frontend mirror of the server lifecycle write policy (#753, contract A1/A6;
 * lambdas handlers/deployments/deployment_lock.py). A flow is "open" when its write actions
 * are allowed for the deployment's status. The server is the authority; this only decides
 * which controls to disable and which pages show the locked notice.
 */
export type LockFlow = 'staging' | 'complete' | 'teardown';

export const FLOW_OPEN: Record<LockFlow, readonly string[]> = {
  staging: EDITABLE_STATUSES,
  complete: EDITABLE_STATUSES,
  teardown: ['completed', 'active_teardown'],
};

export function isFlowOpen(status: string | null | undefined, flow: LockFlow): boolean {
  return !!status && FLOW_OPEN[flow].includes(status);
}

const FLOW_LABEL: Record<LockFlow, string> = {
  staging: 'Staging',
  complete: 'Review & Complete',
  teardown: 'Teardown',
};

/** Reason shown (tooltip / inline) when a flow's actions are closed for `status`. */
export function lockReason(status: string | null | undefined, flow: LockFlow): string {
  if (status === 'archived') return 'This deployment is archived and read-only.';
  if (flow === 'teardown') return 'Teardown opens once the deployment is completed.';
  return `${FLOW_LABEL[flow]} is closed once setup is complete.`;
}
