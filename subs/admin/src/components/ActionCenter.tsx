/**
 * Action Center — Inspector data-quality, Workbench and Maintenance panels as
 * three aligned columns (#889, panel B). At xl the columns share four subgrid
 * rows (title | stats | status | action); below xl they stack with divider rules.
 * Workbench shows the server's current season (no season filter).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Card, CardBody, CardHeader, Spinner } from '@heroui/react';
import { AlertTriangle, Search, Wrench } from 'lucide-react';
import { ErrorState, StatRow, Typography } from '@spookydecs/ui';
import {
  fetchInspectorStats,
  fetchMaintenanceOverdueSummary,
  fetchWorkbenchStats,
  getSubdomainUrls,
} from '../api/adminApi';
import {
  SEASON_LABELS,
  type InspectorStats,
  type MaintenanceOverdueSummary,
  type SubdomainUrls,
  type WorkbenchStats,
} from '../config/adminConfig';

export function ActionCenter() {
  const [inspector, setInspector] = useState<InspectorStats | null>(null);
  const [workbench, setWorkbench] = useState<WorkbenchStats | null>(null);
  const [summary, setSummary] = useState<MaintenanceOverdueSummary | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [urls, setUrls] = useState<SubdomainUrls | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Summary failure is isolated: it must not blank the whole card.
        const [insp, wb, subUrls, sum] = await Promise.all([
          fetchInspectorStats(),
          fetchWorkbenchStats(),
          getSubdomainUrls(),
          fetchMaintenanceOverdueSummary().then(
            (v) => ({ ok: true as const, v }),
            () => ({ ok: false as const, v: null }),
          ),
        ]);
        if (cancelled) return;
        setSummary(sum.v);
        setSummaryFailed(!sum.ok || !sum.v);
        setInspector(insp);
        setWorkbench(wb);
        setUrls(subUrls);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const retrySummary = async () => {
    setRetrying(true);
    try {
      const v = await fetchMaintenanceOverdueSummary();
      setSummary(v);
      setSummaryFailed(!v);
    } catch {
      setSummaryFailed(true);
    } finally {
      setRetrying(false);
    }
  };

  const summaryUnavailable = summaryFailed || !summary;

  return (
    <Card shadow="md" className="bg-content1">
      <CardHeader>
        <Typography type="h5" as="h2">
          Action Center
        </Typography>
      </CardHeader>
      <CardBody>
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <Spinner color="secondary" />
            <p className="text-default-500">Loading action center...</p>
          </div>
        ) : error ? (
          <ErrorState message={`Failed to load action center: ${error}`} />
        ) : (
          <div className="grid grid-cols-1 gap-y-2 xl:grid-cols-3 xl:grid-rows-[repeat(4,auto)]">
            {inspector && <InspectorSection stats={inspector} url={urls?.inspector || '#'} />}
            {workbench && (
              <WorkbenchSection
                stats={workbench}
                url={urls?.workbench || '#'}
                overdueCount={summaryUnavailable ? null : summary!.records.count}
              />
            )}
            <MaintenanceSection
              summary={summaryUnavailable ? null : summary}
              url={urls?.maintenance || '#'}
              onRetry={retrySummary}
              retrying={retrying}
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

const COLUMN =
  'flex flex-col gap-2 border-t border-divider py-3 first:border-t-0 first:pt-2 ' +
  'xl:row-span-4 xl:grid xl:grid-rows-subgrid xl:border-l xl:border-t-0 xl:px-4 xl:py-2 ' +
  'xl:first:border-l-0 xl:first:pl-0 xl:last:pr-0';

/** Status/action slots collapse when empty while stacked, hold their row at xl. */
const SLOT = 'empty:hidden xl:empty:block';

function Title({ icon, name, subtitle }: { icon: ReactNode; name: string; subtitle: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-secondary">{icon}</span>
      <div className="flex flex-col">
        <span className="text-small font-semibold text-foreground">{name}</span>
        <span className="text-tiny text-default-500">{subtitle}</span>
      </div>
    </div>
  );
}

