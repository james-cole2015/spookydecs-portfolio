/**
 * Deployments configuration — typed port of the vanilla deployment-config.js.
 *
 * Constants, validation rules, and helper functions, carried over 1:1. Domain
 * types for the deployments data model are added on top so the React layer is
 * fully typed.
 */
import type { ChipColor } from '@spookydecs/ui';

export interface SeasonOption {
  value: string;
  label: string;
  code: string;
}

export interface ZoneDef {
  zone_code: string;
  zone_name: string;
}

export const DEPLOYMENT_CONFIG = {
  // Season options
  SEASONS: [
    { value: 'Christmas', label: 'Christmas', code: 'CHR' },
    { value: 'Halloween', label: 'Halloween', code: 'HAL' },
  ] as SeasonOption[],

  // Year range for validation
  MIN_YEAR: 2023,
  MAX_YEAR: 2030,

  // Predefined zones (immutable). No hardcoded receptacle here (#582) — zones
  // self-register whichever receptacles are tagged with their zone_code at
  // deployment-creation time; the backend resolves and ignores any client value.
  ZONES: [
    { zone_code: 'FY', zone_name: 'Front Yard' },
    { zone_code: 'BY', zone_name: 'Back Yard' },
    { zone_code: 'SY', zone_name: 'Side Yard' },
  ] as ZoneDef[],

  // Deployment statuses
  STATUSES: {
    PRE_DEPLOYMENT: 'pre-deployment',
    ACTIVE_SETUP: 'active_setup',
    COMPLETED: 'completed',
    ACTIVE_TEARDOWN: 'active_teardown',
    ARCHIVED: 'archived',
  },
} as const;

/** Zone code → display name (single source; derived from DEPLOYMENT_CONFIG.ZONES). */
export const ZONE_LABELS: Record<string, string> = Object.fromEntries(
  DEPLOYMENT_CONFIG.ZONES.map((z) => [z.zone_code, z.zone_name]),
);

/** Items & Photos class chips (#689): chip label → the item class_types it covers. */
export const ITEM_CLASS_BUCKETS: { key: string; label: string; classTypes: string[] }[] = [
  { key: 'static', label: 'Static Props', classTypes: ['Static Prop'] },
  { key: 'inflatable', label: 'Inflatables', classTypes: ['Inflatable'] },
  { key: 'animatronic', label: 'Animatronics', classTypes: ['Animatronic'] },
];

/** Live item statuses that count as part of a deployment's item list (#689). */
export const LIVE_ITEM_STATUSES = ['PreDeployment', 'Deployed'];

// Deployment graph (#466) — per-outlet amp rollup overload threshold.
export const OVERLOAD_AMPS_THRESHOLD = 15;

// ---- Domain types ----------------------------------------------------------

export type DeploymentStatus =
  | 'pre-deployment'
  | 'active_setup'
  | 'completed'
  | 'active_teardown'
  | 'archived';

export interface Deployment {
  deployment_id: string;
  season: string;
  year: number | string;
  status: DeploymentStatus | string;
  created_at?: string;
  updated_at?: string;
  completed_at?: string;
  zones?: Zone[];
  connections?: Connection[];
  [key: string]: unknown;
}

export interface Zone {
  zone_code: string;
  zone_name: string;
  /** Every receptacle self-registered in this zone (#582). Canonical field. */
  receptacle_ids?: string[];
  /** First of receptacle_ids; kept for back-compat with the graph/schematic's
   * single hub-node-per-zone rendering (#612 extends that to the full list). */
  receptacle_id?: string;
  connection_count?: number;
  item_count?: number;
  [key: string]: unknown;
}

/** A CONNECTION- record as the API returns it (item-to-item with ports; no session since #638). */
export interface Connection {
  connection_id: string;
  deployment_id?: string;
  zone_code?: string;
  from_item_id: string;
  from_port: string;
  to_item_id: string;
  to_port: string;
  illuminates?: string[];
  photo_ids?: string[];
  connection_type?: 'deployment' | 'removal';
  connected_at?: string;
  [key: string]: unknown;
}

/** A PLACEMENT- record (a declared item). A Light's `illuminates` lives here (C6, #695); legacy
 *  lists on CONNECTION- records are still read through `effectiveIlluminates()`. */
export interface Placement {
  placement_id: string;
  deployment_id?: string;
  zone_code: string;
  item_id: string;
  placement_type?: 'deployment' | 'removal';
  illuminates?: string[];
  photo_ids?: string[];
  placed_at?: string;
  [key: string]: unknown;
}

