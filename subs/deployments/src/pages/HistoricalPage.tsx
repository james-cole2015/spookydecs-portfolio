import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Accordion, AccordionItem, Button, Card, CardBody, Chip } from '@heroui/react';
import { Pencil } from 'lucide-react';
import { Breadcrumbs, EmptyState, ErrorState, LoadingState, PageHeader, useAuth } from '@spookydecs/ui';
import { listHistoricalDeployments, getHistoricalDeployment } from '../api/deploymentsApi';
import { AmendRecordModal } from '../components/AmendRecordModal';
import { sortAmendments } from '../lib/amend';
import { hasLegacySessions } from '../lib/legacyStats';
import { deploymentSpan, formatYmd, spanLabel } from '../lib/deploymentDates';

const CLASS_ICONS: Record<string, string> = {
  Decoration: '🎃',
  Light: '💡',
  Accessory: '🔌',
  Storage: '📦',
};
const ZONE_ORDER = ['FY', 'BY', 'SY'];

function formatMinutes(mins?: number): string {
  if (mins == null) return '—';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatDate(iso?: string): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return null;
  }
}

function spanText(d: { start_date?: string; setup_completed_at?: string }): string | null {
  const span = deploymentSpan(d.start_date, d.setup_completed_at);
  return span && formatYmd(d.start_date) ? `${formatYmd(d.start_date)} · ${spanLabel(span)}` : null;
}

function seasonLabel(season?: string, year?: number | string): string {
  return `${season || '—'} ${year || ''}`.trim();
}

interface HistoricalListItem {
  deployment_id: string;
  season?: string;
  year?: number | string;
  start_date?: string;
  setup_completed_at?: string;
  statistics?: { total_items?: number };
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardBody className="items-center">
        <div className="text-xl font-semibold text-foreground">{value}</div>
        <div className="text-xs text-default-500">{label}</div>
      </CardBody>
    </Card>
  );
}

function Breakdown({ title, data }: { title: string; data?: Record<string, number> }) {
  const entries = Object.entries(data || {}).sort((a, b) => b[1] - a[1]);
  return (
    <Card>
      <CardBody className="gap-2">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {entries.length === 0 ? (
          <p className="text-sm text-default-500">No data available</p>
        ) : (
          entries.map(([label, count]) => (
            <div key={label} className="flex justify-between text-sm">
              <span className="text-default-600">{label}</span>
              <span className="font-medium text-foreground">{count}</span>
            </div>
          ))
        )}
      </CardBody>
    </Card>
  );
}

