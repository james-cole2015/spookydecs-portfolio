/**
 * Maintenance API client for items sub — typed port of api/maintenance.js (#332).
 * Framework-agnostic: calls window.SpookyConfig/window.SpookyAuth directly.
 */
import { type MaintenanceRecord, type OverdueSummaryResponse } from './types';

function auth() { return window.SpookyAuth; }

async function getMaintenanceBaseUrl(): Promise<string> {
  const config = await window.SpookyConfig.get() as any;
  if (!config.MAINT_URL) throw new Error('Maintenance URL not configured');
  return config.MAINT_URL;
}

export async function getMaintenanceRecords(
  itemId: string,
  limit = 5,
): Promise<MaintenanceRecord[]> {
  const { API_ENDPOINT } = await window.SpookyConfig.get();
  const params = new URLSearchParams({ item_id: itemId, limit: String(limit) });
  const res = await fetch(`${API_ENDPOINT}/admin/maintenance-records?${params}`, {
    headers: auth().buildHeaders(),
  });
  if (res.status === 401) { await auth().redirectToLogin(); return []; }
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const records: MaintenanceRecord[] =
    data.success && Array.isArray(data.data) ? data.data :
    Array.isArray(data.records) ? data.records :
    Array.isArray(data) ? data :
    Array.isArray(data.Items) ? data.Items : [];
  return records.slice(0, limit);
}

export async function getMaintenancePageUrl(itemId: string): Promise<string> {
  const base = await getMaintenanceBaseUrl();
  return `${base}/${encodeURIComponent(itemId)}`;
}

/**
 * Fleet-wide overdue summary (C1, #873/#875). Non-fatal: any failure returns null so a
 * maintenance outage never blocks the items UI (chips simply do not render).
 */
export async function fetchOverdueSummary(): Promise<OverdueSummaryResponse | null> {
  try {
    const { API_ENDPOINT } = await window.SpookyConfig.get();
    const res = await fetch(`${API_ENDPOINT}/admin/maintenance-records/overdue-summary`, {
      headers: auth().buildHeaders(),
    });
    if (res.status === 401) { await auth().redirectToLogin(); return null; }
    if (!res.ok) { console.warn(`overdue-summary HTTP ${res.status}`); return null; }
    const body = await res.json();
    const data = body?.data;
    if (!data?.items?.by_item) return null;
    return data as OverdueSummaryResponse;
  } catch (e) {
    console.warn('overdue-summary fetch failed', e);
    return null;
  }
}
