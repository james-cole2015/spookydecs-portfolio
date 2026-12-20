// Items sub configuration — typed port of item-config.js (#332)
import { Sparkles, Lightbulb, Plug, type LucideIcon } from 'lucide-react';
import type { ChipColor, FilterOption } from '@spookydecs/ui';
import type { Item, OverdueSummaryRecord, OverdueSummaryResponse } from '../api/types';

export const CLASS_HIERARCHY: Record<string, { types: string[]; icon: string }> = {
  Decoration: { types: ['Inflatable', 'Animatronic', 'Static Prop'], icon: '🎃' },
  Light:      { types: ['String Light', 'Spot Light'], icon: '💡' },
  Accessory:  { types: ['Cord', 'Plug'], icon: '🔌' },
};

// In-app route for an item. Ids from batch builds contain '#', which navigate() would otherwise
// treat as a URL fragment and truncate the path (#687).
export const itemPath = (id: string, suffix = '') => `/${encodeURIComponent(id)}${suffix}`;

export const ALLOWED_CLASSES = ['Decoration', 'Light', 'Accessory'] as const;
export type ItemClass = typeof ALLOWED_CLASSES[number];

export const SEASONS = [
  { value: 'Halloween', label: 'Halloween', icon: '🎃' },
  { value: 'Christmas', label: 'Christmas', icon: '🎄' },
  { value: 'Shared',    label: 'Shared',    icon: '🔄' },
] as const;

// Canonical item lifecycle (see items.md §6A — #280):
// Ready → Packed → Staged → PreDeployment → Deployed → TearDown → (repack) → Packed
// Ready/Packed are the items-owned states; the rest are set by the deployments flow.
export const ITEM_STATUS = [
  { value: 'Ready',         label: 'Ready',          color: '#16a34a' },
  { value: 'Packed',        label: 'Packed',         color: '#6b7280' },
  { value: 'Staged',        label: 'Staged',         color: '#f59e0b' },
  { value: 'PreDeployment', label: 'Pre-Deployment', color: '#0ea5e9' },
  { value: 'Deployed',      label: 'Deployed',       color: '#3b82f6' },
  { value: 'TearDown',      label: 'Tear Down',      color: '#f97316' },
  { value: 'Retired',       label: 'Retired',        color: '#ef4444' },
] as const;

// Retirement (#706) — mirrors shared/layers/item_retirement.py. beyond_repair presets disposal to trash.
export const RETIRE_REASONS = [
  { value: 'beyond_repair', label: 'Beyond repair' },
  { value: 'sold',          label: 'Sold' },
  { value: 'donated',       label: 'Donated' },
  { value: 'lost',          label: 'Lost' },
  { value: 'other',         label: 'Other' },
] as const;
export const DISPOSAL_METHODS = [
  { value: 'trash',   label: 'Trash' },
  { value: 'donate',  label: 'Donate' },
  { value: 'salvage', label: 'Salvage' },
] as const;
export const DEFAULT_DISPOSAL: Record<string, string> = { beyond_repair: 'trash' };

export function labelFor(list: ReadonlyArray<{ value: string; label: string }>, value?: string): string {
  return list.find((o) => o.value === value)?.label ?? value ?? '—';
}

// Pack mode — a 3-way choice over storage_data's two independent booleans
// (packable, single_packed). Tote-packed is the create default (#619).
export const PACK_MODES = [
  { value: 'tote',     label: 'Tote-packed' },
  { value: 'single',   label: 'Single-packed' },
  { value: 'oversized', label: 'Large & Oversized' },
] as const;
export type PackMode = typeof PACK_MODES[number]['value'];

// Locations a Single-packed item's Self storage unit can be created in (#637).
// Mirrors VALID_LOCATIONS in the storage + items Lambdas and
// subs/ideas/src/config/packMode.ts's STORAGE_LOCATIONS.
export const STORAGE_LOCATIONS = ['Shed', 'Attic', 'Crawl Space', 'Other'] as const;

export function packModeToStorageFlags(mode: string): { packable: boolean; single_packed: boolean } {
  if (mode === 'oversized') return { packable: false, single_packed: false };
  if (mode === 'single')    return { packable: true, single_packed: true };
  return { packable: true, single_packed: false }; // 'tote' / default
}

export function storageFlagsToPackMode(packable?: boolean, singlePacked?: boolean): PackMode {
  if (packable === false) return 'oversized';
  if (singlePacked) return 'single';
  return 'tote';
}

