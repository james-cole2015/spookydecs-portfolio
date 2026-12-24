/**
 * #717 (A3/A4) — pure helpers for the Amend modal: request body, validity, error mapping and
 * plan summary rows. No React, no network, so every server outcome is unit-testable with stubs.
 */
import type { AmendKind, AmendPlan, AmendRequest } from '../api/deploymentsApi';

export const MIN_REASON = 5;
export const ZONES = [
  { code: 'FY', name: 'Front Yard' },
  { code: 'BY', name: 'Back Yard' },
  { code: 'SY', name: 'Side Yard' },
] as const;

export interface AmendForm {
  kind: AmendKind;
  zone: string;
  itemId: string | null;
  fromItemId: string | null;
  fromPort: string;
  toPort: string;
  reason: string;
}

export const EMPTY_AMEND_FORM: AmendForm = {
  kind: 'placement',
  zone: '',
  itemId: null,
  fromItemId: null,
  fromPort: '',
  toPort: '',
  reason: '',
};

/** Switching kind clears the kind-specific fields (and the caller drops any preview). */
export function switchKind(form: AmendForm, kind: AmendKind): AmendForm {
  return { ...EMPTY_AMEND_FORM, kind, zone: form.zone, reason: form.reason };
}

export function isFormComplete(f: AmendForm): boolean {
  if (!f.zone || !f.itemId || f.reason.trim().length < MIN_REASON) return false;
  if (f.kind === 'connection') return !!(f.fromItemId && f.fromPort && f.toPort);
  return true;
}

export function buildAmendBody(f: AmendForm, dryRun: boolean): AmendRequest {
  const base: AmendRequest = {
    kind: f.kind,
    zone_code: f.zone,
    item_id: f.itemId as string,
    reason: f.reason.trim(),
  };
  if (f.kind === 'connection') {
    base.from_item_id = f.fromItemId as string;
    base.from_port = f.fromPort;
    base.to_port = f.toPort;
  }
  if (dryRun) base.dry_run = true;
  return base;
}

/** Stable key of the field values a preview was produced for; any edit changes it (invalidates Apply). */
export function formKey(f: AmendForm): string {
  return JSON.stringify([f.kind, f.zone, f.itemId, f.fromItemId, f.fromPort, f.toPort, f.reason.trim()]);
}

export interface AmendProblem {
  code: string;
  message: string;
  record_id?: string;
}

export type AmendFailure =
  | { type: 'problems'; problems: AmendProblem[] } // 400 AMEND_INVALID, 409 ALREADY_RECORDED/PORT_IN_USE/ZONE_CONFLICT
  | { type: 'conflict'; message: string } // 409 CONCURRENT_CHANGE: preview again
  | { type: 'locked'; message: string } // 409 DEPLOYMENT_LOCKED (not archived)
  | { type: 'forbidden'; message: string } // 403
  | { type: 'error'; message: string }; // anything else (500, network)

const PROBLEM_CODES = ['AMEND_INVALID', 'ALREADY_RECORDED', 'PORT_IN_USE', 'ZONE_CONFLICT'];

/** Map a thrown ApiError (duck-typed: status/details/message) to the mockup state it should render. */
export function classifyAmendError(err: unknown): AmendFailure {
  const e = err as { status?: number; message?: string; details?: { code?: string; problems?: AmendProblem[] } } | null;
  const message = e?.message || 'Request failed';
  const code = e?.details?.code;
  const status = e?.status;
  if (status === 403) return { type: 'forbidden', message: 'Only admins can amend an archived deployment.' };
  if (status === 409 && code === 'CONCURRENT_CHANGE') {
    return { type: 'conflict', message: 'This deployment changed since the preview. Nothing was written. Preview again to see the current plan.' };
  }
  if (status === 409 && code === 'DEPLOYMENT_LOCKED') {
    return { type: 'locked', message: 'Only archived deployments can be amended. Use Teardown override, then amend after archive.' };
  }
  if ((status === 400 || status === 409) && code && PROBLEM_CODES.includes(code)) {
    const problems = Array.isArray(e?.details?.problems) && e!.details!.problems!.length
      ? e!.details!.problems!
      : [{ code, message }];
    return { type: 'problems', problems };
  }
  return { type: 'error', message: status && status >= 500 ? 'Server error. Nothing was written; the transaction is all-or-nothing. Try again.' : message };
}

export interface PlanRow {
  label: string;
  value: string;
  tone?: 'delta' | 'keep';
}
export interface PlanSection {
  title: string;
  rows: PlanRow[];
}

