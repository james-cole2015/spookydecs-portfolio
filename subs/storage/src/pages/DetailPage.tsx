import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Card, CardBody, Chip, Image, Pagination, Dropdown, DropdownTrigger, DropdownMenu, DropdownItem } from '@heroui/react';
import { PackageCheck, Pencil, Printer, RotateCw, Trash2, Warehouse, MoreVertical, Plus, X, Package } from 'lucide-react';
import { storageAPI, photosAPI } from '../api/storageApi';
import { getPlaceholderImage, ITEM_STATUS_COLORS, STORAGE_STATUS_COLORS, type StorageUnit, type SupplyEntry } from '../config/storageConfig';
import { SupplyListEditor } from '../components/SupplyListEditor';
import { LabelTemplate, LABEL_H_IN, LABEL_W_IN } from '../components/LabelTemplate';
import { nextTurn, turnProps, TURN_LABEL, type LabelTurn } from '../lib/labelTurn';
import { LidLabelTemplate, LID_H_IN, LID_W_IN } from '../components/LidLabelTemplate';
import type { LabelItem } from '../lib/labelContents';
import {
  Breadcrumbs,
  LoadingState,
  ErrorState,
  Typography,
  useAuth,
  PhotoGallery,
  ConfirmDialog,
  SectionCard,
  SectionNav,
  WhereLine,
  type SectionNavItem,
  SeasonChip,
  StatusChip,
  useToast,
} from '@spookydecs/ui';

const CONTENTS_PAGE_SIZE = 6;

interface ContentItem {
  id: string;
  short_name?: string;
  season?: string;
  status?: string;
  images?: { primary_photo_id?: string; photo_url?: string | null };
  [key: string]: unknown;
}

/** A scaled, bordered preview of one label. `transform` overrides the default top-left scale (used to stand the tall label upright). */
function LabelPreview({
  caption,
  w,
  h,
  scale,
  transform,
  children,
}: {
  caption: string;
  w: number;
  h: number;
  scale: number;
  transform?: string;
  children: ReactNode;
}) {
  return (
    <figure className="m-0">
      <div style={{ width: `${w * scale}in`, height: `${h * scale}in`, overflow: 'hidden', position: 'relative' }} className="rounded border border-default-300">
        <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: 'top left', transform: transform ?? `scale(${scale})` }}>{children}</div>
      </div>
      <figcaption className="mt-1 text-xs text-default-500">{caption}</figcaption>
    </figure>
  );
}