export interface DeploymentItem {
  item_id: string;
  name?: string;
  season?: string;
  class?: string;
  class_type?: string;
  status?: string;
  [key: string]: unknown;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

// ---- Validation functions --------------------------------------------------

export function validateYear(year: number | string): ValidationResult {
  const yearNum = parseInt(String(year), 10);

  if (isNaN(yearNum)) {
    return { valid: false, error: 'Year must be a number' };
  }

  if (yearNum < DEPLOYMENT_CONFIG.MIN_YEAR || yearNum > DEPLOYMENT_CONFIG.MAX_YEAR) {
    return {
      valid: false,
      error: `Year must be between ${DEPLOYMENT_CONFIG.MIN_YEAR} and ${DEPLOYMENT_CONFIG.MAX_YEAR}`,
    };
  }

  return { valid: true };
}

export function validateSeason(season: string): ValidationResult {
  const validSeasons = DEPLOYMENT_CONFIG.SEASONS.map((s) => s.value);

  if (!season) {
    return { valid: false, error: 'Season is required' };
  }

  if (!validSeasons.includes(season)) {
    return { valid: false, error: 'Invalid season selected' };
  }

  return { valid: true };
}

export interface DeploymentFormData {
  season: string;
  year: number | string;
}

export function validateDeploymentForm(formData: DeploymentFormData): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};

  const seasonValidation = validateSeason(formData.season);
  if (!seasonValidation.valid) {
    errors.season = seasonValidation.error!;
  }

  const yearValidation = validateYear(formData.year);
  if (!yearValidation.valid) {
    errors.year = yearValidation.error!;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

// ---- Helper functions ------------------------------------------------------

export function getSeasonCode(season: string): string {
  const seasonObj = DEPLOYMENT_CONFIG.SEASONS.find((s) => s.value === season);
  return seasonObj ? seasonObj.code : season.substring(0, 3).toUpperCase();
}

export function generateDeploymentId(season: string, year: number | string): string {
  const code = getSeasonCode(season);
  return `DEP-${code}-${year}`;
}

export function formatDeploymentDate(dateString?: string): string {
  if (!dateString) return 'N/A';

  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    'pre-deployment': 'Pre-Deployment',
    active_setup: 'Active Setup',
    completed: 'Completed',
    active_teardown: 'Active Teardown',
    archived: 'Archived',
  };

  return labels[status] || status;
}

/** Deployment status → HeroUI Chip color (domain map; consumed via the shared `<StatusChip>`). */
export const DEPLOYMENT_STATUS_COLORS: Record<string, ChipColor> = {
  'pre-deployment': 'default',
  active_setup: 'primary',
  completed: 'success',
  active_teardown: 'warning',
  archived: 'secondary',
};

/** Wire-mode gap kinds (#695) → chip color / label. Consumed through the shared `<StatusChip>`. */
export const GAP_KIND_COLORS: Record<string, ChipColor> = {
  'not-wired': 'warning',
  'not-assigned': 'primary',
};
export const GAP_KIND_LABELS: Record<string, string> = {
  'not-wired': 'Not yet wired',
  'not-assigned': 'Not yet assigned',
};

/**
 * Season bucket ("{year} Off-Season|Halloween|Christmas") a date falls in, as the
 * maintenance API requires for date_scheduled on open records (#877). Same windows as
 * maintenance's getBucketForDate: Sep-Oct Halloween, Nov-Dec Christmas, else Off-Season.
 */
export function getSeasonBucketForDate(date: Date = new Date()): string {
  const month = date.getMonth();
  const type = month >= 10 ? 'Christmas' : month >= 8 ? 'Halloween' : 'Off-Season';
  return `${date.getFullYear()} ${type}`;
}

/**
 * Loose (no storage unit) staging card shape. Backend `shape_non_packable_item`
 * (sd_deployments_stage_handler.py) is used for L&O items and, since #776, loose Ready items.
 */
export interface StagingLooseItem {
  id: string;
  short_name?: string;
  class?: string;
  class_type?: string;
  type?: string;
  season?: string;
  status?: string;
  location?: string;
  images?: unknown;
  staged_deployment_id?: string;
}

/** GET /deployments/{id}/stage `data` — loose-item keys only (C3, #776). */
export interface StagingResponseLoose {
  non_packable_items?: StagingLooseItem[];
  staged_non_packable?: StagingLooseItem[];
  /** Ready, packable, no tote, not stored (C1). */
  loose_ready_items?: StagingLooseItem[];
  loose_ready_items_count?: number;
  staged_loose_ready?: StagingLooseItem[];
  staged_loose_ready_count?: number;
}

/**
 * POST /stage returns 200 even when every item fails (#776 C3): branch on
 * `items_failed_count`, not the HTTP status. Returns an error message, or null on full success.
 */
export function getStageFailureMessage(res: any): string | null {
  const data = res?.data ?? res;
  const failed = Number(data?.items_failed_count || 0);
  if (!failed) return null;
  const first = Array.isArray(data?.items_failed) ? data.items_failed[0] : null;
  return first?.error || `${failed} item(s) failed to stage`;
}

export default DEPLOYMENT_CONFIG;