function HistoricalDetail({ data, onAmended }: { data: any; onAmended: () => void }) {
  const navigate = useNavigate();
  const auth = useAuth();
  const isAdmin = auth.hasMinRole('admin');
  const [amendOpen, setAmendOpen] = useState(false);
  const { metadata, zones } = data;
  const stats = metadata.statistics || {};
  const legacy = hasLegacySessions(stats);
  const setupDuration =
    metadata.setup_started_at && metadata.setup_completed_at
      ? Math.max(
          0,
          Math.round(
            (new Date(metadata.setup_completed_at).getTime() - new Date(metadata.setup_started_at).getTime()) / 60000,
          ),
        )
      : null;
  const dates = [
    { label: 'Start Date', value: formatYmd(metadata.start_date) },
    { label: 'Setup Started', value: formatDate(metadata.setup_started_at) },
    { label: 'Setup Completed', value: formatDate(metadata.setup_completed_at) },
    { label: 'Teardown Completed', value: formatDate(metadata.teardown_completed_at) },
  ];
  const zoneSections = ZONE_ORDER.filter((code) => zones[code]).map((code) => zones[code]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{metadata.deployment_id}</h1>
          <div className="text-default-500">{seasonLabel(metadata.season, metadata.year)}</div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="flat" onPress={() => navigate(`/builder/${metadata.deployment_id}/items`)} data-testid="historical-items-photos">
            Items &amp; Photos
          </Button>
          {isAdmin && (
            <Button
              variant="bordered"
              startContent={<Pencil size={14} />}
              onPress={() => setAmendOpen(true)}
              data-testid="historical-amend-open"
            >
              Amend record
            </Button>
          )}
          <Chip color="secondary" variant="flat">
            Archived
          </Chip>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total Items" value={stats.total_items ?? '—'} />
        {legacy ? (
          <>
            <StatCard label="Sessions (legacy)" value={stats.total_sessions} />
            <StatCard label="Setup Time (legacy)" value={stats.total_setup_minutes != null ? formatMinutes(stats.total_setup_minutes) : '—'} />
          </>
        ) : (
          <StatCard label="Setup Duration" value={setupDuration != null ? formatMinutes(setupDuration) : '—'} />
        )}
        <StatCard label="Zones" value={stats.total_zones ?? 3} />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Breakdown title="By Class" data={stats.by_class} />
        <Breakdown title="By Type" data={stats.by_class_type} />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {dates.map((d) => (
          <Card key={d.label}>
            <CardBody>
              <div className="text-xs uppercase tracking-wide text-default-500">{d.label}</div>
              <div className={d.value ? 'text-foreground' : 'text-default-400'}>
                {d.value || 'Not recorded'}
              </div>
            </CardBody>
          </Card>
        ))}
      </div>

      {metadata.notes && metadata.notes.trim() && (
        <Card className="mb-4">
          <CardBody>
            <div className="mb-1 text-xs uppercase tracking-wide text-default-500">Notes</div>
            <div className="text-sm text-foreground">{metadata.notes}</div>
          </CardBody>
        </Card>
      )}

      <h2 className="mb-3 text-lg font-semibold text-foreground">Items by Zone</h2>
      <Accordion variant="bordered" selectionMode="multiple" defaultExpandedKeys={zoneSections.map((z) => z.zone_code)}>
        {zoneSections.map((zone: any) => (
          <AccordionItem
            key={zone.zone_code}
            aria-label={zone.zone_name}
            title={
              <div className="flex items-center gap-2">
                <Chip size="sm" variant="flat">
                  {zone.zone_code}
                </Chip>
                <span>{zone.zone_name}</span>
                <span className="text-sm text-default-500">{zone.item_count ?? 0} items</span>
              </div>
            }
          >
            <ZoneItems items={zone.items} />
          </AccordionItem>
        ))}
      </Accordion>

      <AmendmentHistory amendments={metadata.amendments} />

      {isAdmin && (
        <AmendRecordModal
          isOpen={amendOpen}
          deploymentId={metadata.deployment_id}
          season={metadata.season}
          zones={zones}
          graphZones={data.graph?.zones}
          onClose={() => setAmendOpen(false)}
          onDone={onAmended}
        />
      )}
    </div>
  );
}