export default function DetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { hasMinRole } = useAuth();
  const toast = useToast();

  const [unit, setUnit] = useState<StorageUnit | null>(null);
  const [turn, setTurn] = useState<LabelTurn>('wide');
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [supplies, setSupplies] = useState<SupplyEntry[]>([]);
  const [savingSupplies, setSavingSupplies] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'delete' | 'store' | 'markPacked' | { type: 'remove'; itemId: string }>(null);
  const [busy, setBusy] = useState(false);
  const [contentsPage, setContentsPage] = useState(1);

  const canWrite = hasMinRole('builder');
  const canDelete = hasMinRole('admin');

  // Only the newest load may write state. StrictMode double-invokes the mount effect (and actions
  // re-call load()); without this a slower, older response lands after the user starts editing and
  // resets `supplies` to the stored list, so the next Save PUTs [] and wipes the entries (#832).
  const loadSeq = useRef(0);

  async function load() {
    const seq = ++loadSeq.current;
    const isStale = () => seq !== loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const data = await storageAPI.getById(id);
      if (isStale()) return;
      if (!data) throw new Error('Storage unit not found');

      const headerPhotoId =
        (data.images as Record<string, string> | undefined)?.primary_photo_id ||
        (data.images as Record<string, string> | undefined)?.photo_id;
      if (headerPhotoId) {
        const photo = await photosAPI.getById(headerPhotoId).catch(() => null);
        if (photo) {
          data.images = {
            ...(data.images as Record<string, unknown>),
            photo_url: photo.cloudfront_url,
            thumb_cloudfront_url: photo.thumb_cloudfront_url,
          };
        }
      }

      const rawContents = (data.contents_details as ContentItem[]) ?? [];
      const photoIds = rawContents.map((c) => c.images?.primary_photo_id).filter((p): p is string => Boolean(p));
      let enriched = rawContents;
      if (photoIds.length > 0) {
        const photoMap = await photosAPI.getByIds(photoIds);
        enriched = rawContents.map((c) => {
          const pid = c.images?.primary_photo_id;
          const photo = pid ? photoMap[pid] : null;
          return { ...c, images: { ...c.images, photo_url: photo?.cloudfront_url ?? null } };
        });
      }

      if (isStale()) return;
      setUnit(data);
      setContents(enriched);
      setSupplies(data.supplies ?? []);
    } catch (e: any) {
      if (!isStale()) setError(e?.message ?? 'Failed to load storage unit');
    } finally {
      if (!isStale()) setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function doDelete() {
    if (!unit) return;
    if (unit.is_supply_tote) {
      if (supplies.length > 0) {
        toast.showError('Cannot delete a supply tote with supplies. Remove all supplies first.');
        setConfirm(null);
        return;
      }
    } else if (((unit.contents as unknown[] | undefined) ?? []).length > 0) {
      toast.showError('Cannot delete a storage unit with contents. Remove all items first.');
      setConfirm(null);
      return;
    }
    setBusy(true);
    try {
      await storageAPI.delete(unit.id);
      toast.showSuccess(`Storage unit "${unit.short_name}" deleted`);
      navigate('/storage');
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to delete storage unit');
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  async function doStore() {
    if (!unit) return;
    setBusy(true);
    try {
      await storageAPI.update(unit.id, { status: 'Stored' });
      toast.showSuccess(`${unit.short_name} moved to Stored`);
      setConfirm(null);
      await load();
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to store unit');
    } finally {
      setBusy(false);
    }
  }

  async function doMarkPacked() {
    if (!unit) return;
    setBusy(true);
    try {
      await storageAPI.update(unit.id, { status: 'Packed' });
      toast.showSuccess(`${unit.short_name} marked as packed`);
      setConfirm(null);
      await load();
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to mark unit as packed');
    } finally {
      setBusy(false);
    }
  }

  async function doSaveSupplies() {
    if (!unit) return;
    setSavingSupplies(true);
    try {
      const cleaned = supplies.filter((s) => s.name.trim());
      await storageAPI.update(unit.id, { supplies: cleaned });
      setSupplies(cleaned);
      // The label preview reads unit.supplies, so keep it in sync without a reload.
      setUnit((u) => (u ? { ...u, supplies: cleaned } : u));
      toast.showSuccess('Supplies updated');
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to update supplies');
    } finally {
      setSavingSupplies(false);
    }
  }

  async function doRemove(itemId: string) {
    if (!unit) return;
    setBusy(true);
    try {
      await storageAPI.removeItems(unit.id, [itemId]);
      toast.showSuccess('Item removed from storage unit');
      setConfirm(null);
      await load();
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to remove item');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading storage unit…" />;
  if (error || !unit) return <ErrorState message={error ?? 'Not found'} onRetry={load} />;

  // Supply totes label from unit.supplies, not packed contents.
  const labelContents = unit.is_supply_tote ? [] : (contents as LabelItem[]);
  const images = (unit.images as Record<string, string> | undefined) ?? {};
  const hero = images.photo_url || images.thumb_cloudfront_url || null;
  const status = String(unit.status ?? 'Empty');
  // Mark as Packed is disabled once already Packed; Stored can still come back to Packed
  // (un-storing) so items can be removed again (#634).
  // Mark as Stored is only enabled from Packed. The lifecycle primary action shows the one
  // enabled transition: Packed -> "Mark as Stored", otherwise -> "Mark as Packed".
  const nextIsStore = status === 'Packed';
  // Items can't be removed from a Stored/Staged tote until it's un-stored back to
  // Packed — status for those is deployment-adjacent and isn't recomputed on removal (#634).
  const removeItemsDisabled = status === 'Stored' || status === 'Staged';

  // A Self unit always lists its assigned item (the item's status says where it is), even while the
  // unit itself is Empty, so the item is shown regardless of unit status and can't be removed (#778).
  const isSelf = unit.class_type === 'Self';
  const assignedItem = isSelf ? contents[0] : undefined;

  const countText = unit.is_supply_tote
    ? `${supplies.length} supplies`
    : `${contents.length} item${contents.length === 1 ? '' : 's'} inside`;
  const placedStatus = status === 'Packed' || status === 'Stored';
  const whereText = unit.location
    ? placedStatus
      ? `${status} in ${unit.location}`
      : `${status} · ${unit.location}`
    : status;

  // Contents are paged client-side (all items are already loaded). Clamp so removing the
  // last item on the final page lands on the previous page, not an empty one.
  const contentsPages = Math.max(1, Math.ceil(contents.length / CONTENTS_PAGE_SIZE));
  const currentPage = Math.min(contentsPage, contentsPages);
  const pagedContents = contents.slice((currentPage - 1) * CONTENTS_PAGE_SIZE, currentPage * CONTENTS_PAGE_SIZE);

  const navItems: SectionNavItem[] = [
    unit.is_supply_tote ? { id: 'supplies', label: 'Supplies' } : { id: 'contents', label: 'Contents' },
    { id: 'photos', label: 'Photos' },
    { id: 'label', label: 'Label' },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl">
      <Breadcrumbs
        crumbs={[{ label: 'Storage', to: '/' }, { label: 'Totes', to: '/storage' }, { label: unit.short_name }]}
      />

      {/* ── Summary card ───────────────────────────────────────────────────── */}
      <Card shadow="md" className="bg-content1">
        <CardBody className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-5 p-5 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
          {hero ? (
            <Image src={hero} alt={unit.short_name} width={112} height={112} radius="lg" className="h-28 w-28 object-cover" />
          ) : (
            <div className="grid h-28 w-28 place-items-center rounded-large bg-default-100 text-default-500">
              <Package size={44} aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <Typography type="h4" className="text-foreground">{unit.short_name}</Typography>
            <Typography type="body-xs" as="div" className="mt-0.5 truncate font-mono text-default-500">{unit.id}</Typography>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <StatusChip value={status} colorMap={STORAGE_STATUS_COLORS} />
              <SeasonChip value={String(unit.season ?? '')} label={String(unit.season ?? '—')} />
              <Chip size="sm" variant="bordered">{String(unit.class_type)}</Chip>
              {unit.is_supply_tote && <Chip size="sm" variant="flat" color="warning">Supply Tote</Chip>}
              {unit.size && <Chip size="sm" variant="bordered">{String(unit.size)}</Chip>}
            </div>
            <WhereLine className="mt-3">{`${whereText} · ${countText}`}</WhereLine>
            {assignedItem && (
              <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="assigned-item">
                <Typography type="body-xs" as="span" className="text-default-500">Assigned item</Typography>
                <Typography type="body-sm" as="span" className="font-medium text-foreground">{assignedItem.short_name ?? assignedItem.id}</Typography>
                <Typography type="body-xs" as="span" className="font-mono text-default-500">{assignedItem.id}</Typography>
                {assignedItem.status && <StatusChip value={assignedItem.status} colorMap={ITEM_STATUS_COLORS} />}
              </div>
            )}
            {unit.general_notes ? (
              <Typography type="body-sm" className="mt-2 text-default-500">{String(unit.general_notes)}</Typography>
            ) : null}
          </div>
          <div className="col-span-full flex flex-wrap items-center gap-2 sm:col-span-1">
            {canWrite && nextIsStore && (
              <Button color="primary" startContent={<Warehouse size={18} />} onPress={() => setConfirm('store')} data-testid="mark-stored-btn">Mark as Stored</Button>
            )}
            {canWrite && !nextIsStore && (
              <Button color="primary" startContent={<PackageCheck size={18} />} onPress={() => setConfirm('markPacked')} data-testid="mark-packed-btn">Mark as Packed</Button>
            )}
            {canWrite && (
              <Button variant="flat" startContent={<Pencil size={18} />} onPress={() => navigate(`/storage/${unit.id}/edit`)}>Edit</Button>
            )}
            {canDelete && (
              <Dropdown>
                <DropdownTrigger>
                  <Button isIconOnly variant="flat" aria-label="More actions" data-testid="unit-actions-menu"><MoreVertical size={18} /></Button>
                </DropdownTrigger>
                <DropdownMenu aria-label="Unit actions">
                  <DropdownItem key="delete" color="danger" className="text-danger" startContent={<Trash2 size={16} />} onPress={() => setConfirm('delete')} data-testid="delete-btn">
                    Delete
                  </DropdownItem>
                </DropdownMenu>
              </Dropdown>
            )}
          </div>
        </CardBody>
      </Card>

      {/* ── Section nav ────────────────────────────────────────────────────── */}
      <div className="my-4">
        <SectionNav items={navItems} />
      </div>

      <div className="flex flex-col gap-4">
        {unit.is_supply_tote ? (
          <SectionCard
            id="supplies"
            title={`Supplies (${supplies.length})`}
            actions={canWrite ? (
              <Button size="sm" color="primary" variant="flat" onPress={doSaveSupplies} isLoading={savingSupplies}>
                Save Supplies
              </Button>
            ) : undefined}
          >
            <div className="flex flex-col gap-2 pt-2">
              <SupplyListEditor supplies={supplies} onChange={setSupplies} disabled={!canWrite} />
            </div>
          </SectionCard>
        ) : (
          <SectionCard
            id="contents"
            title={`Contents (${contents.length})`}
            actions={canWrite && !removeItemsDisabled && !isSelf ? (
              <Button size="sm" variant="flat" startContent={<Plus size={14} />} onPress={() => navigate(`/storage/pack/${unit.id}`)}>
                Add items
              </Button>
            ) : undefined}
          >
            {contents.length === 0 ? (
              <Typography type="body-sm" className="py-6 text-center text-default-500">
                No items in this storage unit.
              </Typography>
            ) : (
              <div className="divide-y divide-divider">
                {pagedContents.map((item) => (
                  <div key={item.id} data-testid={`content-item-${item.id}`} className="flex items-center gap-3 py-2.5">
                    <Image
                      src={item.images?.photo_url || getPlaceholderImage()}
                      alt={item.short_name ?? item.id}
                      width={38}
                      height={38}
                      radius="sm"
                      className="h-[38px] w-[38px] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <Typography type="body-sm" as="div" className="truncate font-medium text-foreground">{item.short_name ?? item.id}</Typography>
                      <Typography type="body-xs" as="div" className="truncate font-mono text-default-500">{item.id}</Typography>
                    </div>
                    {isSelf && item.status && <StatusChip value={item.status} colorMap={ITEM_STATUS_COLORS} />}
                    {canWrite && !isSelf && (
                      <Button
                        isIconOnly
                        size="sm"
                        variant="light"
                        color="danger"
                        aria-label={`Remove ${item.short_name ?? item.id}`}
                        isDisabled={removeItemsDisabled}
                        data-testid={`remove-item-${item.id}`}
                        onPress={() => setConfirm({ type: 'remove', itemId: item.id })}
                      >
                        <X size={16} />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {contentsPages > 1 && (
              <div className="flex items-center justify-between gap-2 pt-3">
                <Typography type="body-xs" as="span" className="text-default-500">
                  {(currentPage - 1) * CONTENTS_PAGE_SIZE + 1}–{Math.min(currentPage * CONTENTS_PAGE_SIZE, contents.length)} of {contents.length}
                </Typography>
                <Pagination size="sm" showControls total={contentsPages} page={currentPage} onChange={setContentsPage} aria-label="Contents pages" data-testid="contents-pagination" />
              </div>
            )}
          </SectionCard>
        )}

        <SectionCard id="photos" title="Photos">
          <div className="pt-2">
            <PhotoGallery
              context="storage"
              entityId={unit.id}
              season={String(unit.season ?? 'shared')}
              photoType="storage"
              maxPhotos={2}
            />
          </div>
        </SectionCard>

        <div data-testid="label-card">
          <SectionCard
            id="label"
            title="Label"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="flat" startContent={<RotateCw size={16} />} onPress={() => setTurn(nextTurn(turn))} data-testid="rotate-label" aria-label={`Rotate label preview, now ${TURN_LABEL[turn]}`}>
                  Rotate
                </Button>
                <Button size="sm" color="primary" startContent={<Printer size={16} />} onPress={() => navigate('/storage/labels')} data-testid="open-print-sheet">
                  Open label sheet
                </Button>
              </div>
            }
          >
            <div className="flex flex-col gap-2 pt-2">
              <div className="flex flex-wrap items-end gap-6">
                {turn === 'wide' ? (
                  <LabelPreview caption={TURN_LABEL.wide} w={LABEL_W_IN} h={LABEL_H_IN} scale={0.6}>
                    <LabelTemplate unit={unit} contents={labelContents} inset={0.125} />
                  </LabelPreview>
                ) : (
                  // Tall is laid out 4x6 then turned onto the 6x4 card; undo that turn here so it reads upright.
                  <LabelPreview
                    caption={TURN_LABEL[turn]}
                    w={LABEL_H_IN}
                    h={LABEL_W_IN}
                    scale={0.6}
                    transform={turn === 'tall-cw' ? `translateY(${LABEL_W_IN * 0.6}in) rotate(-90deg) scale(0.6)` : `translateX(${LABEL_H_IN * 0.6}in) rotate(90deg) scale(0.6)`}
                  >
                    <LabelTemplate unit={unit} contents={labelContents} inset={0.125} {...turnProps(turn)} />
                  </LabelPreview>
                )}
                <LabelPreview caption="Lid (1.75×0.5)" w={LID_W_IN} h={LID_H_IN} scale={1.5}>
                  <LidLabelTemplate unit={unit} inset={0} />
                </LabelPreview>
              </div>
              <Typography type="body-xs" className="text-default-500">
                Build and print label sheets from the Labels page.
              </Typography>
            </div>
          </SectionCard>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirm === 'delete'}
        title="Delete storage unit?"
        body={<p>Delete <strong>{unit.short_name}</strong>? This cannot be undone.</p>}
        confirmLabel="Delete"
        confirmTestId="confirm-delete"
        isDestructive
        isLoading={busy}
        onConfirm={doDelete}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        isOpen={confirm === 'markPacked'}
        title="Mark as Packed"
        body={<p>Mark <strong>{unit.short_name}</strong> as <strong>Packed</strong>? You can then mark it Stored to make it available for deployment staging.</p>}
        confirmLabel="Mark as Packed"
        confirmTestId="confirm-mark-packed"
        confirmColor="secondary"
        isLoading={busy}
        onConfirm={doMarkPacked}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        isOpen={confirm === 'store'}
        title="Mark as Stored"
        body={<p>Move <strong>{unit.short_name}</strong> to <strong>Stored</strong>? It will then be available in the deployment staging area.</p>}
        confirmLabel="Mark as Stored"
        confirmTestId="confirm-mark-stored"
        confirmColor="primary"
        isLoading={busy}
        onConfirm={doStore}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        isOpen={typeof confirm === 'object' && confirm?.type === 'remove'}
        title="Remove item?"
        body={<p>Remove this item from <strong>{unit.short_name}</strong>? Its status will update to reflect what's left — Partial if other items remain, or Empty if this was the last one.</p>}
        confirmLabel="Remove"
        confirmTestId="confirm-remove-item"
        isDestructive
        isLoading={busy}
        onConfirm={() => typeof confirm === 'object' && confirm?.type === 'remove' && doRemove(confirm.itemId)}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
