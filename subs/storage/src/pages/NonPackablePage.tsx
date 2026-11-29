import { useEffect, useMemo, useState } from 'react';
import { Card, CardBody, Chip, Select, SelectItem, Input } from '@heroui/react';
import { Ruler } from 'lucide-react';
import { itemsAPI, type ItemRecord } from '../api/storageApi';
import { isNonPackableItem } from '../lib/nonPackable';
import { Breadcrumbs, PageHeader, LoadingState, ErrorState, EmptyState, Typography, useConfig, SeasonChip, SpookyImage, photoUrls } from '@spookydecs/ui';

function sd(item: ItemRecord): Record<string, unknown> {
  return (item.storage_data as Record<string, unknown>) ?? {};
}

export default function NonPackablePage() {
  const config = useConfig();
  const itemsAdminUrl = (config.ITEMS_ADMIN as string) || 'https://dev-items.spookydecs.com';

  const [items, setItems] = useState<ItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [season, setSeason] = useState('All');
  const [stored, setStored] = useState('All');
  const [search, setSearch] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const all = await itemsAPI.getAll({});
      setItems(all.filter(isNonPackableItem));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load items');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    let res = [...items];
    if (season !== 'All') res = res.filter((i) => i.season === season);
    if (stored !== 'All') {
      res = res.filter((i) => (stored === 'stored' ? sd(i).is_stored === true : sd(i).is_stored !== true));
    }
    const term = search.toLowerCase().trim();
    if (term) {
      res = res.filter(
        (i) => i.id.toLowerCase().includes(term) || String((i.short_name as string) ?? '').toLowerCase().includes(term),
      );
    }
    return res;
  }, [items, season, stored, search]);

  if (loading) return <LoadingState label="Loading items…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div>
      <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Large & Oversized' }]} />
      <PageHeader title="Large & Oversized" subtitle="Oversized items stored directly by location, not packed in totes." />

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-default-200 bg-content2/60 p-3">
        <Input size="sm" variant="bordered" label="Search" placeholder="Search items…" value={search} onValueChange={setSearch} isClearable onClear={() => setSearch('')} className="max-w-xs" />
        <Select size="sm" variant="bordered" label="Season" className="w-40" classNames={{ trigger: 'bg-content3/50 data-[hover=true]:bg-content3' }} selectedKeys={season !== 'All' ? [season] : []} onChange={(e) => setSeason(e.target.value || 'All')}>
          {['All', 'Halloween', 'Christmas', 'Shared'].map((s) => (
            <SelectItem key={s}>{s}</SelectItem>
          ))}
        </Select>
        <Select size="sm" variant="bordered" label="Status" className="w-40" classNames={{ trigger: 'bg-content3/50 data-[hover=true]:bg-content3' }} selectedKeys={stored !== 'All' ? [stored] : []} onChange={(e) => setStored(e.target.value || 'All')}>
          <SelectItem key="All">All</SelectItem>
          <SelectItem key="stored">Stored</SelectItem>
          <SelectItem key="unstored">Not Stored</SelectItem>
        </Select>
      </div>

      <Typography type="body-sm" className="mb-3 text-default-500">
        {filtered.length === items.length ? `${items.length} items` : `${filtered.length} of ${items.length} items`}
      </Typography>

      {filtered.length === 0 ? (
        <EmptyState icon={<Ruler size={36} aria-hidden="true" />} title="No items found" message={items.length === 0 ? 'No large or oversized items yet.' : 'No items match the current filters.'} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const images = (item.images as Record<string, string> | undefined) ?? {};
            const photo = images.thumb_cloudfront_url || images.cloudfront_url || images.photo_url;
            const isStored = sd(item).is_stored === true;
            const location = sd(item).location as string | undefined;
            return (
              <Card
                key={item.id}
                isPressable
                isHoverable
                shadow="md"
                onPress={() => window.location.assign(`${itemsAdminUrl}/items/${encodeURIComponent(item.id)}`)}
                className="bg-content1"
              >
                <CardBody className="flex flex-row items-center gap-3">
                  {photo ? (
                    <SpookyImage {...photoUrls(images)} alt={String((item.short_name as string) ?? item.id)} ratio="1/1" fit="cover" className="h-14 w-14 flex-none rounded-large" />
                  ) : (
                    <span className="grid h-14 w-14 flex-none place-items-center rounded-large bg-default-100 text-default-500">
                      <Ruler size={22} aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <Typography type="h6" as="div" className="truncate text-foreground">{(item.short_name as string) ?? 'Unnamed Item'}</Typography>
                    <Typography type="body-xs" as="div" className="truncate font-mono text-default-500">{item.id}</Typography>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <SeasonChip value={String(item.season ?? '')} label={String(item.season ?? '—')} />
                      <Chip size="sm" variant="flat" color={isStored ? 'success' : 'warning'}>
                        {isStored ? (location ?? 'Stored') : 'Not stored'}
                      </Chip>
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
