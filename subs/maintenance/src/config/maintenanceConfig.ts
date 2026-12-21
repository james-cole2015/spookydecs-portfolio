// Maintenance sub — domain types, display helpers, and schedule logic.
// Ported from the vanilla js/utils/{formatters,helpers,scheduleHelpers}.js. The
// formatters that previously returned HTML pill strings now return { label, color }
// so callers can render a HeroUI <Chip>; the underlying value/label/color maps are
// preserved verbatim. Schedule date math is ported logic-for-logic.

import type { ChipProps } from '@heroui/react';

export type ChipColor = NonNullable<ChipProps['color']>;

// ============================================
// DOMAIN TYPES
// ============================================

export type RecordType = 'repair' | 'maintenance' | 'inspection';
export type RecordStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
export type Criticality = 'low' | 'medium' | 'high' | 'critical' | null;
export type Season = 'Halloween' | 'Christmas' | 'Shared';
export type Frequency = 'annual' | 'seasonal' | 'pre_season' | 'post_season';
export type ScheduleStatus = 'upcoming' | 'due' | 'overdue' | 'completed_pending_next';

/** Read-time overdue info computed by the maintenance API (C1). Never recompute client-side. */
export interface OverdueInfo {
  days_overdue: number;
  bucket?: string;
  bucket_end?: string;
  grace_days?: number;
  criticality?: Criticality;
}

export interface MaintenanceRecord {
  record_id: string;
  item_id: string;
  record_type: RecordType;
  status: RecordStatus;
  title?: string;
  description?: string;
  criticality?: Criticality;
  overdue?: OverdueInfo | null;
  category?: string;
  total_cost?: number;
  estimated_cost?: number;
  date_scheduled?: string;
  date_performed?: string;
  created_at?: string;
  updated_at?: string;
  completed_at?: string;
  performed_by?: string;
  materials_used?: Material[];
  cost_record_ids?: string[];
  attachments?: Record<string, Array<{ photo_id: string; photo_type?: string }>>;
  schedule_id?: string;
  schedule_title?: string;
  occurrence_number?: number;
  notes?: string;
  inspection_result?: string;
  [key: string]: unknown;
}

export interface Material {
  item?: string;
  quantity?: string | number;
  unit?: string;
  [key: string]: unknown;
}

export interface Item {
  item_id?: string;
  id?: string;
  name?: string;
  short_name?: string;
  season?: string;
  class_type?: string;
  status?: string;
  enabled?: boolean;
  primary_photo_id?: string;
  [key: string]: unknown;
}

export interface ScheduleTemplate {
  schedule_id: string;
  class_type?: string;
  record_type?: RecordType;
  category?: string;
  short_name?: string;
  title?: string;
  description?: string;
  frequency?: Frequency;
  season?: Season;
  item_id?: string;
  enabled?: boolean;
  is_default?: boolean;
  status?: ScheduleStatus;
  next_due_date?: string;
  estimated_cost?: number;
  estimated_duration_minutes?: number;
  days_before_reminder?: number;
  [key: string]: unknown;
}

export interface Photo {
  photo_id?: string;
  id?: string;
  url?: string;
  thumbnail_url?: string;
  [key: string]: unknown;
}

export interface ItemCosts {
  costs: Array<Record<string, unknown>>;
  summary?: Record<string, unknown>;
  count?: number;
}

export interface Option {
  value: string;
  label: string;
}

// ============================================
// DISPLAY MAPS (value → { label, color }) for HeroUI <Chip>
// ============================================

export function getStatusChip(status?: string): { label: string; color: ChipColor } {
  const map: Record<string, { label: string; color: ChipColor }> = {
    scheduled: { label: 'Scheduled', color: 'primary' },
    in_progress: { label: 'In Progress', color: 'warning' },
    completed: { label: 'Completed', color: 'success' },
    cancelled: { label: 'Cancelled', color: 'danger' },
  };
  return map[status ?? ''] ?? { label: status ?? 'Unknown', color: 'default' };
}

/** Overdue chip (C5a). Returns null when the record is not overdue. */
export function getOverdueChip(overdue?: OverdueInfo | null): { label: string; color: ChipColor } | null {
  if (!overdue) return null;
  const n = overdue.days_overdue;
  return { label: `Overdue (${n} ${n === 1 ? 'day' : 'days'})`, color: 'danger' };
}

