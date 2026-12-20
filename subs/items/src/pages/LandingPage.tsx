// Landing hub — shared HeroBanner (stat row from the counts already fetched) plus
// ActionRows for Items, Create, Maintenance (live flagged chip) and a disabled Stats row (#742).
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chip } from '@heroui/react';
import { Boxes, Plus, Wrench, Clock, BarChart3 } from 'lucide-react';
import { HeroBanner, ActionRow, ErrorState, type StatItem } from '@spookydecs/ui';
import { fetchAllItems } from '../api/itemsApi';
import { fetchOverdueSummary } from '../api/maintenanceApi';
import { CLASS_HIERARCHY, countOverdueItems } from '../config/itemsConfig';

interface Counts {
  total: number;
  byClass: Record<string, number>;
  flagged: number;
  /** Items (not records) with at least one overdue record (C5). */
  overdueItems: number;
}

const EMPTY: Counts = { total: 0, byClass: {}, flagged: 0, overdueItems: 0 };

export default function LandingPage() {
  const navigate = useNavigate();
  const [counts, setCounts] = useState<Counts>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    Promise.all([fetchAllItems(true), fetchOverdueSummary()])
      .then(([items, summary]) => {
        const byClass: Record<string, number> = {};
        for (const cls of Object.keys(CLASS_HIERARCHY)) {
          byClass[cls] = items.filter((i) => i.class === cls).length;
        }
        const flagged = items.filter(
          (i) => i.maintenance?.repair_data?.needs_repair || i.operational_status === false,
        ).length;
        setCounts({ total: items.length, byClass, flagged, overdueItems: countOverdueItems(items, summary) });
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load items.'));
  };

  useEffect(load, []);

  if (error) {
    return <ErrorState message={error} onRetry={load} />;
  }

  const stats: StatItem[] = [
    { label: 'Total items', value: counts.total },
    ...Object.keys(CLASS_HIERARCHY).map((cls) => ({ label: `${cls}s`, value: counts.byClass[cls] ?? 0 })),
    { label: 'Flagged', value: counts.flagged, tone: counts.flagged > 0 ? ('warning' as const) : ('success' as const) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <HeroBanner
        title="Items"
        description="Manage decorations, lights, and accessories across all seasons."
        stats={stats}
        centered
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <ActionRow
          Icon={Boxes}
          title="Items"
          description="Browse, search and filter the full inventory."
          onPress={() => navigate('/items')}
        />
        <ActionRow
          Icon={Plus}
          title="Create Item"
          description="Add a new item to the inventory."
          onPress={() => navigate('/create')}
        />
        <ActionRow
          Icon={Wrench}
          title="Maintenance & Repairs"
          description="Items flagged for inspection or repair."
          onPress={() => navigate('/items?maintenance=needs_repair')}
          trailing={
            <Chip size="sm" variant="flat" color={counts.flagged > 0 ? 'warning' : 'success'}>
              {counts.flagged > 0 ? `${counts.flagged} flagged` : 'All clear'}
            </Chip>
          }
        />
        <ActionRow
          Icon={Clock}
          title="Overdue Maintenance"
          description="Items with at least one overdue record. Counts items, not records."
          onPress={() => navigate('/items?maintenance=overdue')}
          trailing={
            <Chip size="sm" variant="flat" color={counts.overdueItems > 0 ? 'danger' : 'success'}>
              {counts.overdueItems > 0
                ? `${counts.overdueItems} item${counts.overdueItems === 1 ? '' : 's'}`
                : 'All clear'}
            </Chip>
          }
        />
        <ActionRow
          Icon={BarChart3}
          title="Inventory & Stock Stats"
          description="Coming soon — counts and breakdowns across class, season, and status."
          isDisabled
        />
      </div>
    </div>
  );
}
