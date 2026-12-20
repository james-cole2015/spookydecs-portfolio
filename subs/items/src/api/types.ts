// Item domain types (#332)

export interface ItemImages {
  primary_photo_id?: string;
  secondary_photo_ids?: string[];
  cloudfront_url?: string;
  thumb_cloudfront_url?: string;
}

export interface StorageData {
  is_stored?: boolean;
  tote_id?: string;
  location?: string;
  packable?: boolean;
  single_packed?: boolean;
}

export interface VendorMetadata {
  cost?: string | number;
  value?: string | number;
  manufacturer?: string;
  vendor_store?: string;
}

export interface RepairData {
  needs_repair?: boolean;
  operational_blocker_record_id?: string;
}

export interface InspectionData {
  applied_templates?: string[];
  next_inspection_date?: string;
  last_synced_at?: string;
}

export interface RecurringMaintenanceData {
  applied_templates?: string[];
  next_maintenance_date?: string;
  last_synced_at?: string;
}

export interface GenerationHistoryEntry {
  template_id: string;
  record_id: string;
  due_date: string;
}

/** One overdue record in the maintenance summary (C1, #873). */
export interface OverdueSummaryRecord {
  record_id: string;
  title?: string;
  record_type?: string; // inspection | maintenance | repair
  status?: string;
  criticality?: string;
  bucket?: string;      // display label, e.g. "2026 Off-Season"
  bucket_end?: string;  // ISO date the bucket ended
  days_overdue?: number;
}

export interface OverdueByItem {
  count: number;
  oldest_bucket?: string;
  oldest_bucket_end?: string;
  worst_criticality?: string;
  records: OverdueSummaryRecord[];
}

/** data payload of GET /admin/maintenance-records/overdue-summary (C1). */
export interface OverdueSummaryResponse {
  as_of?: string;
  grace_days?: number;
  records?: { count: number; by_criticality?: Record<string, number>; by_type?: Record<string, number> };
  items: { count: number; by_item: Record<string, OverdueByItem> };
  critical_repairs?: { records?: number; items?: number };
}

export interface MaintenanceData {
  repair_data?: RepairData;
  inspection_data?: InspectionData;
  maintenance_data?: RecurringMaintenanceData;
  generation_history?: GenerationHistoryEntry[];
}

export interface DeploymentData {
  deployed?: boolean;
  last_deployment_id?: string;
  last_deployed_at?: string;
  previous_deployments?: string[];
}

export interface Item {
  id: string;
  // API returns snake_case; camelCase fields come from the create/update mapping
  class: string;
  class_type: string;
  short_name: string;
  season: string;
  status: string;
  date_acquired?: string;
  general_notes?: string;
  // class-specific
  height_length?: string;
  stakes?: string | number;
  tethers?: string | number;
  adapter?: string;
  power_inlet?: boolean;
  color?: string;
  bulb_type?: string;
  length?: string;
  male_ends?: string | number;
  female_ends?: string | number;
  watts?: string;
  amps?: string;
  // meta
  images?: ItemImages;
  storage_data?: StorageData;
  vendor_metadata?: VendorMetadata;
  maintenance?: MaintenanceData;
  operational_status?: boolean;
  search_text?: string;
  source_idea_id?: string;
  deployment_data?: DeploymentData;
  // Written only by POST /items/{id}/retire (#706)
  retirement_reason?: string;
  retirement_disposal_method?: string;
  retirement_notes?: string;
  retired_at?: string;
  retired_by?: string;
}

export interface RetirePayload {
  reason: string;
  disposal_method?: string;
  notes?: string;
}

export interface CascadePreview {
  maintenance_count?: number;
  cost_count?: number;
  photo_count?: number;
  [key: string]: unknown;
}

export interface Photo {
  photo_id: string;
  cloudfront_url?: string;
  thumb_cloudfront_url?: string;
  is_primary?: boolean;
  [key: string]: unknown;
}

export interface MaintenanceRecord {
  id: string;
  item_id?: string;
  record_type?: string;
  status?: string;
  title?: string;
  description?: string;
  date_performed?: string;
  date_scheduled?: string;
  created_at?: string;
  [key: string]: unknown;
}
