import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, CardBody, Button, Tabs, Tab, Select, SelectItem, Checkbox } from '@heroui/react';
import { Package, Box, Ruler, Save } from 'lucide-react';
import { storageAPI, itemsAPI, type ItemRecord } from '../api/storageApi';
import STORAGE_CONFIG, { type StorageUnit } from '../config/storageConfig';
import { Breadcrumbs, PageHeader, LoadingState, ErrorState, SeasonChip, Typography, useAuth } from '@spookydecs/ui';
import { ItemPicker } from '../components/ItemPicker';
import { canBePacked, itemIdsWithUnit } from '../lib/packState';
import { useToast } from '@spookydecs/ui';

function storageData(item: ItemRecord): Record<string, unknown> {
  return (item.storage_data as Record<string, unknown>) ?? {};
}

function isRealItem(item: ItemRecord): boolean {
  return item.class !== 'Deployment' && item.class !== 'Storage';
}

export default function PackWizardPage() {
  const { id } = useParams();
  return id ? <TotePackFlow id={id} /> : <PackChooser />;
}

/* ------------------------- /storage/pack (chooser) ------------------------- */

function PackChooser() {
  const navigate = useNavigate();
  const toast = useToast();
  const { hasMinRole } = useAuth();

  const [storage, setStorage] = useState<StorageUnit[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [s, i] = await Promise.all([storageAPI.getAll({}), itemsAPI.getAll({})]);
        setStorage(s);
        setItems(i.filter(isRealItem));
      } catch (e: any) {
        setError(e?.message ?? 'Failed to load packing data');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const unpackedTotes = useMemo(
    () => storage.filter((u) => u.class_type === 'Tote' && !u.is_supply_tote && !u.packed),
    [storage],
  );

  const assignedItemIds = useMemo(() => itemIdsWithUnit(storage), [storage]);

  // Single Pack: items flagged single_packed (pack in their original box), not yet in a unit.
  const singleItems = useMemo(
    () =>
      items.filter((i) => {
        const sd = storageData(i);
        return sd.single_packed === true && sd.is_stored === false && canBePacked(i) && !assignedItemIds.has(i.id) && i.class_type !== 'Receptacle';
      }),
    [items, assignedItemIds],
  );

  // Store: oversized / non-packable items (packable === false), not yet stored.
  const storeItems = useMemo(
    () =>
      items.filter((i) => {
        const sd = storageData(i);
        return sd.packable === false && sd.is_stored === false && i.class_type !== 'Receptacle';
      }),
    [items],
  );

  function resetSelection() {
    setSelected(new Set());
    setLocation('');
  }

  function toggle(itemId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(itemId) ? next.delete(itemId) : next.add(itemId);
      return next;
    });
  }

  async function runFlow(kind: 'single' | 'store') {
    if (selected.size === 0) return toast.showError('Select at least one item');
    if (!location) return toast.showError('Choose a location');
    setBusy(true);
    try {
      const ids = [...selected];
      if (kind === 'single') await storageAPI.packSingleItems(ids, location);
      else await itemsAPI.bulkStore(ids, location);
      toast.showSuccess(
        kind === 'single'
          ? `Created ${ids.length} box${ids.length === 1 ? '' : 'es'} in ${location}. Open each one and choose Mark as Packed when the item is boxed.`
          : `Successfully stored ${ids.length} item(s) in ${location}!`,
      );
      navigate('/storage');
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to complete packing');
    } finally {
      setBusy(false);
    }
  }

  if (!hasMinRole('builder')) {
    return (
      <div>
        <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Packing Wizard' }]} />
        <p className="text-danger">You do not have permission to pack items.</p>
      </div>
    );
  }
  if (loading) return <LoadingState label="Loading packing data…" />;
  if (error) return <ErrorState message={error} />;

  const locationSelect = (
    <Select
      label="Location"
      variant="bordered"
      className="max-w-xs"
      selectedKeys={location ? [location] : []}
      onChange={(e) => setLocation(e.target.value)}
    >
      {STORAGE_CONFIG.LOCATIONS.map((loc) => (
        <SelectItem key={loc}>{loc}</SelectItem>
      ))}
    </Select>
  );

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Packing Wizard' }]} />
      <PageHeader
        title="Packing Wizard"
        subtitle="Choose how you are packing."
        actions={<Button variant="light" onPress={() => navigate('/storage')}>Cancel</Button>}
      />

      <Tabs aria-label="Packing mode" className="mb-4" onSelectionChange={resetSelection}>
        <Tab key="tote" title={<span className="flex items-center gap-2"><Package size={16} /> Pack a tote</span>}>
          <Card shadow="md" className="bg-content1">
            <CardBody className="gap-4 p-5">
              <PanelHead title="Choose a tote" sub="Showing totes that are not packed yet." />
              {unpackedTotes.length === 0 ? (
                <Typography type="body-sm" className="text-default-500">No unpacked totes available.</Typography>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {unpackedTotes.map((tote) => (
                    <button
                      key={tote.id}
                      type="button"
                      onClick={() => navigate(`/storage/pack/${tote.id}`)}
                      className="flex w-full items-center gap-3 rounded-large border border-divider bg-content1 px-3 py-2.5 text-left transition-colors hover:bg-content2"
                    >
                      <span className="grid h-[38px] w-[38px] flex-none place-items-center rounded-medium bg-default-100 text-default-500">
                        <Package size={18} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <Typography type="body-sm" as="span" className="block truncate font-medium text-foreground">{tote.short_name}</Typography>
                        <Typography type="body-xs" as="span" className="block truncate font-mono text-default-500">{tote.id}</Typography>
                      </span>
                      <SeasonChip value={String(tote.season ?? '')} />
                    </button>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </Tab>

        <Tab key="single" title={<span className="flex items-center gap-2"><Box size={16} /> Single pack</span>}>
          <Card shadow="md" className="bg-content1">
            <CardBody className="gap-4 p-5">
              <PanelHead
                title="Single pack"
                sub="Select items that live in their original boxes, then choose a location. This creates an empty box for each item; open it and choose Mark as Packed once the item is boxed."
              />
              <ItemPicker items={singleItems} selected={selected} onToggle={toggle} />
              {locationSelect}
              <div className="flex items-center justify-between gap-3 border-t border-divider pt-4">
                <Typography type="body-sm" as="span" className="text-default-500">{selected.size} selected</Typography>
                <Button color="primary" isLoading={busy} onPress={() => runFlow('single')}>Create Boxes</Button>
              </div>
            </CardBody>
          </Card>
        </Tab>

        <Tab key="store" title={<span className="flex items-center gap-2"><Ruler size={16} /> Oversized</span>}>
          <Card shadow="md" className="bg-content1">
            <CardBody className="gap-4 p-5">
              <PanelHead title="Oversized" sub="Select oversized / non-packable items to store directly by location." />
              <ItemPicker items={storeItems} selected={selected} onToggle={toggle} />
              {locationSelect}
              <div className="flex items-center justify-between gap-3 border-t border-divider pt-4">
                <Typography type="body-sm" as="span" className="text-default-500">{selected.size} selected</Typography>
                <Button color="primary" isLoading={busy} onPress={() => runFlow('store')}>Store Items</Button>
              </div>
            </CardBody>
          </Card>
        </Tab>
      </Tabs>
    </div>
  );
}

function PanelHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <Typography type="h6" className="text-foreground">{title}</Typography>
      <Typography type="body-sm" className="text-default-500">{sub}</Typography>
    </div>
  );
}

/* ----------------------- /storage/pack/:id (tote flow) --------------------- */

function TotePackFlow({ id }: { id: string }) {
  const navigate = useNavigate();
  const toast = useToast();

  const [tote, setTote] = useState<StorageUnit | null>(null);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [markPacked, setMarkPacked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [raw, all] = await Promise.all([storageAPI.getById(id), itemsAPI.getAll({})]);
        if (!raw) throw new Error('Storage unit not found');
        if (raw.class_type !== 'Tote') {
          toast.showInfo('Pack flow is only available for Tote-type storage units');
          navigate(`/storage/${id}`);
          return;
        }
        if (raw.is_supply_tote) {
          toast.showInfo('Pack flow is not available for supply totes');
          navigate(`/storage/${id}`);
          return;
        }
        if (raw.packed) {
          toast.showInfo('This tote is already marked as packed');
          navigate(`/storage/${id}`);
          return;
        }
        const available = all.filter((item) => {
          if (!isRealItem(item)) return false;
          const sd = storageData(item);
          return sd.packable !== false && sd.is_stored === false && canBePacked(item) && sd.single_packed !== true && item.class_type !== 'Receptacle';
        });
        setTote(raw);
        setItems(available);
      } catch (e: any) {
        setError(e?.message ?? 'Failed to load tote data');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function toggle(itemId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(itemId) ? next.delete(itemId) : next.add(itemId);
      return next;
    });
  }

  async function complete() {
    const ids = [...selected];
    if (ids.length === 0 && !markPacked) {
      return toast.showError('Select items to add, or mark the tote as packed');
    }
    setBusy(true);
    try {
      if (ids.length > 0) await storageAPI.addItems(id, ids, markPacked);
      else if (markPacked) await storageAPI.update(id, { packed: true });
      const note = ids.length > 0 ? ` ${ids.length} item(s) added.` : '';
      const status = markPacked ? ' Tote marked as packed.' : '';
      toast.showSuccess(`Done!${note}${status}`);
      navigate(`/storage/${id}`);
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to save tote changes');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading tote…" />;
  if (error || !tote) return <ErrorState message={error ?? 'Not found'} />;

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Breadcrumbs
        crumbs={[
          { label: 'Storage', to: '/' },
          { label: 'Totes', to: '/storage' },
          { label: 'Pack', to: '/storage/pack' },
          { label: tote.short_name || tote.id },
        ]}
      />
      <PageHeader title={`Pack: ${tote.short_name}`} subtitle="Select unpacked items to add to this tote." />
      <Card shadow="md" className="bg-content1">
        <CardBody className="gap-4 p-5">
          <ItemPicker items={items} selected={selected} onToggle={toggle} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
            <Checkbox isSelected={markPacked} onValueChange={setMarkPacked} color="primary">
              Mark this tote as packed when done
            </Checkbox>
            <div className="flex items-center gap-3">
              <Typography type="body-sm" as="span" className="text-default-500">{selected.size} selected</Typography>
              <Button variant="light" onPress={() => navigate('/storage/pack')}>Cancel</Button>
              <Button color="primary" startContent={<Save size={18} />} isLoading={busy} onPress={complete} data-testid="pack-tote-save">Save</Button>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
