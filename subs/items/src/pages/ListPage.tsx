import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@heroui/react';
import { Plus } from 'lucide-react';
import { Breadcrumbs, PageHeader, LoadingState, ErrorState, EmptyState, FilterBar, useAuth, useToast, type FilterOption } from '@spookydecs/ui';
import { fetchAllItems } from '../api/itemsApi';
import { fetchOverdueSummary } from '../api/maintenanceApi';
import { type Item, type OverdueSummaryResponse } from '../api/types';
import {
  type Filters,
  FILTER_KEYS,
  FILTER_SELECT_KEYS,
  FILTER_OPTIONS,
  FILTER_LABELS,
  CLASS_HIERARCHY,
  readFilters,
  getOverdueSummary,
  itemPath,
} from '../config/itemsConfig';
import { ItemsCards } from '../components/ItemsCards';

function applyFilters(items: Item[], f: Filters, summary: OverdueSummaryResponse | null): Item[] {
  return items.filter((item) => {
    if (f.search) {
      const s = f.search.toLowerCase();
      if (!item.short_name?.toLowerCase().includes(s) && !item.id?.toLowerCase().includes(s)) return false;
    }
    if (f.season && item.season !== f.season) return false;
    if (f.class && item.class !== f.class) return false;
    if (f.class_type && item.class_type !== f.class_type) return false;
    if (f.status && item.status !== f.status) return false;
    if (f.maintenance === 'needs_repair' && !item.maintenance?.repair_data?.needs_repair) return false;
    if (f.maintenance === 'overdue' && !getOverdueSummary(item, summary)) return false;
    if (f.maintenance === 'non_operational' && item.operational_status !== false) return false;
    return true;
  });
}

export default function ListPage() {
  const navigate = useNavigate();
  const { hasMinRole } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [allItems, setAllItems] = useState<Item[]>([]);
  const [overdueSummary, setOverdueSummary] = useState<OverdueSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const filters = readFilters(searchParams);
  const canWrite = hasMinRole('builder');

  const classLabels: Record<string, string> = { Decoration: 'Decorations', Light: 'Lights', Accessory: 'Accessories' };
  const title = filters.class ? classLabels[filters.class] ?? 'All Items' : 'All Items';

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [items, summary] = await Promise.all([fetchAllItems(true), fetchOverdueSummary()]);
      setAllItems(items);
      setOverdueSummary(summary);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load items.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData(); }, []);

  const filtered = useMemo(() => applyFilters(allItems, filters, overdueSummary), [allItems, filters, overdueSummary]);

  const show = FILTER_SELECT_KEYS.flatMap((k) => (k === 'class' ? ['class', 'class_type'] : [k]));
  const options: Record<string, FilterOption[]> = useMemo(() => {
    const types = filters.class
      ? CLASS_HIERARCHY[filters.class]?.types ?? []
      : Object.values(CLASS_HIERARCHY).flatMap((c) => c.types);
    return {
      ...FILTER_OPTIONS,
      class_type: [{ value: '', label: 'All Types' }, ...types.map((t) => ({ value: t, label: t }))],
    };
  }, [filters.class]);

  function updateFilters(next: Record<string, string>) {
    // Cascade: changing class invalidates the class_type sub-filter (its options are class-dependent).
    if (next.class !== filters.class) next.class_type = '';
    const params = new URLSearchParams();
    FILTER_KEYS.forEach((k) => {
      const v = next[k as keyof Filters];
      if (v && v !== '') params.set(k, v);
    });
    setSearchParams(params, { replace: true });
  }

  // Filter-aware empty copy only when maintenance=overdue is the sole active filter (#843).
  const overdueOnly = filters.maintenance === 'overdue'
    && !FILTER_KEYS.some((k) => k !== 'maintenance' && filters[k]);

  if (loading) return <LoadingState />;
  if (error)   return <ErrorState message={error} onRetry={loadData} />;

  return (
    <>
      <Breadcrumbs crumbs={[{ label: 'Items', to: '/' }, { label: title }]} />
      <PageHeader
        title={title === 'All Items' ? 'Inventory' : title}
        subtitle={`${filtered.length} of ${allItems.length} item${allItems.length !== 1 ? 's' : ''}`}
        actions={
          canWrite ? (
            <Button color="primary" className="h-[38px]" startContent={<Plus size={16} />} onPress={() => navigate('/create')}>
              Create Item
            </Button>
          ) : undefined
        }
      />
      <FilterBar
        filters={filters}
        show={show}
        options={options}
        labels={FILTER_LABELS}
        onChange={updateFilters}
        searchPlaceholder="Search by name or ID..."
        searchDebounceMs={300}
      />
      <ItemsCards
        items={filtered}
        overdueSummary={overdueSummary}
        emptyOverride={overdueOnly ? (
          <div className="flex flex-col items-center">
            <EmptyState title="No overdue items" message="No items have overdue maintenance." />
            <Button size="sm" variant="flat" onPress={() => updateFilters({ ...filters, maintenance: '' })}>Clear filter</Button>
          </div>
        ) : undefined}
        onView={(id) => navigate(itemPath(id))}
        onEdit={(id) => navigate(itemPath(id, '/edit'))}
        onDelete={async (id) => {
          const { deleteItem } = await import('../api/itemsApi');
          try {
            await deleteItem(id);
            toast.showSuccess('Item deleted.');
            loadData();
          } catch (e: any) {
            toast.showError(e?.message ?? 'Delete failed.');
          }
        }}
        canWrite={canWrite}
        canDelete={hasMinRole('admin')}
      />
    </>
  );
}