export function getCriticalityChip(criticality?: string | null): { label: string; color: ChipColor } {
  if (!criticality || criticality === 'null') return { label: 'None', color: 'default' };
  const map: Record<string, { label: string; color: ChipColor }> = {
    low: { label: 'Low', color: 'success' },
    medium: { label: 'Medium', color: 'warning' },
    high: { label: 'High', color: 'danger' },
    critical: { label: 'Critical', color: 'danger' },
  };
  return map[criticality] ?? { label: criticality, color: 'default' };
}

export function getRecordTypeChip(type?: string): { label: string; color: ChipColor } {
  const map: Record<string, { label: string; color: ChipColor }> = {
    repair: { label: 'Repair', color: 'danger' },
    maintenance: { label: 'Maintenance', color: 'primary' },
    inspection: { label: 'Inspection', color: 'secondary' },
  };
  return map[type ?? ''] ?? { label: type ?? 'Unknown', color: 'default' };
}

export function getScheduleStatusChip(status?: string): { label: string; color: ChipColor } {
  const map: Record<string, { label: string; color: ChipColor }> = {
    upcoming: { label: 'Upcoming', color: 'primary' },
    due: { label: 'Due Soon', color: 'warning' },
    overdue: { label: 'Overdue', color: 'danger' },
    completed_pending_next: { label: 'Completed', color: 'success' },
  };
  return map[status ?? ''] ?? { label: status ?? 'Unknown', color: 'default' };
}

export function formatRecordType(type?: string): string {
  const labels: Record<string, string> = {
    repair: 'Repair',
    maintenance: 'Maintenance',
    inspection: 'Inspection',
  };
  return labels[type ?? ''] ?? (type ?? '');
}

// ============================================
// VALUE FORMATTERS (ported from formatters.js)
// ============================================

