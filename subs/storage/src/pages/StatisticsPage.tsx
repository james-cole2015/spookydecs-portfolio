import { useEffect, useState, type ReactNode } from 'react';
import { Card, CardBody, CardHeader, Progress } from '@heroui/react';
import { Package, Box } from 'lucide-react';
import { storageAPI, itemsAPI, type ItemRecord } from '../api/storageApi';
import { Typography, Breadcrumbs, PageHeader, LoadingState, ErrorState, SeasonChip } from '@spookydecs/ui';
import type { StorageUnit } from '../config/storageConfig';
import { isPackedOrStored } from '../lib/packState';

function sd(item: ItemRecord): Record<string, unknown> {
  return (item.storage_data as Record<string, unknown>) ?? {};
}

interface SeasonStat {
  storage: number;
  items: number;
  packed_items: number;
}
interface Stats {
  total_storage: number;
  packed_storage: number;
  total_items: number;
  packed_items: number;
  by_season: Record<string, SeasonStat>;
}

/** Port of storage-statistics.js calculateStats() (packed-oriented). */
function calculateStats(storage: StorageUnit[], items: ItemRecord[]): Stats {
  const stats: Stats = {
    total_storage: storage.length,
    packed_storage: storage.filter((u) => u.packed !== false).length,
    total_items: items.length,
    packed_items: items.filter(isPackedOrStored).length,
    by_season: {},
  };
  ['Halloween', 'Christmas', 'Shared'].forEach((season) => {
    const seasonStorage = storage.filter((u) => u.season === season);
    const seasonItems = items.filter((i) => i.season === season);
    if (seasonStorage.length > 0 || seasonItems.length > 0) {
      stats.by_season[season] = {
        storage: seasonStorage.length,
        items: seasonItems.length,
        packed_items: seasonItems.filter(isPackedOrStored).length,
      };
    }
  });
  return stats;
}

export default function StatisticsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [s, i] = await Promise.all([storageAPI.getAll({}), itemsAPI.getAll({})]);
      setStats(calculateStats(s, i));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load statistics');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingState label="Loading statistics…" />;
  if (error || !stats) return <ErrorState message={error ?? 'No data'} onRetry={load} />;

  const unpackedStorage = stats.total_storage - stats.packed_storage;
  const unpackedItems = stats.total_items - stats.packed_items;

  return (
    <div>
      <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Statistics' }]} />
      <PageHeader title="Statistics" subtitle="Storage units and items by season." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <BigStat icon={<Package size={24} />} value={stats.total_storage} label="Storage Units" sub={unpackedStorage > 0 ? `${unpackedStorage} unpacked` : 'All packed'} warn={unpackedStorage > 0} />
        <BigStat icon={<Box size={24} />} value={stats.total_items} label="Items" sub={unpackedItems > 0 ? `${unpackedItems} need packing` : 'All packed'} warn={unpackedItems > 0} />
      </div>

      {Object.keys(stats.by_season).length > 0 && (
        <div className="mt-6">
          <Typography type="h5" className="mb-3 text-foreground">By Season</Typography>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {Object.entries(stats.by_season).map(([season, data]) => {
              const unpacked = data.items - data.packed_items;
              const pct = data.items > 0 ? Math.round((data.packed_items / data.items) * 100) : 0;
              return (
                <Card key={season} shadow="md" className="bg-content1">
                  <CardHeader className="flex items-center justify-between gap-2">
                    <SeasonChip value={season} />
                    <Typography type="body-xs" as="span" className="text-default-500">{data.storage} units</Typography>
                  </CardHeader>
                  <CardBody className="gap-2 pt-0">
                    <div>
                      <Typography type="h3" as="span" className="text-foreground">{data.packed_items}</Typography>
                      <Typography type="body-sm" as="span" className="text-default-500"> / {data.items}</Typography>
                      <Typography type="body-xs" as="div" className="text-default-500">items packed</Typography>
                    </div>
                    <Progress
                      aria-label={`${season} items packed`}
                      size="sm"
                      value={pct}
                      color={unpacked === 0 ? 'success' : 'primary'}
                    />
                    <Typography type="body-xs" as="div" className={unpacked > 0 ? 'text-warning' : 'text-default-500'}>
                      {unpacked > 0 ? `${unpacked} unpacked` : 'All packed'}
                    </Typography>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function BigStat({ icon, value, label, sub, warn }: { icon: ReactNode; value: number; label: string; sub: string; warn: boolean }) {
  return (
    <Card shadow="md" className={`bg-content1 ${warn ? 'ring-1 ring-warning/40' : ''}`}>
      <CardBody className="flex flex-row items-center gap-4">
        <span className="grid h-12 w-12 flex-none place-items-center rounded-medium bg-primary/15 text-primary">{icon}</span>
        <div>
          <Typography type="h2" as="div" className="text-foreground">{value.toLocaleString()}</Typography>
          <Typography type="body" as="div" className="text-default-500">{label}</Typography>
          <Typography type="body-sm" as="div" className={warn ? 'text-warning' : 'text-default-500'}>{sub}</Typography>
        </div>
      </CardBody>
    </Card>
  );
}
