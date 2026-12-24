/**
 * Admin sub configuration — domain types + the System Map subdomain catalog.
 *
 * The vanilla admin sub had no `admin-config.js`; the only static config was the
 * subdomain list hardcoded inside `components/SystemMap.js`. That list is lifted
 * here verbatim (order, copy, url/health/stats keys) so SystemMap.tsx is a pure
 * presentation component. Domain types for the cross-sub stats fan-out also live
 * here.
 */

export const SEASON_LABELS: Record<string, string> = {
  off_season: 'Off-Season',
  halloween: 'Halloween',
  christmas: 'Christmas',
};

/**
 * Deployment zones an outlet can live in (#582). Mirrors DEPLOYMENT_CONFIG.ZONES
 * in the deployments sub — duplicated rather than cross-sub-imported, since each
 * sub is an independent Vite app/CloudFront origin with no shared-import pattern.
 * Keep in sync if the zone set ever changes.
 */
export interface ZoneOption {
  code: string;
  name: string;
}

export const DEPLOYMENT_ZONES: ZoneOption[] = [
  { code: 'FY', name: 'Front Yard' },
  { code: 'BY', name: 'Back Yard' },
  { code: 'SY', name: 'Side Yard' },
];

/** A System Map tile. Either an external sub link (urlKey) or an internal route. */
export interface Subdomain {
  id: string;
  /** 'tool' = in-app action (Tools section); 'sub' = link to a subdomain (System Map). */
  kind: 'tool' | 'sub';
  title: string;
  description: string;
  /** Short one-line copy for the System Map cards (#730 refined layout). */
  shortDescription?: string;
  /** Key into the resolved subdomain-URL map (external link). */
  urlKey?: string;
  /** Key into the system-health map. */
  healthKey?: string;
  /** Live-status key: 'items' via /stats/items; 'workbench' | 'maintenance' | 'inspector' via useDashboardStats (#731). */
  statsKey?: string;
  /** Internal SPA route (no external URL), e.g. the Iris search-text manager. */
  internalRoute?: string;
  /** Render as a "Coming Soon" placeholder regardless of URL. */
  placeholder?: boolean;
  /** System Map group (subs only; tools have none). */
  group?: SubdomainGroup;
}

export type SubdomainGroup = 'plan-build' | 'inventory' | 'run' | 'system';

/** System Map groups, in display order (#730, per the approved mockup). */
export const SUBDOMAIN_GROUPS: { id: SubdomainGroup; label: string }[] = [
  { id: 'plan-build', label: 'Plan & build' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'run', label: 'Run' },
  { id: 'system', label: 'System' },
];

/** System Map card order within each group (#730, per the mockup). */
export const SYSTEM_MAP_ORDER = [
  'ideas', 'workbench', 'maintenance',
  'items', 'storage', 'images',
  'deployments', 'gallery',
  'finance', 'audit', 'inspector', 'tracker',
];

