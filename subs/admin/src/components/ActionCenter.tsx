/**
 * Action Center — Inspector data-quality + Workbench project stats, the two
 * "what needs attention" panels on the dashboard. Ported from the vanilla
 * components/ActionCenter.js (same data, same season-pill behavior; HeroUI shell).
 */
import { useEffect, useState } from 'react';
import { Button, Card, CardBody, CardHeader, Chip, Spinner } from '@heroui/react';
import { AlertTriangle, Search, Wrench } from 'lucide-react';
import { ErrorState, StatRow } from '@spookydecs/ui';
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
  const [season, setSeason] = useState<string>('off_season');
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
        setSeason(wb?.current_season || 'off_season');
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
        <h2 className="text-lg font-semibold text-foreground">Action Center</h2>
      </CardHeader>
      <CardBody className="gap-5">
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <Spinner color="secondary" />
            <p className="text-default-500">Loading action center...</p>
          </div>
        ) : error ? (
          <ErrorState message={`Failed to load action center: ${error}`} />
        ) : (
          <>
            {inspector && (
              <InspectorSection stats={inspector} url={urls?.inspector || '#'} />
            )}
            {workbench && (
              <WorkbenchSection
                stats={workbench}
                season={season}
                onSeasonChange={setSeason}
                url={urls?.workbench || '#'}
                overdueCount={summaryUnavailable ? null : summary!.records.count}
                overdueUrl={`${urls?.maintenance || ''}/records?tab=current&overdue=1`}
              />
            )}
            <MaintenanceSection
              summary={summaryUnavailable ? null : summary}
              url={urls?.maintenance || '#'}
              overdueUrl={`${urls?.maintenance || ''}/records?tab=current&overdue=1`}
              onRetry={retrySummary}
              retrying={retrying}
            />
          </>
        )}
      </CardBody>
    </Card>
  );
}

function InspectorSection({ stats, url }: { stats: InspectorStats; url: string }) {
  const byMode = stats.by_resolution_mode || {};
  const totalOpen = stats.total_open || 0;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-foreground">
          <Search size={18} className="text-secondary" />
          <span className="text-medium">
            <strong>Inspector</strong> — Data Quality and Readiness
          </span>
        </div>
        <Button as="a" href={url} color="secondary" variant="solid" size="sm">
          View Violations →
        </Button>
      </div>
      <StatRow
        stats={[
          { label: 'Open', value: totalOpen, tone: 'danger' },
          { label: 'Unanalyzed', value: byMode.unanalyzed || 0, tone: 'warning' },
          { label: 'Auto-resolved', value: byMode.auto_resolved || 0, tone: 'primary' },
          { label: 'Dismissed', value: byMode.dismissed || 0, tone: 'success' },
        ]}
      />
    </section>
  );
}

function WorkbenchSection({
  stats,
  season,
  onSeasonChange,
  url,
  overdueCount,
  overdueUrl,
}: {
  stats: WorkbenchStats;
  season: string;
  onSeasonChange: (s: string) => void;
  url: string;
  overdueCount: number | null;
  overdueUrl: string;
}) {
  const seasons = stats.seasons || {};
  const current = seasons[season] || {};
  const { active = 0, scheduled = 0 } = current;
  const seasonLabel = SEASON_LABELS[season] || season;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-foreground">
          <Wrench size={18} className="text-secondary" />
          <span className="text-medium">
            <strong>Workbench</strong> — {seasonLabel}
          </span>
        </div>
        <Button as="a" href={url} variant="bordered" size="sm">
          View Workbench →
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.keys(SEASON_LABELS).map((key) => (
          <Chip
            key={key}
            variant={key === season ? 'solid' : 'bordered'}
            color={key === season ? 'primary' : 'default'}
            className="cursor-pointer"
            onClick={() => onSeasonChange(key)}
          >
            {SEASON_LABELS[key]}
          </Chip>
        ))}
      </div>
      <StatRow
        stats={[
          { label: 'Active', value: active },
          { label: 'Scheduled', value: scheduled },
          {
            label: 'Overdue · all seasons',
            value: overdueCount ?? '–',
            tone: overdueCount === null ? 'default' : overdueCount > 0 ? 'danger' : 'success',
          },
        ]}
      />
      {overdueCount === null ? (
        <p className="text-tiny text-default-500">Overdue: Unavailable</p>
      ) : overdueCount > 0 ? (
        <a href={overdueUrl} className="w-fit text-small text-primary hover:underline">
          View overdue →
        </a>
      ) : (
        <p className="text-small text-default-500">No overdue work</p>
      )}
    </section>
  );
}

function MaintenanceSection({
  summary,
  url,
  overdueUrl,
  onRetry,
  retrying,
}: {
  summary: MaintenanceOverdueSummary | null;
  url: string;
  overdueUrl: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  const records = summary?.records.count ?? null;
  const critical = summary?.critical_repairs.records ?? null;
  const allClear = summary !== null && records === 0 && critical === 0;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-foreground">
          <AlertTriangle size={18} className="text-secondary" />
          <span className="text-medium">
            <strong>Maintenance</strong> — Work Needing Action
          </span>
        </div>
        <Button as="a" href={url} variant="bordered" size="sm">
          View Maintenance →
        </Button>
      </div>
      {summary === null && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-large bg-warning-50 px-3 py-2 text-small text-warning-700"
        >
          <span>Maintenance summary unavailable.</span>
          <Button size="sm" variant="flat" color="warning" isLoading={retrying} onPress={onRetry}>
            Retry
          </Button>
        </div>
      )}
      <StatRow
        stats={[
          {
            label: summary === null ? 'Overdue records · Unavailable' : 'Overdue records',
            value: records ?? '–',
            tone: records === null ? 'default' : records > 0 ? 'danger' : 'success',
          },
          {
            label:
              summary === null
                ? 'Open critical repairs · Unavailable'
                : 'Open critical repairs · open, any date',
            value: critical ?? '–',
            tone: critical === null ? 'default' : critical > 0 ? 'danger' : 'success',
          },
        ]}
      />
      {allClear && <p className="text-small text-success">Nothing overdue — all maintenance is on track.</p>}
      {summary !== null && (records ?? 0) > 0 && (
        <a href={overdueUrl} className="w-fit text-small text-primary hover:underline">
          View overdue →
        </a>
      )}
    </section>
  );
}