export function formatDate(isoString?: string): string {
  if (!isoString) return 'N/A';
  try {
    return new Date(isoString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Invalid Date';
  }
}

export function formatDateTime(isoString?: string): string {
  if (!isoString) return 'N/A';
  try {
    return new Date(isoString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Invalid Date';
  }
}

/**
 * Format a date_scheduled value: a season bucket string ("2026 Halloween"), shown as-is.
 * Legacy ISO values no longer exist (#877); empty reads "Not scheduled".
 */
export function formatScheduledDate(value?: string): string {
  if (!value) return 'Not scheduled';
  return value;
}

export function formatCurrency(amount?: number | null): string {
  if (amount === null || amount === undefined) return '$0.00';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

export function formatRelativeTime(isoString?: string): string {
  if (!isoString) return 'N/A';
  try {
    const date = new Date(isoString);
    const diffMs = Date.now() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
    return `${Math.floor(diffDays / 365)} years ago`;
  } catch {
    return 'N/A';
  }
}

export function formatOccurrence(occurrenceNumber?: number): string {
  if (!occurrenceNumber) return '';
  return `#${occurrenceNumber}`;
}

// ============================================
// SCHEDULE HELPERS (ported from scheduleHelpers.js)
// ============================================

export function normalizeSeason(season: string | null | undefined): string | null {
  const map: Record<string, string> = { halloween: 'Halloween', christmas: 'Christmas', shared: 'Shared' };
  return season ? (map[season.trim().toLowerCase()] ?? null) : null;
}

export function getSeasonalDueDate(season: string | null, year: number, isInspection: boolean): Date {
  switch (normalizeSeason(season)) {
    case 'Halloween':
      return isInspection ? new Date(year, 9, 15) : new Date(year, 7, 1);
    case 'Christmas':
      return isInspection ? new Date(year, 11, 15) : new Date(year, 4, 1);
    default:
      return new Date(year, 3, 1);
  }
}

export function adjustToWorkWindow(date: Date): Date {
  const year = date.getFullYear();
  const workStart = new Date(year, 3, 1); // April 1
  const workEnd = new Date(year, 8, 30); // Sept 30
  if (date < workStart) return workStart;
  if (date > workEnd) return new Date(year + 1, 3, 1);
  return date;
}

/** Task types that may be done in-season; mirrors INSPECTION_TASK_TYPES in lambdas maint_dates.py. */
export const INSPECTION_TASK_TYPES = [
  'inspection',
  'fabric_check',
  'electrical_check',
  'mechanical_check',
  'exterior_inspection',
  'paint_inspection',
];

/** Calendar month arithmetic with the day clamped to the target month's length (no Feb 29 / Jan 31 overflow). */
export function addMonths(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1, date.getHours(), date.getMinutes(), date.getSeconds());
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return target;
}

/**
 * Mirror of maint_dates.next_due (lambdas shared layer, #837). Held in step by the
 * shared parity fixture tests/unit/fixtures/maint_dates_parity.json — change both together.
 * `today` is injectable for deterministic tests.
 */
export function calculateNextDueDate(
  frequency: Frequency | string,
  fromDate: Date | string,
  season: string | null = null,
  taskType: string = 'maintenance',
  today: Date = new Date(),
): Date {
  const date = new Date(fromDate);
  const isInspection = INSPECTION_TASK_TYPES.includes((taskType ?? '').trim().toLowerCase());
  const roll = (make: (year: number) => Date): Date => {
    const result = make(date.getFullYear());
    return result < today || result <= date ? make(date.getFullYear() + 1) : result;
  };

  let nextDate: Date;
  switch (frequency) {
    case 'seasonal':
      nextDate = roll((y) => getSeasonalDueDate(season, y, isInspection));
      break;
    case 'pre_season':
      nextDate = roll((y) => getSeasonalDueDate(season, y, false));
      break;
    case 'post_season':
      nextDate = roll((y) => new Date(y, 3, 1));
      break;
    default: // annual and unknown frequencies (incl. legacy monthly/quarterly, dropped in #862)
      nextDate = addMonths(date, 12);
  }

  if (!isInspection && frequency !== 'seasonal') nextDate = adjustToWorkWindow(nextDate);
  return nextDate;
}

export function getDaysUntilDue(dueDate: Date | string): number {
  const due = new Date(dueDate);
  const diffTime = due.getTime() - Date.now();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

export function getStatusFromDueDate(dueDate: Date | string, reminderDays = 7): ScheduleStatus {
  const daysUntil = getDaysUntilDue(dueDate);
  if (daysUntil < 0) return 'overdue';
  if (daysUntil <= reminderDays) return 'due';
  return 'upcoming';
}

export function formatFrequency(frequency?: string, season: string | null = null): string {
  const map: Record<string, string> = {
    annual: 'Annual',
    seasonal: season ? `Seasonal (${season})` : 'Seasonal',
    // Legacy (dropped in #862): kept so existing templates still render a readable label.
    quarterly: 'Quarterly',
    monthly: 'Monthly',
    pre_season: season ? `Pre-Season (${season})` : 'Pre-Season',
    post_season: 'Post-Season',
  };
  return map[frequency ?? ''] ?? (frequency ?? '');
}

export function getCategoryLabel(category?: string): string {
  const map: Record<string, string> = {
    exterior_inspection: 'Exterior Inspection',
    mechanical_check: 'Mechanical Check',
    paint_inspection: 'Paint Inspection',
    cleaning: 'Cleaning',
    repaint: 'Repaint',
    lubrication: 'Lubrication',
    replacement: 'Replacement',
    repair: 'Repair',
    inspection: 'Inspection',
    battery_replacement: 'Battery Replacement',
    fabric_check: 'Fabric Check',
    electrical_check: 'Electrical Check',
    custom: 'Custom',
  };
  return map[category ?? ''] ?? (category ?? '');
}

// Backwards-compatible alias (vanilla getTaskTypeLabel delegated to getCategoryLabel).
export const getTaskTypeLabel = getCategoryLabel;

export function getTaskTypeIcon(taskTypeOrCategory?: string): string {
  const map: Record<string, string> = {
    inspection: '🔍',
    maintenance: '🔧',
    repair: '🔨',
    exterior_inspection: '🔍',
    mechanical_check: '⚙️',
    paint_inspection: '🎨',
    cleaning: '🧹',
    repaint: '🎨',
    lubrication: '🛢️',
    replacement: '🔄',
    battery_replacement: '🔋',
    fabric_check: '🧵',
    electrical_check: '⚡',
    custom: '🔧',
  };
  return map[taskTypeOrCategory ?? ''] ?? '📋';
}

export function formatDueDate(dueDate: Date | string, status?: string): string {
  const date = new Date(dueDate);
  const formatted = date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const daysUntil = getDaysUntilDue(dueDate);
  if (status === 'overdue') return `${formatted} (${Math.abs(daysUntil)} days overdue)`;
  if (status === 'due') return `${formatted} (${daysUntil} days)`;
  return formatted;
}

// ============================================
// SEASON BUCKETS
// ============================================
//
// A season bucket is a "{year} {type}" string (e.g. "2026 Halloween") stored on
// record.date_scheduled. The three types partition the calendar year into
// prep-aligned windows — the period during which that season's work is done, not
// the period the season is celebrated:
//
//   Off-Season  Jan 1 – Aug 31   (months 0–7)   — includes the Aug 1 Halloween prep date
//   Halloween   Sep 1 – Oct 31   (months 8–9)
//   Christmas   Nov 1 – Dec 31   (months 10–11)
//
// Note this deliberately differs from the workbench sub's getDefaultSeason()
// (Oct/Nov → Halloween, Dec/Jan → Christmas), which is a display default for a
// monitoring dashboard rather than a work-scheduling window.

/** Bucket type ordering within a year — also the display order. */
export const SEASON_TYPE_ORDER: Record<string, number> = {
  'Off-Season': 0,
  Halloween: 1,
  Christmas: 2,
};

/** The season bucket a given calendar date falls in. */
export function getBucketForDate(date: Date = new Date()): string {
  const month = date.getMonth();
  const type = month >= 10 ? 'Christmas' : month >= 8 ? 'Halloween' : 'Off-Season';
  return `${date.getFullYear()} ${type}`;
}

const BUCKET_RE = /^\d{4} (Off-Season|Halloween|Christmas)$/;

/**
 * Strict season-bucket check (#877), mirrors maint_dates.is_valid_bucket: the full string
 * must be "{YYYY} Off-Season|Halloween|Christmas", case-sensitive, no surrounding whitespace.
 * (JS `$` without the m flag matches only at end of input, so a trailing newline fails,
 * matching Python's \Z.)
 */
export function isValidBucket(value: unknown): value is string {
  return typeof value === 'string' && BUCKET_RE.test(value);
}

const BUCKET_TYPES = ['Off-Season', 'Halloween', 'Christmas'] as const;

function toLocalDate(date: Date | string): Date {
  if (typeof date !== 'string') return date;
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Mirror of maint_dates.next_off_season_bucket (#891): the Off-Season repairs wait for.
 * Jan-Aug -> this year's Off-Season (window already open); Sep-Dec -> next year's.
 * Held in step by the shared parity fixture — change both together.
 */
export function nextOffSeasonBucket(date: Date | string = new Date()): string {
  const d = toLocalDate(date);
  return `${d.getMonth() <= 7 ? d.getFullYear() : d.getFullYear() + 1} Off-Season`;
}

/**
 * Mirror of maint_dates.bucket_choices (#891): the date's own bucket followed by the next
 * `count - 1` buckets (Off-Season -> Halloween -> Christmas -> next year's Off-Season).
 */
export function bucketChoices(date: Date | string = new Date(), count = 4): string[] {
  const [yearStr, type] = getBucketForDate(toLocalDate(date)).split(' ');
  let year = Number(yearStr);
  let idx = BUCKET_TYPES.indexOf(type as (typeof BUCKET_TYPES)[number]);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${year} ${BUCKET_TYPES[idx]}`);
    idx += 1;
    if (idx === BUCKET_TYPES.length) {
      idx = 0;
      year += 1;
    }
  }
  return out;
}

/** The season bucket we are currently in, per today's calendar date. */
export function getCurrentBucket(): string {
  return getBucketForDate(new Date());
}

/**
 * Sortable rank for a season bucket, so buckets can be compared across years.
 * Returns null when the value is absent or can't be placed on the timeline —
 * callers should treat null as "not scheduled" rather than coercing it.
 * Only strict buckets (isValidBucket) are placeable; ISO or malformed values return null (#877).
 */
export function bucketRank(value?: string): number | null {
  if (!isValidBucket(value)) return null;
  const [yearPart, ...typeParts] = value.split(' ');
  const type = typeParts.join(' ');
  if (!(type in SEASON_TYPE_ORDER)) return null;
  return parseInt(yearPart, 10) * 3 + SEASON_TYPE_ORDER[type];
}

export type RecordClass = 'current' | 'upcoming' | 'completed' | 'unscheduled' | 'cancelled';

/**
 * Shared Current/Upcoming classifier (C3) used by /records and item detail.
 * Open work (scheduled | in_progress) is placed by its season bucket only, never by
 * status: a bucket at or before the current one is Current (this includes past-bucket
 * overdue and in-grace records); a later bucket is Upcoming (even if in_progress).
 * Open work whose date_scheduled can't be placed is 'unscheduled' (All tab only).
 */
export function classifyRecord(
  record: Pick<MaintenanceRecord, 'status' | 'date_scheduled'>,
  currentRank: number | null,
): RecordClass {
  if (record.status === 'completed') return 'completed';
  if (record.status === 'cancelled') return 'cancelled';
  const rank = bucketRank(record.date_scheduled);
  if (rank === null || currentRank === null) return 'unscheduled';
  return rank <= currentRank ? 'current' : 'upcoming';
}

/**
 * Ordered season bucket options: historical buckets (from existing records)
 * followed by the standard window of current year through current year + 2.
 */
export function generateSeasonBuckets(existingBuckets: string[] = []): string[] {
  const currentYear = new Date().getFullYear();
  const standardBuckets: string[] = [];

  for (let year = currentYear; year <= currentYear + 2; year++) {
    standardBuckets.push(`${year} Off-Season`, `${year} Halloween`, `${year} Christmas`);
  }

  const standardSet = new Set(standardBuckets);
  const historical = [...new Set(existingBuckets.filter((b) => b && !standardSet.has(b)))];

  historical.sort((a, b) => (bucketRank(a) ?? Infinity) - (bucketRank(b) ?? Infinity));

  return [...historical, ...standardBuckets];
}

export function getDefaultBucket(itemSeason?: string): string {
  const year = new Date().getFullYear();
  if (itemSeason === 'Halloween') return `${year} Halloween`;
  if (itemSeason === 'Christmas') return `${year} Christmas`;
  return `${year} Off-Season`;
}

export interface ScheduleValidation {
  valid: boolean;
  errors: string[];
}

export function validateScheduleData(data: Partial<ScheduleTemplate>): ScheduleValidation {
  const errors: string[] = [];
  if (!data.class_type) errors.push('Class type is required');
  if (!data.record_type) errors.push('Record type is required');
  if (!data.category || data.category === 'Uncategorized') errors.push('Category is required');
  if (!data.short_name) errors.push('Short name is required');
  if (!data.title) errors.push('Title is required');
  if (!data.frequency) errors.push('Frequency is required');
  if (data.frequency === 'seasonal' && !data.season) errors.push('Season is required for seasonal frequency');
  if (data.frequency === 'pre_season' && !data.season) errors.push('Season is required for pre-season frequency');
  if (data.estimated_cost != null && data.estimated_cost < 0) errors.push('Estimated cost cannot be negative');
  if (data.estimated_duration_minutes != null && data.estimated_duration_minutes < 0)
    errors.push('Estimated duration cannot be negative');
  if (data.days_before_reminder != null && data.days_before_reminder < 0)
    errors.push('Days before reminder cannot be negative');
  if (data.short_name && !/^[A-Z0-9_]+$/.test(data.short_name))
    errors.push('Short name must contain only uppercase letters, numbers, and underscores');
  return { valid: errors.length === 0, errors };
}

// ============================================
// OPTION LISTS (ported from scheduleHelpers.js)
// ============================================

export function getRecordTypeOptions(): Option[] {
  return [
    { value: 'inspection', label: 'Inspection' },
    { value: 'maintenance', label: 'Maintenance' },
    { value: 'repair', label: 'Repair' },
  ];
}

export function getCategoryOptions(recordType?: string): Option[] {
  const map: Record<string, Option[]> = {
    inspection: [
      { value: 'exterior_inspection', label: 'Exterior Inspection' },
      { value: 'mechanical_check', label: 'Mechanical Check' },
      { value: 'paint_inspection', label: 'Paint Inspection' },
    ],
    maintenance: [
      { value: 'cleaning', label: 'Cleaning' },
      { value: 'repaint', label: 'Repaint' },
      { value: 'lubrication', label: 'Lubrication' },
    ],
    repair: [
      { value: 'replacement', label: 'Replacement' },
      { value: 'repair', label: 'Repair' },
    ],
  };
  return map[recordType ?? ''] ?? [];
}

export function getFrequencyOptions(): Option[] {
  return [
    { value: 'annual', label: 'Annual' },
    { value: 'seasonal', label: 'Seasonal' },
    { value: 'pre_season', label: 'Pre-Season' },
    { value: 'post_season', label: 'Post-Season' },
  ];
}

export function getSeasonOptions(): Option[] {
  return [
    { value: 'Halloween', label: 'Halloween' },
    { value: 'Christmas', label: 'Christmas' },
    { value: 'Shared', label: 'Shared' },
  ];
}

export const RECORD_STATUSES: Option[] = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];
