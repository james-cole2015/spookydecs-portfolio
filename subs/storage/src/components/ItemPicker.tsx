import { Input } from '@heroui/react';
import { Check, Sparkles, Lightbulb, Plug, Package, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SeasonChip, SpookyImage, Typography, photoUrls } from '@spookydecs/ui';
import type { ItemRecord } from '../api/storageApi';

const CLASS_ICONS: Record<string, LucideIcon> = { Decoration: Sparkles, Light: Lightbulb, Accessory: Plug };

/**
 * Multi-select list of items with a search box (#747): selectable rows with a thumbnail
 * (photo, else a class icon), mono ID and season chip. The whole row toggles; selected
 * rows use the blue soft state with a check. Rows keep `data-testid="item-picker-<id>"`.
 */
export function ItemPicker({
  items,
  selected,
  onToggle,
}: {
  items: ItemRecord[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const term = search.toLowerCase().trim();
    if (!term) return items;
    return items.filter(
      (i) =>
        i.id.toLowerCase().includes(term) ||
        String((i.short_name as string) ?? '').toLowerCase().includes(term),
    );
  }, [items, search]);

  return (
    <div className="flex flex-col gap-3">
      <Input
        size="sm"
        variant="bordered"
        placeholder="Search items…"
        value={search}
        onValueChange={setSearch}
        isClearable
        onClear={() => setSearch('')}
      />
      {filtered.length === 0 ? (
        <Typography type="body-sm" className="py-6 text-center text-default-500">No items available.</Typography>
      ) : (
        <div className="grid max-h-[420px] grid-cols-1 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
          {filtered.map((item) => {
            const on = selected.has(item.id);
            const images = item.images as Record<string, string> | undefined;
            const photo = images?.cloudfront_url || images?.thumb_cloudfront_url;
            const Icon = CLASS_ICONS[String(item.class ?? '')] ?? Package;
            const name = (item.short_name as string) ?? item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={on}
                data-testid={`item-picker-${item.id}`}
                onClick={() => onToggle(item.id)}
                className={`flex w-full items-center gap-3 rounded-large border px-3 py-2.5 text-left transition-colors ${
                  on ? 'border-primary bg-primary/10' : 'border-divider bg-content1 hover:bg-content2'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid h-[18px] w-[18px] flex-none place-items-center rounded-[5px] border ${
                    on ? 'border-primary bg-primary text-primary-foreground' : 'border-default-300 text-transparent'
                  }`}
                >
                  <Check size={12} />
                </span>
                {photo ? (
                  <SpookyImage {...photoUrls(images as any)} alt={name} ratio="1/1" fit="cover" className="h-[38px] w-[38px] flex-none rounded-medium" />
                ) : (
                  <span className="grid h-[38px] w-[38px] flex-none place-items-center rounded-medium bg-default-100 text-default-500">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <Typography type="body-sm" as="span" className="block truncate font-medium text-foreground">{name}</Typography>
                  <Typography type="body-xs" as="span" className="block truncate font-mono text-default-500">{item.id}</Typography>
                </span>
                {item.season ? <SeasonChip value={String(item.season)} /> : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