function SectionButton({ url, children }: { url: string; children: ReactNode }) {
  return (
    <div className={SLOT}>
      <Button as="a" href={url} variant="light" color="primary" size="sm" className="-ml-2">
        {children}
      </Button>
    </div>
  );
}

function InspectorSection({ stats, url }: { stats: InspectorStats; url: string }) {
  const byMode = stats.by_resolution_mode || {};
  const totalOpen = stats.total_open || 0;

  return (
    <section className={COLUMN}>
      <Title icon={<Search size={18} />} name="Inspector" subtitle="Data quality and readiness" />
      <StatRow
        layout="grid"
        size="sm"
        stats={[
          { label: 'Open', value: totalOpen, tone: 'danger' },
          { label: 'Unanalyzed', value: byMode.unanalyzed || 0, tone: 'warning' },
          { label: 'Auto-resolved', value: byMode.auto_resolved || 0, tone: 'primary' },
          { label: 'Dismissed', value: byMode.dismissed || 0, tone: 'success' },
        ]}
      />
      <div className={SLOT} />
      <SectionButton url={url}>View Violations →</SectionButton>
    </section>
  );
}

function WorkbenchSection({
  stats,
  url,
  overdueCount,
}: {
  stats: WorkbenchStats;
  url: string;
  overdueCount: number | null;
}) {
  const season = stats.current_season || 'off_season';
  const { active = 0, scheduled = 0 } = (stats.seasons || {})[season] || {};
  const seasonLabel = SEASON_LABELS[season] || season;

  return (
    <section className={COLUMN}>
      <Title icon={<Wrench size={18} />} name="Workbench" subtitle={seasonLabel} />
      <StatRow
        layout="grid"
        size="sm"
        stats={[
          { label: 'Active', value: active, tone: 'default' },
          { label: 'Scheduled', value: scheduled, tone: 'default' },
          {
            label: 'Overdue · all seasons',
            value: overdueCount ?? '–',
            tone: overdueCount === null ? 'default' : overdueCount > 0 ? 'danger' : 'success',
            span: 2,
          },
        ]}
      />
      <div className={SLOT}>
        {overdueCount === null ? (
          <p className="text-tiny text-default-500">Overdue: Unavailable</p>
        ) : overdueCount === 0 ? (
          <p className="text-small text-default-500">No overdue work</p>
        ) : null}
      </div>
      <SectionButton url={url}>View Workbench →</SectionButton>
    </section>
  );
}

function MaintenanceSection({
  summary,
  url,
  onRetry,
  retrying,
}: {
  summary: MaintenanceOverdueSummary | null;
  url: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  const records = summary?.records.count ?? null;
  const critical = summary?.critical_repairs.records ?? null;
  const allClear = summary !== null && records === 0 && critical === 0;

  return (
    <section className={COLUMN}>
      <Title icon={<AlertTriangle size={18} />} name="Maintenance" subtitle="Work needing action" />
      <StatRow
        layout="grid"
        size="sm"
        stats={[
          {
            label: summary === null ? 'Overdue records · Unavailable' : 'Overdue records',
            value: records ?? '–',
            tone: records === null ? 'default' : records > 0 ? 'danger' : 'success',
          },
          {
            label: summary === null ? 'Critical repairs · Unavailable' : 'Critical repairs',
            title: 'Open critical repairs, any date',
            value: critical ?? '–',
            tone: critical === null ? 'default' : critical > 0 ? 'danger' : 'success',
          },
        ]}
      />
      <div className={SLOT}>
        {summary === null ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-large bg-warning-50 px-3 py-2 text-small text-warning-700"
          >
            <span>Maintenance summary unavailable.</span>
            <Button size="sm" variant="flat" color="warning" isLoading={retrying} onPress={onRetry}>
              Retry
            </Button>
          </div>
        ) : allClear ? (
          <p className="text-small text-success">Nothing overdue — all maintenance is on track.</p>
        ) : null}
      </div>
      <SectionButton url={url}>View Maintenance →</SectionButton>
    </section>
  );
}
