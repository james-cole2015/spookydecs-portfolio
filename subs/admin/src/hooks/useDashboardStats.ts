/**
 * useDashboardStats (#731) — runs the three dashboard stat fetchers exactly once and
 * shares the result between the Action Center panels and the System Map status slots,
 * so nothing double-fires and both surfaces show the same numbers (notably the
 * maintenance overdue count, one definition per #873). Each fetch is isolated: a
 * failure becomes `{ state: 'error' }` for that key only.
 */
import { useCallback, useEffect, useState } from 'react';
import { fetchInspectorStats, fetchMaintenanceOverdueSummary, fetchWorkbenchStats } from '../api/adminApi';
import type { InspectorStats, MaintenanceOverdueSummary, WorkbenchStats } from '../config/adminConfig';

export type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: T };

const loading = { state: 'loading' } as const;

function settle<T>(p: Promise<T | null | undefined>): Promise<Load<T>> {
  return p.then(
    (data): Load<T> => (data ? { state: 'ok', data } : { state: 'error' }),
    (): Load<T> => ({ state: 'error' }),
  );
}

export interface DashboardStats {
  inspector: Load<InspectorStats>;
  workbench: Load<WorkbenchStats>;
  maintenance: Load<MaintenanceOverdueSummary>;
  /** Re-run only the maintenance overdue summary (the Action Center Retry). */
  retryMaintenance: () => Promise<void>;
  retrying: boolean;
}

export function useDashboardStats(): DashboardStats {
  const [inspector, setInspector] = useState<Load<InspectorStats>>(loading);
  const [workbench, setWorkbench] = useState<Load<WorkbenchStats>>(loading);
  const [maintenance, setMaintenance] = useState<Load<MaintenanceOverdueSummary>>(loading);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void settle(fetchInspectorStats()).then((r) => !cancelled && setInspector(r));
    void settle(fetchWorkbenchStats()).then((r) => !cancelled && setWorkbench(r));
    void settle(fetchMaintenanceOverdueSummary()).then((r) => !cancelled && setMaintenance(r));
    return () => {
      cancelled = true;
    };
  }, []);

  const retryMaintenance = useCallback(async () => {
    setRetrying(true);
    setMaintenance(await settle(fetchMaintenanceOverdueSummary()));
    setRetrying(false);
  }, []);

  return { inspector, workbench, maintenance, retryMaintenance, retrying };
}
