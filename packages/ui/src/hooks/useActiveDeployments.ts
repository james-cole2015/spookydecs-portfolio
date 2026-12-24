/**
 * useActiveDeployments — C4 lookup for the deployment intake prompt (#694): fetches
 * `GET /deployments` once and applies the client-side active-status + season filter.
 */
import { useEffect, useState } from 'react';
import { useConfig } from '../providers/ConfigProvider';
import { useAuth } from './useAuth';
import { filterActiveDeployments, type IntakeDeployment } from '../lib/deploymentIntake';

export { ACTIVE_DEPLOYMENT_STATUSES } from '../lib/deploymentIntake';

export interface UseActiveDeployments {
  loading: boolean;
  deployments: IntakeDeployment[];
  error: string | null;
}

export function useActiveDeployments(season: string | undefined, enabled = true): UseActiveDeployments {
  const config = useConfig();
  const auth = useAuth();
  const [state, setState] = useState<UseActiveDeployments>({ loading: enabled, deployments: [], error: null });
  const apiEndpoint = config.API_ENDPOINT;

  useEffect(() => {
    if (!enabled) {
      setState({ loading: false, deployments: [], error: null });
      return;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    (async () => {
      try {
        const res = await fetch(`${apiEndpoint}/deployments`, { headers: auth.buildHeaders() });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.json();
        const all: IntakeDeployment[] = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
        if (!cancelled) setState({ loading: false, deployments: filterActiveDeployments(all, season), error: null });
      } catch (e) {
        if (!cancelled) setState({ loading: false, deployments: [], error: (e as Error).message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiEndpoint, season, enabled, auth]);

  return state;
}