// Fields per class_type — verbatim from item-config.js.
// `required` must be a superset of what validate_item() in the items Lambda
// (handlers/items/validators.py) requires, or users hit a raw 400 on save (#647).
export const CLASS_TYPE_ATTRIBUTES: Record<string, { fields: string[]; required: string[] }> = {
  Inflatable:    { fields: ['height_length', 'stakes', 'tethers', 'adapter', 'power_inlet'], required: ['height_length', 'stakes', 'tethers'] },
  Animatronic:   { fields: ['height_length', 'stakes', 'tethers', 'adapter', 'power_inlet'], required: ['height_length', 'stakes', 'tethers'] },
  'Static Prop': { fields: ['height_length', 'stakes', 'tethers', 'power_inlet'],            required: ['stakes', 'tethers'] },
  'String Light':{ fields: ['color', 'bulb_type', 'length', 'power_inlet'],                  required: ['color', 'bulb_type', 'length'] },
  'Spot Light':  { fields: ['color', 'bulb_type', 'power_inlet'],                            required: ['color', 'bulb_type'] },
  Cord:          { fields: ['length', 'male_ends', 'female_ends', 'watts', 'amps'],          required: ['length', 'male_ends', 'female_ends'] },
  Plug:          { fields: ['length', 'male_ends', 'female_ends', 'power_inlet'],            required: ['length', 'male_ends', 'female_ends'] },
  Timer:         { fields: ['male_ends', 'female_ends', 'power_inlet'],                      required: [] },
  Controller:    { fields: ['male_ends', 'female_ends', 'power_inlet'],                      required: [] },
  Tote:          { fields: [], required: [] },
  Box:           { fields: [], required: [] },
  Bin:           { fields: [], required: [] },
};

export interface FieldMeta {
  label: string;
  type: 'text' | 'number' | 'checkbox';
  suffix?: string;
  placeholder?: string;
}

export const FIELD_METADATA: Record<string, FieldMeta> = {
  height_length: { label: 'Height/Length', type: 'text',     suffix: 'ft', placeholder: '6.5' },
  stakes:        { label: 'Stakes',        type: 'number',                  placeholder: '2' },
  tethers:       { label: 'Tethers',       type: 'number',                  placeholder: '4' },
  adapter:       { label: 'Adapter',       type: 'text',                    placeholder: 'Type of adapter' },
  power_inlet:   { label: 'Power Required',type: 'checkbox' },
  color:         { label: 'Color',         type: 'text',                    placeholder: 'Multi, White, Blue' },
  bulb_type:     { label: 'Bulb Type',     type: 'text',                    placeholder: 'LED, Incandescent' },
  length:        { label: 'Length',        type: 'text',     suffix: 'ft', placeholder: '25' },
  male_ends:     { label: 'Male Ends',     type: 'number',                  placeholder: '1' },
  female_ends:   { label: 'Female Ends',   type: 'number',                  placeholder: '3' },
  watts:         { label: 'Watts',         type: 'text',                    placeholder: '1800' },
  amps:          { label: 'Amps',          type: 'text',                    placeholder: '15' },
};

// ── List-view filters ──────────────────────────────────────────────────────
// State + option config for the shared @spookydecs/ui FilterBar (#429). `class_type`
// is a class-dependent select — its options come from CLASS_HIERARCHY[class].types,
// so ListPage renders it conditionally and builds its options at render time
// rather than from a static FILTER_OPTIONS entry.

export interface Filters {
  search: string;
  season: string;
  class: string;
  class_type: string;
  status: string;
  maintenance: string;
  // Assignable to the shared FilterBar's Record<string,string> filter shape.
  [key: string]: string;
}

export const FILTER_KEYS = ['search', 'season', 'class', 'class_type', 'status', 'maintenance'] as const;

/** Select keys rendered in the bar, in order (first option per key is its "All" sentinel). */
export const FILTER_SELECT_KEYS = ['status', 'season', 'class', 'maintenance'];

export const FILTER_LABELS: Record<string, string> = {
  status: 'Status',
  season: 'Season',
  class: 'Class',
  class_type: 'Type',
  maintenance: 'Maintenance',
};

export const FILTER_OPTIONS: Record<string, FilterOption[]> = {
  status: [{ value: '', label: 'All Statuses' }, ...ITEM_STATUS.map((s) => ({ value: s.value, label: s.label }))],
  season: [{ value: '', label: 'All Seasons' }, ...SEASONS.map((s) => ({ value: s.value, label: s.label, icon: s.icon }))],
  class: [
    { value: '', label: 'All Classes' },
    ...Object.keys(CLASS_HIERARCHY).map((c) => ({ value: c, label: c, icon: CLASS_HIERARCHY[c].icon })),
  ],
  maintenance: [
    { value: '', label: 'All' },
    { value: 'needs_repair', label: 'Needs Repair' },
    { value: 'non_operational', label: 'Non-Operational' },
    { value: 'overdue', label: 'Overdue' },
  ],
};