/** METADATA.amendments (A4): who recorded what after archive, and why. Hidden when empty. */
function AmendmentHistory({ amendments }: { amendments?: any[] }) {
  const list = sortAmendments(amendments);
  if (list.length === 0) return null;
  return (
    <Card className="mt-4" data-testid="amendment-history">
      <CardBody className="gap-3">
        <h3 className="text-sm font-semibold text-foreground">Amendment history</h3>
        {list.map((a, i) => (
          <div key={`${a.record_id}-${i}`} className="flex flex-col gap-1 border-b border-default-100 pb-2 last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0 break-words">
                <Chip size="sm" variant="flat" color="primary" className="mr-2">
                  {a.kind === 'connection' ? 'Connection' : 'Placement'}
                </Chip>
                <span className="font-mono text-xs">{a.item_id}</span>
                {a.zone_code ? ` in ${a.zone_code}` : ''}
              </span>
              <span className="text-xs text-default-500">
                {formatDate(a.at) || '—'} · {a.by || 'unknown'}
              </span>
            </div>
            {a.reason && <div className="break-words text-sm text-default-500">{a.reason}</div>}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function ZoneItems({ items }: { items: any[] }) {
  if (!items || items.length === 0) {
    return <p className="px-2 py-3 text-sm text-default-500">No items recorded</p>;
  }
  const groups: Record<string, any[]> = {};
  items.forEach((item) => {
    (groups[item.class || 'Unknown'] ||= []).push(item);
  });
  const order = ['Decoration', 'Light', 'Accessory'];
  const keys = [...order.filter((k) => groups[k]), ...Object.keys(groups).filter((k) => !order.includes(k))];
  return (
    <div className="flex flex-col gap-4">
      {keys.map((cls) => (
        <div key={cls}>
          <div className="mb-2 text-sm font-semibold text-default-600">{cls}</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {groups[cls].map((item) => (
              <Card key={item.id}>
                <CardBody className="items-center gap-1 p-2 text-center">
                  <span className="text-2xl">{CLASS_ICONS[item.class] || '📦'}</span>
                  <span className="text-sm font-medium text-foreground">{item.short_name || item.id}</span>
                  <span className="text-xs text-default-500">{item.class_type || item.class || '—'}</span>
                  <span className="font-mono text-xs text-default-400">{item.id}</span>
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function HistoricalPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [deployments, setDeployments] = useState<HistoricalListItem[]>([]);
  const [listLoaded, setListLoaded] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await listHistoricalDeployments();
        if (!cancelled) setDeployments(res.data || []);
      } catch (err) {
        console.error('[Historical] Failed to load list:', err);
        if (!cancelled) setDeployments([]);
      } finally {
        if (!cancelled) setListLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Silent refresh after an amend: no LoadingState swap, so the modal's success screen stays mounted.
  const refreshDetail = useCallback(async () => {
    if (!id) return;
    try {
      const res = await getHistoricalDeployment(id);
      setDetail(res.data);
    } catch (err) {
      console.error('[Historical] refresh failed:', err);
    }
  }, [id]);

  useEffect(() => {
    if (!id) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    (async () => {
      try {
        const res = await getHistoricalDeployment(id);
        if (!cancelled) setDetail(res.data);
      } catch (err: any) {
        if (!cancelled) setDetailError(err?.message || 'Failed to load deployment.');
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <>
      <Breadcrumbs crumbs={[{ label: 'Deployments', to: '/' }, { label: 'Historical' }]} />
      <PageHeader title="Historical Deployments" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
        <aside>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-default-500">
            Deployment IDs
          </h2>
          {!listLoaded ? (
            <LoadingState label="Loading…" />
          ) : deployments.length === 0 ? (
            <p className="text-sm text-default-500">No archived deployments yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {deployments.map((d) => {
                const isActive = d.deployment_id === id;
                return (
                  <button
                    key={d.deployment_id}
                    onClick={() => navigate(`/historical/${d.deployment_id}`)}
                    className={`rounded-medium border p-3 text-left ${
                      isActive ? 'border-secondary bg-secondary-50/40' : 'border-default-200 hover:border-default-400'
                    }`}
                  >
                    <div className="text-sm font-medium text-foreground">{d.deployment_id}</div>
                    <div className="text-xs text-default-500">
                      {seasonLabel(d.season, d.year)} · {d.statistics?.total_items ?? '—'} items
                    </div>
                    {spanText(d) && <div className="text-xs text-default-500">{spanText(d)}</div>}
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <main>
          {!id ? (
            <EmptyState icon="📋" title="Select a deployment from the list to view details" />
          ) : detailLoading ? (
            <LoadingState label="Loading deployment…" />
          ) : detailError ? (
            <ErrorState message={detailError} />
          ) : detail ? (
            <HistoricalDetail data={detail} onAmended={refreshDetail} />
          ) : null}
        </main>
      </div>
    </>
  );
}
