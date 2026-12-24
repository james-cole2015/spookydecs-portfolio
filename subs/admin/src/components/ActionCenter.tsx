/**
 * Action Center — two bordered stat panels side by side (#730, "Neutral + refined"
 * mockup): Inspector (data quality) and Workbench (per-season project stats with an
 * in-panel season toggle). Each panel isolates its own fetch: a failed source shows
 * '–' rather than blanking the panel. Metrics with no data source today also show '–'.
 */
import { useEffect, useState } from 'react';
import { Button, Card, CardBody, CardFooter, CardHeader, Tab, Tabs } from '@heroui/react';
import {
  fetchInspectorStats,
  fetchMaintenanceOverdueSummary,
  fetchWorkbenchStats,
  getSubdomainUrls,
} from '../api/adminApi';
import type {
  InspectorStats,
  MaintenanceOverdueSummary,
  SubdomainUrls,
  WorkbenchStats,
} from '../config/adminConfig';
import { KpiRow, type Kpi } from './KpiRow';

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: T };

const loading = { state: 'loading' } as const;

function settle<T>(p: Promise<T | null | undefined>): Promise<Load<T>> {
  return p.then(
    (data): Load<T> => (data ? { state: 'ok', data } : { state: 'error' }),
    (): Load<T> => ({ state: 'error' }),
  );
}

type SeasonTab = 'off_season' | 'halloween' | 'christmas';

const SEASON_TABS: { key: SeasonTab; label: string }[] = [
  { key: 'off_season', label: 'Off-season' },
  { key: 'halloween', label: 'Halloween' },
  { key: 'christmas', label: 'Christmas' },
];

export function ActionCenter() {
  const [inspector, setInspector] = useState<Load<InspectorStats>>(loading);
  const [workbench, setWorkbench] = useState<Load<WorkbenchStats>>(loading);
  const [summary, setSummary] = useState<Load<MaintenanceOverdueSummary>>(loading);
  const [urls, setUrls] = useState<SubdomainUrls | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void settle(fetchInspectorStats()).then((r) => !cancelled && setInspector(r));
    void settle(fetchWorkbenchStats()).then((r) => !cancelled && setWorkbench(r));
    void settle(fetchMaintenanceOverdueSummary()).then((r) => !cancelled && setSummary(r));
    getSubdomainUrls().then(
      (u) => !cancelled && setUrls(u),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const retrySummary = async () => {
    setRetrying(true);
    setSummary(await settle(fetchMaintenanceOverdueSummary()));
    setRetrying(false);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <InspectorPanel load={inspector} url={urls?.inspector || '#'} />
      <WorkbenchPanel
        load={workbench}
        summary={summary}
        url={urls?.workbench || '#'}
        onRetry={retrySummary}
        retrying={retrying}
      />
    </div>
  );
}

function PanelHeader({ name, subtitle, children }: { name: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <CardHeader className="min-h-[56px] flex-wrap items-center justify-between gap-2 px-4 pb-0 pt-4">
      <div className="flex flex-col">
        <h2 className="text-small font-semibold text-foreground">{name}</h2>
        <span className="text-tiny text-default-500">{subtitle}</span>
      </div>
      {children}
    </CardHeader>
  );
}

function PanelFooter({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <CardFooter className="border-t border-divider px-4 py-2.5">
      <a href={url} className="text-small font-medium text-primary hover:underline">
        {children}
      </a>
    </CardFooter>
  );
}

const PANEL = 'border border-divider bg-content1';

function InspectorPanel({ load, url }: { load: Load<InspectorStats>; url: string }) {
  const stats = load.state === 'ok' ? load.data : null;
  const pick = (v: number | undefined): number | null | undefined =>
    load.state === 'loading' ? undefined : stats ? v || 0 : null;
  const mode = stats?.by_resolution_mode || {};
  const kpis: Kpi[] = [
    { label: 'Open', value: pick(stats?.total_open), tone: 'danger' },
    { label: 'Unanalyzed', value: pick(mode.unanalyzed), tone: 'warning' },
    { label: 'Auto-resolved', value: pick(mode.auto_resolved), tone: 'yellow' },
    { label: 'Dismissed', value: pick(mode.dismissed), tone: 'success' },
  ];
  return (
    <Card shadow="none" className={PANEL}>
      <PanelHeader name="Inspector" subtitle="Data quality and readiness" />
      <CardBody className="gap-3.5 px-4 pb-4 pt-3.5">
        <KpiRow kpis={kpis} />
      </CardBody>
      <PanelFooter url={url}>View violations →</PanelFooter>
    </Card>
  );
}

function WorkbenchPanel({
  load,
  summary,
  url,
  onRetry,
  retrying,
}: {
  load: Load<WorkbenchStats>;
  summary: Load<MaintenanceOverdueSummary>;
  url: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  const [picked, setPicked] = useState<SeasonTab | null>(null);
  const serverSeason = load.state === 'ok' ? load.data.current_season : undefined;
  const tab: SeasonTab =
    picked ?? (serverSeason === 'halloween' || serverSeason === 'christmas' ? serverSeason : 'off_season');

  const num = (v: number | undefined): number | null | undefined =>
    summary.state === 'loading' ? undefined : summary.state === 'ok' ? v ?? null : null;
  const overdue = num(summary.state === 'ok' ? summary.data.records?.count : undefined);
  const critical = num(summary.state === 'ok' ? summary.data.critical_repairs?.records : undefined);
  const critTitle = 'Open critical repairs, any date (not season-specific)';

  // '–' = no data source yet (Builds/Repairs split, staged items, unstaged totes, days remaining).
  const kpis: Kpi[] =
    tab === 'off_season'
      ? [
          { label: 'Builds', value: null },
          { label: 'Repairs', value: null },
          { label: 'Critical Repairs', value: critical, tone: 'danger', title: critTitle },
          { label: 'Overdue', value: overdue, tone: 'warning', title: 'Overdue maintenance records' },
        ]
      : [
          { label: 'Critical Repairs', value: critical, tone: 'danger', title: critTitle },
          { label: 'Staged Items', value: null },
          { label: 'Unstaged Totes', value: null, tone: 'warning' },
          { label: 'Days Remaining', value: null },
        ];

  return (
    <Card shadow="none" className={PANEL}>
      <PanelHeader name="Workbench" subtitle="Project stats by season">
        <Tabs
          aria-label="Workbench season"
          size="sm"
          radius="sm"
          selectedKey={tab}
          onSelectionChange={(k) => setPicked(k as SeasonTab)}
          classNames={{
            tabList: 'gap-0 bg-content2 p-0.5',
            tab: 'h-6 px-2.5 text-tiny',
            cursor: 'bg-background shadow-none ring-1 ring-divider',
            tabContent: 'text-default-500 group-data-[selected=true]:text-foreground',
          }}
        >
          {SEASON_TABS.map((t) => (
            <Tab key={t.key} title={t.label} />
          ))}
        </Tabs>
      </PanelHeader>
      <CardBody className="gap-3.5 px-4 pb-4 pt-3.5">
        <KpiRow kpis={kpis} />
        {summary.state === 'error' && (
          <div role="alert" className="flex items-center gap-2 text-tiny text-warning-700">
            <span>Maintenance summary unavailable.</span>
            <Button size="sm" variant="flat" color="warning" isLoading={retrying} onPress={onRetry} className="h-6 min-w-0 px-2">
              Retry
            </Button>
          </div>
        )}
      </CardBody>
      <PanelFooter url={url}>View workbench →</PanelFooter>
    </Card>
  );
}