/** Dashboard tiles: 'sub' entries form the System Map, 'tool' entries the Tools section. */
export const SUBDOMAINS: Subdomain[] = [
  {
    id: 'ideas',
    kind: 'sub',
    group: 'plan-build',
    title: 'Ideas',
    description: 'Brainstorm and plan future decoration projects and seasonal themes.',
    shortDescription: 'Plan future displays',
    urlKey: 'ideas',
    healthKey: 'ideas',
  },
  {
    id: 'items',
    kind: 'sub',
    group: 'inventory',
    title: 'Items',
    description: 'Manage your decoration, light, and accessory inventory.',
    shortDescription: 'Decorations, lights, accessories',
    urlKey: 'items',
    healthKey: 'items',
    statsKey: 'items',
  },
  {
    id: 'storage',
    kind: 'sub',
    group: 'inventory',
    title: 'Storage',
    description: 'Organize totes, bins, and storage locations across shed and garage.',
    shortDescription: 'Totes, bins, locations',
    urlKey: 'storage',
    healthKey: 'storage',
  },
  {
    id: 'deployments',
    kind: 'sub',
    group: 'run',
    title: 'Deployments',
    description: "Track what's out and when for each holiday season.",
    shortDescription: "What's out, by season",
    urlKey: 'deployments',
    healthKey: 'deployments',
  },
  {
    id: 'finance',
    kind: 'sub',
    group: 'system',
    title: 'Finance',
    description: 'Track costs, receipts, and spending across all seasons.',
    shortDescription: 'Costs and receipts',
    urlKey: 'finance',
    healthKey: 'finance',
  },
  {
    id: 'maintenance',
    kind: 'sub',
    group: 'plan-build',
    title: 'Maintenance',
    description: 'Schedule repairs, inspections, and maintenance tasks for your items.',
    shortDescription: 'Repairs and inspections',
    urlKey: 'maintenance',
    healthKey: 'maintenance',
    statsKey: 'maintenance',
  },
  {
    id: 'workbench',
    kind: 'sub',
    group: 'plan-build',
    title: 'Workbench',
    description: 'Project workspace for repairs, modifications, and custom builds.',
    shortDescription: 'Repairs and custom builds',
    urlKey: 'workbench',
    healthKey: 'workbench',
    statsKey: 'workbench',
  },
  {
    id: 'images',
    kind: 'sub',
    group: 'inventory',
    title: 'Images',
    description: 'Visual catalog and documentation for all items.',
    shortDescription: 'Photo catalog',
    urlKey: 'images',
    healthKey: 'images',
  },
  {
    id: 'gallery',
    kind: 'sub',
    group: 'run',
    title: 'Gallery',
    description: 'Gallery of Previous Displays, Community Displays, and Project Builds.',
    shortDescription: 'Past and community displays',
    urlKey: 'gallery',
    healthKey: 'gallery',
  },
  {
    id: 'audit',
    kind: 'sub',
    group: 'system',
    title: 'Audit',
    description: 'Review system logs, changes, and activity across all subdomains.',
    shortDescription: 'Logs and activity',
    urlKey: 'audit',
    healthKey: 'audit',
  },
  {
    id: 'inspector',
    kind: 'sub',
    group: 'system',
    title: 'Inspector',
    description: 'Data quality checks to identify and correct data integrity issues.',
    shortDescription: 'Data quality checks',
    urlKey: 'inspector',
    healthKey: 'inspector',
    statsKey: 'inspector',
  },
  {
    id: 'tracker',
    kind: 'sub',
    group: 'system',
    title: 'Tracker',
    description: 'Manage epics, issues, and tasks for the SpookyDecs project.',
    shortDescription: 'Epics, issues, tasks',
    urlKey: 'tracker',
  },
  {
    id: 'validation',
    kind: 'tool',
    title: 'Run Validation',
    description: 'Check each sub works end to end before the season.',
    internalRoute: '/validation',
  },
  {
    id: 'place-photo',
    kind: 'tool',
    title: 'Place Photo',
    description: 'Attach a photo to an item or record.',
    internalRoute: '/place-photo',
  },
  {
    id: 'iris-admin',
    kind: 'tool',
    title: 'Iris Admin',
    description: 'Edit item search text and rebuild Iris indexes.',
    internalRoute: '/search-text',
  },
  {
    id: 'add-outlet',
    kind: 'tool',
    title: 'Add Outlet',
    description: 'Register a new power receptacle in a deployment zone.',
    internalRoute: '/add-outlet',
  },
];

/** Resolved external URLs for every sub, keyed by Subdomain.urlKey. */
export interface SubdomainUrls {
  ideas: string;
  items: string;
  finance: string;
  maintenance: string;
  storage: string;
  workbench: string;
  deployments: string;
  audit: string;
  inspector: string;
  images: string;
  gallery: string;
  tracker: string;
  [key: string]: string;
}

export interface InspectorStats {
  by_resolution_mode?: Record<string, number>;
  by_status?: Record<string, number>;
  total_open?: number;
}

/** GET /admin/maintenance-records/overdue-summary `data` (#873). */
export interface MaintenanceOverdueSummary {
  records: { count: number };
  items: { count: number };
  critical_repairs: { records: number; items: number };
}

export interface WorkbenchSeasonStats {
  active?: number;
  scheduled?: number;
  completed?: number;
}

export interface WorkbenchStats {
  current_season?: string;
  seasons?: Record<string, WorkbenchSeasonStats>;
  active?: number;
  scheduled?: number;
  completed?: number;
}

/** Live per-sub stats from /stats/{key} (items only; the others come from useDashboardStats). */
export interface SubStats {
  total_items?: number;
  [key: string]: unknown;
}

export interface SystemHealthEntry {
  healthy: boolean;
  count?: number;
  pendingCount?: number;
  overdueCount?: number;
  completionRate?: number;
}

export type SystemHealth = Record<string, SystemHealthEntry>;

/** A single search result row in the Iris search-text manager. */
export interface SearchItem {
  id: string;
  short_name?: string;
  [key: string]: unknown;
}

/** The editable search_text record for one item. */
export interface ItemSearchText {
  item_id: string;
  short_name: string;
  season: string;
  search_text: string;
}

/** One turn in the Iris chat transcript. */
export interface IrisMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}