export function readFilters(params: URLSearchParams): Filters {
  return {
    search:      params.get('search')      ?? '',
    season:      params.get('season')      ?? '',
    class:       params.get('class')       ?? '',
    class_type:  params.get('class_type')  ?? '',
    status:      params.get('status')      ?? '',
    maintenance: params.get('maintenance') ?? '',
  };
}

export function getClassIcon(cls: string): string {
  return CLASS_HIERARCHY[cls]?.icon ?? '📦';
}

export function getSeasonIcon(season: string): string {
  return SEASONS.find((s) => s.value === season)?.icon ?? '🔄';
}

export function getPlaceholderIcon(cls: string, season: string): string {
  return cls === 'Decoration' ? getSeasonIcon(season) : getClassIcon(cls);
}

export function getStatusColor(status: string): string {
  return ITEM_STATUS.find((s) => s.value === status)?.color ?? '#6b7280';
}

export const TYPE_ICONS: Record<string, string> = {
  Inflatable:    '🎈',
  Animatronic:   '🤖',
  'Static Prop': '🗿',
  'String Light':'💡',
  'Spot Light':  '🔦',
  Cord:          '➰',
  Plug:          '🔌',
  Timer:         '⏱️',
  Controller:    '🎮',
  Tote:          '📦',
  Box:           '📫',
  Bin:           '🗑️',
};

// Lucide class icons (list cards + detail summary) — replaces emoji placeholders (#742/#743).
export const CLASS_ICONS: Record<string, LucideIcon> = {
  Decoration: Sparkles,
  Light: Lightbulb,
  Accessory: Plug,
};

// Item lifecycle status → semantic chip color (design.md §5).
export const STATUS_CHIP_COLORS: Record<string, ChipColor> = {
  Ready: 'success',
  Packed: 'default',
  Staged: 'warning',
  PreDeployment: 'primary',
  Deployed: 'primary',
  TearDown: 'warning',
  Retired: 'danger',
};

// ── Overdue maintenance (#843/#875, contracts C1/C5) ───────────────────────
// Driven by the maintenance overdue summary (summary.items.by_item keyed by item id), not by
// anything stored on the item. A null summary (fetch failed) means no overdue UI. Retired
// items never show it.

export interface OverdueSummary {
  overdue: true;
  count: number;
  /** bucket label of the oldest overdue record */
  oldestBucket: string;
  oldestBucketEnd: string;
  /** records sorted oldest bucket_end first (records with no bucket_end last) */
  entries: OverdueSummaryRecord[];
}

export function getOverdueSummary(
  item: Pick<Item, 'status'> & { id?: string },
  summary: OverdueSummaryResponse | null | undefined,
): OverdueSummary | null {
  if (item.status === 'Retired' || !item.id) return null;
  const by = summary?.items?.by_item?.[item.id];
  if (!by || !by.records || by.records.length === 0) return null;
  const sorted = [...by.records].sort((a, b) => {
    if (!a.bucket_end && !b.bucket_end) return 0;
    if (!a.bucket_end) return 1;
    if (!b.bucket_end) return -1;
    return a.bucket_end < b.bucket_end ? -1 : a.bucket_end > b.bucket_end ? 1 : 0;
  });
  const oldest = sorted[0];
  return {
    overdue: true,
    count: by.count ?? sorted.length,
    oldestBucket: by.oldest_bucket ?? oldest.bucket ?? '',
    oldestBucketEnd: by.oldest_bucket_end ?? oldest.bucket_end ?? '',
    entries: sorted,
  };
}

/** Chip text: "Overdue" for one record, "N Overdue" for several. */
export function overdueChipLabel(count: number): string {
  return count > 1 ? `${count} Overdue` : 'Overdue';
}

/** Whole days between bucket_end (ISO date) and today; 0 if unparseable or in the future. */
export function daysOverdue(bucketEnd: string | undefined, today: Date = new Date()): number {
  if (!bucketEnd) return 0;
  const end = Date.parse(bucketEnd.length === 10 ? `${bucketEnd}T00:00:00Z` : bucketEnd);
  if (Number.isNaN(end)) return 0;
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(0, Math.floor((t - end) / 86400000));
}

/** Items (not records) with at least one overdue record: the landing tile count (C5). */
export function countOverdueItems(
  items: (Pick<Item, 'status'> & { id?: string })[],
  summary: OverdueSummaryResponse | null | undefined,
): number {
  return items.filter((i) => getOverdueSummary(i, summary) !== null).length;
}