function fmtDelta(v: unknown): string {
  const n = Number(v);
  return Number.isFinite(n) ? `${n >= 0 ? '+' : ''}${n}` : String(v);
}

/** Flatten stats_delta ({total_items:1, by_class:{Decoration:1}, by_zone:{FY:1}}) to preview rows. */
export function statsRows(delta: Record<string, any> | undefined): PlanRow[] {
  const rows: PlanRow[] = [];
  Object.entries(delta || {}).forEach(([k, v]) => {
    if (v && typeof v === 'object') {
      Object.entries(v).forEach(([k2, v2]) => rows.push({ label: `${k}.${k2}`, value: fmtDelta(v2), tone: 'delta' }));
    } else {
      rows.push({ label: k, value: fmtDelta(v), tone: 'delta' });
    }
  });
  return rows;
}

/** Build the Preview card sections from response.plan. `itemStatus` = the picked item's current status. */
export function summarizePlan(plan: AmendPlan, itemStatus?: string): PlanSection[] {
  const rec = plan.record || {};
  const recId = String(rec.deployment_item_id || '');
  const kindLabel = plan.kind === 'connection' ? 'Connection' : 'Placement';
  const will: PlanRow[] = [{ label: `${kindLabel} ${recId}`.trim(), value: plan.zone_code }];
  if (plan.kind === 'connection') {
    will.push({
      label: `${rec.from_item_id ?? ''} ${rec.from_port ?? ''}`.trim(),
      value: `to ${rec.to_item_id ?? ''} ${rec.to_port ?? ''}`.trim(),
    });
  }
  Object.entries(plan.snapshot_items_add || {}).forEach(([id, it]) => {
    will.push({ label: it.short_name || id, value: [it.class, it.class_type].filter(Boolean).join(' · ') || id });
  });
  const snapshot: PlanRow[] = [
    { label: `graph_snapshot.${plan.kind === 'connection' ? 'connections' : 'placements'}`, value: '+1', tone: 'delta' },
  ];
  const added = Object.keys(plan.snapshot_items_add || {}).length;
  if (added) snapshot.push({ label: 'graph_snapshot.items', value: `+${added} (status PreDeployment, as at complete)`, tone: 'delta' });
  if (plan.backfilled) snapshot.push({ label: 'graph_snapshot', value: 'created (legacy archive had none)', tone: 'delta' });
  const sections: PlanSection[] = [
    { title: 'Will record', rows: will },
    { title: 'Statistics', rows: statsRows(plan.stats_delta) },
    { title: 'Snapshot', rows: snapshot },
  ];
  const dd = plan.item_deployment_data;
  const itemRows: PlanRow[] = [];
  if (dd) itemRows.push({ label: 'deployment_data', value: `last_deployment_id = ${dd.last_deployment_id ?? ''}`.trim(), tone: 'delta' });
  itemRows.push({ label: 'status / storage_data', value: `unchanged${itemStatus ? ` (${itemStatus})` : ''}`, tone: 'keep' });
  sections.push({ title: 'Item record', rows: itemRows });
  return sections.filter((s) => s.rows.length > 0);
}

/** Free Female_N ports for an item from the getAvailablePorts payload, else every port on it. */
export function femalePortsFor(
  itemId: string,
  ports: { items?: Array<{ item_id: string; available_ports?: string[]; total_ports?: number }> } | null | undefined,
  femaleEnds?: number,
): { free: string[]; used: string[] } {
  const hit = ports?.items?.find((i) => i.item_id === itemId);
  const total = hit?.total_ports ?? Number(femaleEnds) ?? 0;
  const all = Array.from({ length: Number.isFinite(total) ? total : 0 }, (_, i) => `Female_${i + 1}`);
  if (hit) {
    const free = hit.available_ports || [];
    return { free, used: all.filter((p) => !free.includes(p)) };
  }
  return { free: all, used: [] };
}

/** to_port choices from the item record: Male_1..N plus Power_Inlet. */
export function toPortsFor(item: { male_ends?: number | string; power_inlet?: boolean } | null | undefined): string[] {
  if (!item) return [];
  const n = Number(item.male_ends) || 0;
  const ports = Array.from({ length: n }, (_, i) => `Male_${i + 1}`);
  if (item.power_inlet === true) ports.push('Power_Inlet');
  return ports;
}

export interface AmendmentEntry {
  at?: string;
  by?: string;
  kind?: string;
  record_id?: string;
  item_id?: string;
  from_item_id?: string;
  zone_code?: string;
  reason?: string;
}

/** Newest first. */
export function sortAmendments(list: AmendmentEntry[] | undefined): AmendmentEntry[] {
  return [...(list || [])].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}
