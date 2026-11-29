// ItemsCards — grid of item cards (#332)
import { Card, CardBody, CardFooter, Button, Chip } from '@heroui/react';
import { Eye, Pencil, Trash2, Wrench, Sparkles, Lightbulb, Plug, Package, type LucideIcon } from 'lucide-react';
import { EmptyState, useToast, Typography, ConfirmDialog, SpookyImage, SeasonChip, StatusChip, photoUrls, type ChipColor } from '@spookydecs/ui';
import { type Item } from '../api/types';
import { useState } from 'react';

interface Props {
  items: Item[];
  onView: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
  canWrite: boolean;
  canDelete: boolean;
}

const CLASS_ICONS: Record<string, LucideIcon> = {
  Decoration: Sparkles,
  Light: Lightbulb,
  Accessory: Plug,
};

const STATUS_COLORS: Record<string, ChipColor> = {
  Ready: 'success',
  Packed: 'default',
  Staged: 'warning',
  PreDeployment: 'primary',
  Deployed: 'primary',
  TearDown: 'warning',
  Retired: 'danger',
};

export function ItemsCards({ items, onView, onEdit, onDelete, canWrite, canDelete }: Props) {
  const toast = useToast();
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);

  if (!items.length) {
    return <EmptyState title="No Items" message="No items match your filters." />;
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await onDelete(deleteTarget.id);
    } catch (e: any) {
      toast.showError(e?.message ?? 'Delete failed.');
    } finally {
      setBusy(false);
      setDeleteTarget(null);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {items.map((item) => {
          const photo = item.images?.cloudfront_url;
          const ClassIcon = CLASS_ICONS[item.class] ?? Package;

          return (
            <Card
              key={item.id}
              isPressable
              onPress={() => onView(item.id)}
              className="cursor-pointer"
            >
              <CardBody className="p-0">
                <div className="flex items-start gap-3 p-4">
                  {photo ? (
                    <SpookyImage {...photoUrls(item.images)} alt={item.short_name} ratio="1/1" fit="cover" className="w-16 h-16 rounded-lg flex-shrink-0" />
                  ) : (
                    <div className="w-16 h-16 rounded-lg bg-default-100 flex items-center justify-center text-default-500 flex-shrink-0">
                      <ClassIcon size={28} aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <Typography type="h6" as="div" className="truncate text-foreground">{item.short_name}</Typography>
                      {item.maintenance?.repair_data?.needs_repair && item.operational_status !== false && (
                        <Wrench size={14} className="flex-none text-warning" aria-label="Needs repair" />
                      )}
                    </div>
                    <Typography type="body-xs" as="div" className="truncate font-mono text-default-500">{item.id}</Typography>
                    <Typography type="body-xs" as="div" className="text-foreground-500">{item.class_type}</Typography>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <StatusChip value={item.status} colorMap={STATUS_COLORS} />
                      <SeasonChip value={item.season} />
                      {item.operational_status === false && (
                        <Chip size="sm" variant="flat" color="danger">Non-Operational</Chip>
                      )}
                    </div>
                  </div>
                </div>
              </CardBody>
              {(canWrite || canDelete) && (
                <CardFooter className="pt-0 gap-2 justify-end">
                  <Button size="sm" variant="flat" startContent={<Eye size={14} />} onPress={(e) => { (e as any).stopPropagation?.(); onView(item.id); }}>
                    View
                  </Button>
                  {canWrite && (
                    <Button size="sm" variant="flat" startContent={<Pencil size={14} />} onPress={(e) => { (e as any).stopPropagation?.(); onEdit(item.id); }}>
                      Edit
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      size="sm"
                      variant="flat"
                      color="danger"
                      startContent={<Trash2 size={14} />}
                      onPress={(e) => { (e as any).stopPropagation?.(); setDeleteTarget(item); }}
                    >
                      Delete
                    </Button>
                  )}
                </CardFooter>
              )}
            </Card>
          );
        })}
      </div>
      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete Item"
        body={`Delete "${deleteTarget?.short_name}"? This cannot be undone.`}
        confirmLabel="Delete"
        isDestructive
        isLoading={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
