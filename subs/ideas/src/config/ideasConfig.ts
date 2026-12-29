// Ideas configuration, constants, and domain types.
// Ported from the vanilla js/utils/ideas-config.js (framework-agnostic).

export const SEASONS = ['Halloween', 'Christmas', 'Shared'] as const;
export type Season = (typeof SEASONS)[number];

export const SEASON_CODES: Record<string, string> = {
  Halloween: 'hal',
  Christmas: 'chr',
  Shared: 'shr',
};

export const ITEMS_BASE_URL = 'https://items.spookydecs.com';

// Cost-log modal option lists (ported from idea-detail-costs.js).
export const COST_TYPES = ['build', 'supply_purchase', 'other'] as const;
export const COST_CATEGORIES = [
  'materials',
  'labor',
  'parts',
  'consumables',
  'decoration',
  'light',
  'accessory',
  'other',
] as const;

// Build-complete wizard item classes → their class_types (ported from build-detail.js).
export const CLASS_TYPES: Record<string, string[]> = {
  Decoration: ['Inflatable', 'Animatronic', 'Static Prop'],
  Light: ['Spot Light', 'String Light'],
  Accessory: ['Cord', 'Plug', 'Receptacle'],
};

// Inline season placeholder SVGs (ported from ideas-config.js SEASON_PLACEHOLDERS).
export const SEASON_PLACEHOLDERS: Record<string, string> = {
  halloween: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
    <path d="M24 6 C24 6 28 2 31 4 C29 7 27 9 24 12" fill="#4ade80"/>
    <ellipse cx="18" cy="30" rx="10" ry="13" fill="#f97316"/>
    <ellipse cx="24" cy="28" rx="9" ry="15" fill="#fb923c"/>
    <ellipse cx="30" cy="30" rx="10" ry="13" fill="#f97316"/>
    <polygon points="17,24 14,30 20,30" fill="#7c2d12"/>
    <polygon points="31,24 28,30 34,30" fill="#7c2d12"/>
    <path d="M17 36 Q20 40 24 39 Q28 40 31 36" stroke="#7c2d12" stroke-width="1.5" fill="none" stroke-linecap="round"/>
  </svg>`,
  christmas: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
    <polygon points="24,3 25.5,8 31,8 26.5,11.5 28,17 24,14 20,17 21.5,11.5 17,8 22.5,8" fill="#fbbf24"/>
    <polygon points="24,10 13,26 35,26" fill="#16a34a"/>
    <polygon points="24,18 10,38 38,38" fill="#15803d"/>
    <rect x="21" y="38" width="6" height="7" rx="1" fill="#92400e"/>
  </svg>`,
  shared: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
    <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/>
    <path d="m21 15-5-5L5 21"/>
  </svg>`,
};

// --- Domain types ---------------------------------------------------------

export interface Material {
  name: string;
  done?: boolean;
}

export const STEP_STATUSES = ['pending', 'in_progress', 'done'] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

// Maps a build_instructions step status to a HeroUI Chip color.
export const STEP_STATUS_CHIP_COLOR: Record<StepStatus, 'default' | 'primary' | 'success'> = {
  pending: 'default',
  in_progress: 'primary',
  done: 'success',
};

export interface BuildSession {
  session_id: string;
  date: string;
  duration_min?: number;
  notes?: string;
  step_ref?: string; // BuildInstructionStep.step_id, not array position (#599)
}

export interface BuildInstructionStep {
  step_id?: string; // stable UUID, backend-assigned/backfilled (#599)
  step?: number; // display ordinal only — NOT a stable reference
  title?: string;
  detail?: string;
  status?: StepStatus; // default 'pending'
}

// Response shape of POST /ideas/{id}/review-instructions (#598, advisory
// Bedrock quality check). Not persisted on the idea — ephemeral, one call
// per Move-to-Workbench click.
export interface InstructionReviewResult {
  sufficient: boolean;
  overall_feedback: string | null;
  step_feedback: { step_id: string; issue: string }[];
}

export interface EnrichmentPhoto {
  url: string;
  alt?: string;
  source?: string;
}

export interface EnrichmentLink {
  url?: string;
  retailer?: string;
  product?: string;
  price_usd?: number | string;
  category?: string;
}

export interface EnrichmentMaterial {
  item?: string;
  quantity?: string | number;
  notes?: string;
}

export interface EnrichmentStep {
  step?: number;
  title?: string;
  detail?: string;
}

export interface EnrichmentCostBand {
  range_usd?: string;
  notes?: string;
}

export type SubAgentState = 'pending' | 'complete' | 'empty' | 'failed' | string;

export interface AgentEnrichment {
  status?: 'in_progress' | 'complete' | 'partial' | 'failed';
  started_at?: string;
  sub_agents?: Record<string, SubAgentState>;
  photos?: EnrichmentPhoto[];
  purchase_links?: EnrichmentLink[];
  materials?: EnrichmentMaterial[];
  instructions?: EnrichmentStep[];
  estimated_cost?: { diy_build?: EnrichmentCostBand; pre_made_alternative?: EnrichmentCostBand };
  tags?: string[];
  error?: string;
}

export interface Cost {
  cost_id?: string;
  item_name: string;
  cost_type?: string;
  category?: string;
  total_cost: number | string;
  cost_date?: string;
  vendor?: string;
  manufacturer?: string;
  notes?: string;
  receipt_data?: import('../lib/receiptData').ReceiptData;
  related_idea_id?: string;
}
