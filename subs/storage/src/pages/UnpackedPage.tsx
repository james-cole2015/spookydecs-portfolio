import { useEffect, useMemo, useState } from 'react';
import { Card, CardBody, Chip, Select, SelectItem, Input } from '@heroui/react';
import { Check, ChevronRight } from 'lucide-react';
import { itemsAPI, type ItemRecord } from '../api/storageApi';
import { classIcon } from '../lib/classIcon';
import { Breadcrumbs, PageHeader, LoadingState, ErrorState, EmptyState, Typography, useConfig, SeasonChip, SpookyImage, photoUrls } from '@spookydecs/ui';

export default function UnpackedPage() {
  const config = useConfig();
  const itemsAdminUrl = (config.ITEMS_ADMIN as string) || 'https://dev-items.spookydecs.com';

  const [items, setItems] = useState<ItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [season, setSeason] = useState('All');
  const [search, setSearch] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const all = await itemsAPI.getUnpacked();
      setItems(all.filter((i) => i.class !== 'Deployment' && i.class !== 'Storage' && i.class_type !== 'Receptacle'));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load unpacked items');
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
    const term = search.toLowerCase().trim();
    if (term) {
      res = res.filter(
        (i) => i.id.toLowerCase().includes(term) || String((i.short_name as string) ?? '').toLowerCase().includes(term),
      );
    }
    return res;
  }, [items, season, search]);

  if (loading) return <LoadingState label="Loading unpacked items…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div>
      <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Unpacked Items' }]} />
      <PageHeader title="Unpacked Items" subtitle="Items not yet in storage. Check after packing to catch anything missed." />

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-default-200 bg-content2/60 p-3">
        <Input size="sm" variant="bordered" label="Search" placeholder="Search items…" value={search} onValueChange={setSearch} isClearable onClear={() => setSearch('')} className="max-w-xs" />
        <Select size="sm" variant="bordered" label="Season" className="w-40" classNames={{ trigger: 'bg-content3/50 data-[hover=true]:bg-content3' }} selectedKeys={season !== 'All' ? [season] : []} onChange={(e) => setSeason(e.target.value || 'All')}>
          {['All', 'Halloween', 'Christmas', 'Shared'].map((s) => (
            <SelectItem key={s}>{s}</SelectItem>
          ))}
        </Select>
      </div>

      <Typography type="body-sm" className="mb-3 text-default-500">
        {filtered.length === items.length ? `${items.length} items` : `${filtered.length} of ${items.length} items`}
      </Typography>

      {filtered.length === 0 ? (
        <EmptyState icon={<span className="grid h-14 w-14 place-items-center rounded-large bg-success/15 text-success"><Check size={26} aria-hidden="true" /></span>} title="Nothing unpacked" message={items.length === 0 ? 'Every item is in storage. Nice.' : 'No items match the current filters.'} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const images = (item.images as Record<string, string> | undefined) ?? {};
            const photo = images.thumb_cloudfront_url || images.cloudfront_url || images.photo_url;
            const Icon = classIcon(item.class);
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
                      <Icon size={22} aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <Typography type="h6" as="div" className="truncate text-foreground">{(item.short_name as string) ?? 'Unnamed Item'}</Typography>
                    <Typography type="body-xs" as="div" className="truncate font-mono text-default-500">{item.id}</Typography>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <SeasonChip value={String(item.season ?? '')} label={String(item.season ?? '—')} />
                      {item.class_type ? <Chip size="sm" variant="bordered">{String(item.class_type)}</Chip> : null}
                    </div>
                  </div>
                  <ChevronRight size={16} className="flex-none text-default-400" aria-hidden="true" />
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
