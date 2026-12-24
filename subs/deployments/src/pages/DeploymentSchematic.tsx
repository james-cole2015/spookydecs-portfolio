import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  ReactFlow,
  Background,
  Controls,
  applyNodeChanges,
  type Connection,
  type Node,
  type NodeChange,
  type Edge,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Autocomplete,
  AutocompleteItem,
  AutocompleteSection,
  Card,
  CardBody,
  CardHeader,
  Chip,
  Link as HeroLink,
  Listbox,
  ListboxItem,
  ListboxSection,
  Tab,
  Tabs,
} from '@heroui/react';
import { Breadcrumbs, ConfirmDialog, EmptyState, ErrorState, LoadingState, PageHeader, StatusChip, useAuth, useToast } from '@spookydecs/ui';
import {
  createConnection,
  createPlacement,
  getItemsAdminUrl,
  getStagingTotes,
  moveConnection,
  removeConnection,
  searchItems,
  updateConnection,
  updatePlacement,
} from '../api/deploymentsApi';
import { DEPLOYMENT_CONFIG, GAP_KIND_COLORS, GAP_KIND_LABELS } from '../config/deploymentsConfig';
import { EDITABLE_STATUSES, loadGraph, type LoadedGraph, type RenderMode } from '../lib/loadGraph';
import type { GraphItem } from '../lib/graphDerivation';
import { deriveGraph, type GraphInput, type GraphNodeData, type GraphEdgeData } from '../lib/graphDerivation';
import { layoutGraph } from '../lib/graphLayout';
import {
  computeGaps,
  decorateNodes,
  effectiveIlluminates,
  filterToZone,
  freeFemalePorts,
  isLight,
  itemsInUse,
  placementOf,
  targetPortFor,
  zoneSummary,
} from '../lib/graphPorts';
import { MAX_ILLUMINATES } from '../lib/illuminates';
import HubNode from '../components/graph/HubNode';
import LoadNode from '../components/graph/LoadNode';
import BranchNode from '../components/graph/BranchNode';
import CordNode from '../components/graph/CordNode';
import LightNode from '../components/graph/LightNode';
import PlaceholderNode from '../components/graph/PlaceholderNode';
import GraphLegend from '../components/graph/GraphLegend';
import DetailPanel, { type GraphSelection, type RemoveRequest, type WireActions } from '../components/graph/DetailPanel';
import AssistantPanel from '../components/assistant/AssistantPanel';
import ProposalReview from '../components/assistant/ProposalReview';
import { useAddItemPhoto } from '../lib/useAddItemPhoto';
import { useAssistant } from '../components/assistant/useAssistant';
import { applyProposal, type RowResult } from '../lib/applyProposal';
import { applyProposalToGraph, styleGhosts } from '../lib/proposalGhosts';

const nodeTypes = {
  hub: HubNode,
  load: LoadNode,
  light: LightNode,
  branch: BranchNode,
  cord: CordNode,
  placeholder: PlaceholderNode,
};

// Edge color via HeroUI CSS vars (design.md F5 — no hardcoded hex).
const POWERED_STROKE = 'hsl(var(--heroui-warning))';
const UNPOWERED_STROKE = 'hsl(var(--heroui-default-300))';
const ILLUMINATES_STROKE = 'hsl(var(--heroui-primary))';

/** Declare mode dims the power wiring (it belongs to the Wire pass); illuminates is a dotted primary edge. */
function styleEdges(edges: Edge<GraphEdgeData>[], dimPower: boolean): Edge<GraphEdgeData>[] {
  return edges.map((e) => {
    if (e.data?.kind === 'illuminates') {
      return { ...e, type: 'smoothstep', style: { stroke: ILLUMINATES_STROKE, strokeWidth: 2, strokeDasharray: '2 5' } };
    }
    const style = e.data?.powered
      ? { stroke: POWERED_STROKE, strokeWidth: 2 }
      : { stroke: UNPOWERED_STROKE, strokeWidth: 2, strokeDasharray: '6 4' };
    return { ...e, type: 'smoothstep', style: dimPower ? { ...style, opacity: 0.4 } : style };
  });
}

type Mode = 'declare' | 'wire';

// Lurch (the deployments assistant) is open by default for builders on desktop widths. An explicit
// open/close is remembered per browser; storage may be unavailable, so every access is guarded.
const ASSISTANT_PREF_KEY = 'deployments-assistant-open';
const DESKTOP_QUERY = '(min-width: 1024px)';
function loadAssistantPref(): boolean | null {
  try {
    const v = localStorage.getItem(ASSISTANT_PREF_KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}
function saveAssistantPref(open: boolean) {
  try {
    localStorage.setItem(ASSISTANT_PREF_KEY, open ? '1' : '0');
  } catch {
    /* storage unavailable — the choice just won't persist */
  }
}
function useIsDesktop(): boolean {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onChange = (e: MediaQueryListEvent) => setWide(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return wide;
}

// Node positions are a per-viewer layout preference, so they live in localStorage (not DDB).
type Positions = Record<string, { x: number; y: number }>;
const posKey = (id: string) => `deployments-graph-pos:${id}`;
function loadPositions(id: string): Positions {
  try {
    return JSON.parse(localStorage.getItem(posKey(id)) || '{}') as Positions;
  } catch {
    return {};
  }
}
function savePositions(id: string, positions: Positions) {
  try {
    localStorage.setItem(posKey(id), JSON.stringify(positions));
  } catch {
    /* storage unavailable — positions just won't persist */
  }
}

function ModeChip({ mode }: { mode: RenderMode }) {
  if (mode === 'snapshot') {
    return (
      <Chip size="sm" variant="flat" color="secondary">
        Snapshot on completion
      </Chip>
    );
  }
  if (mode === 'best-effort') {
    return (
      <Chip size="sm" variant="flat" color="warning">
        Best-effort (pre-snapshot archive)
      </Chip>
    );
  }
  return (
    <Chip size="sm" variant="flat" color="success">
      Live view
    </Chip>
  );
}

export default function DeploymentSchematic({ embedded = false }: { embedded?: boolean }) {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const auth = useAuth();
  const [params, setParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<LoadedGraph | null>(null);
  const [selection, setSelection] = useState<GraphSelection>(null);
  const [removeTarget, setRemoveTarget] = useState<RemoveRequest | null>(null);
  const [removing, setRemoving] = useState(false);
  // Accessories added to the canvas from the picker before they're wired (client-only until connected).
  // Accessories added from the picker, each pinned to the zone view it was added in.
  const [pending, setPending] = useState<Record<string, { item: GraphItem; zone: string }>>({});
  const [accessoryOptions, setAccessoryOptions] = useState<GraphItem[]>([]);
  // Staged decorations / lights that can be added to the zone (picking one declares it).
  const [stagedOptions, setStagedOptions] = useState<GraphItem[]>([]);
  const [accessoryQuery, setAccessoryQuery] = useState('');
  const [positions, setPositions] = useState<Positions>(() => (id ? loadPositions(id) : {}));
  const [flowNodes, setFlowNodes] = useState<Node<GraphNodeData>[]>([]);
  // Lurch (#639): null = no explicit choice yet -> default open on desktop (or an empty zone, the front door).
  const [assistantOpen, setAssistantOpen] = useState<boolean | null>(loadAssistantPref);
  const isDesktop = useIsDesktop();
  const setAssistantOpenSaved = useCallback((open: boolean) => {
    setAssistantOpen(open);
    saveAssistantPref(open);
  }, []);
  const [applyResults, setApplyResults] = useState<Record<string, RowResult>>({});
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelection(null);
    loadGraph(id)
      .then((result) => {
        if (!cancelled) setLoaded(result);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || 'Failed to load deployment graph.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const editable = !!loaded && loaded.mode === 'live' && EDITABLE_STATUSES.includes(loaded.status || '');
  // Declare | Wire (#695): a UX toggle, not a lifecycle status. Default Declare; kept only in ?mode=.
  // Read-only views (completed / archived / snapshot) have neither mode.
  const mode: Mode = editable && params.get('mode') === 'wire' ? 'wire' : 'declare';
  const wireMode = editable && mode === 'wire';
  const setMode = useCallback(
    (next: Mode) => {
      setSelection(null);
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next === 'wire') p.set('mode', 'wire');
          else p.delete('mode');
          return p;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const [itemsAdminUrl, setItemsAdminUrl] = useState('');
  useEffect(() => {
    getItemsAdminUrl().then(setItemsAdminUrl).catch(() => {});
  }, []);

  // One graph per zone (#638). Read-only views (completed / archived) also get an "All" option.
  const zoneCodes = useMemo(() => {
    const codes = Object.keys(loaded?.input.zones || {});
    const order = DEPLOYMENT_CONFIG.ZONES.map((z) => z.zone_code);
    return codes.length ? [...codes].sort((a, b) => order.indexOf(a) - order.indexOf(b)) : order;
  }, [loaded]);
  const zoneParam = params.get('zone');
  const zone = zoneParam === 'ALL' && !editable ? 'ALL' : zoneCodes.includes(zoneParam || '') ? zoneParam! : zoneCodes[0] || 'FY';

  // Whole-deployment input with the picker's pending accessories merged in (items resolved too).
  const fullInput = useMemo<GraphInput | null>(() => {
    if (!loaded) return null;
    const entries = Object.entries(pending);
    return entries.length === 0
      ? loaded.input
      : { ...loaded.input, items: { ...loaded.input.items, ...Object.fromEntries(entries.map(([k, v]) => [k, v.item])) } };
  }, [loaded, pending]);

  // What the canvas actually renders: the selected zone only (or everything, read-only).
  const effectiveInput = useMemo<GraphInput | null>(() => {
    if (!fullInput) return null;
    if (zone === 'ALL') return fullInput;
    const pendingHere = Object.entries(pending).filter(([, v]) => v.zone === zone).map(([k]) => k);
    return filterToZone(fullInput, zone, pendingHere);
  }, [fullInput, pending, zone]);

  const zoneTabs = useMemo(
    () => (fullInput ? zoneCodes.map((code) => ({ code, ...zoneSummary(fullInput, code) })) : []),
    [fullInput, zoneCodes],
  );

  const assistant = useAssistant(id ?? '', zone);
  const assistantEnabled = editable && zone !== 'ALL' && auth.hasMinRole('builder');
  const zoneIsEmpty = !!fullInput && zone !== 'ALL' && zoneSummary(fullInput, zone).items === 0;
  const panelOpen = assistantEnabled && (assistantOpen ?? (zoneIsEmpty || isDesktop));

  // Included proposal rows previewed as ghosts on the zone graph (never persisted).
  const overlay = useMemo(
    () =>
      effectiveInput && assistant.proposal && zone !== 'ALL' && assistantEnabled
        ? applyProposalToGraph(effectiveInput, assistant.proposal.rows, assistant.included, zone, assistant.proposal.items)
        : null,
    [effectiveInput, assistant.proposal, assistant.included, zone, assistantEnabled],
  );
  const graphInput = overlay?.input ?? effectiveInput;
  useEffect(() => setApplyResults({}), [zone]);

  // Names for the review table: graph items plus the items the proposal brought along.
  const labelFor = useCallback(
    (itemId?: string) => {
      if (!itemId) return '';
      const it = fullInput?.items[itemId] ?? assistant.proposal?.items?.[itemId];
      return it?.short_name || itemId;
    },
    [fullInput, assistant.proposal],
  );

  // Keep ghosts in view: refit the canvas when the set of added/removed nodes changes.
  const [rf, setRf] = useState<ReactFlowInstance<Node<GraphNodeData>, Edge<GraphEdgeData>> | null>(null);
  const ghostKey = overlay ? [...overlay.addedNodes, ...overlay.removedNodes].sort().join(',') : '';
  useEffect(() => {
    if (!rf || !ghostKey) return;
    const t = setTimeout(() => rf.fitView({ padding: 0.2, duration: 300 }), 150);
    return () => clearTimeout(t);
  }, [rf, ghostKey, panelOpen]);

  // Bring the review into view when a new proposal lands.
  const reviewRef = useRef<HTMLDivElement>(null);
  const hasProposal = !!assistant.proposal;
  useEffect(() => {
    if (hasProposal) reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [hasProposal]);

  const { nodes, edges, nodeLabels } = useMemo(() => {
    if (!loaded) return { nodes: [] as Node<GraphNodeData>[], edges: [] as Edge<GraphEdgeData>[], nodeLabels: {} as Record<string, string> };
    const derived = deriveGraph(graphInput!);
    let laidOutNodes = decorateNodes(layoutGraph(derived.nodes, derived.edges), graphInput!, editable, wireMode);
    // Declare mode: cords, plugs and outlets are never declared — they exist only in the wire pass, so draw them dashed.
    if (editable && !wireMode) {
      laidOutNodes = laidOutNodes.map((n) =>
        n.data.kind === 'cord' || n.data.kind === 'branch' || n.data.kind === 'hub'
          ? { ...n, style: { ...n.style, outline: '1px dashed hsl(var(--heroui-default-300))', outlineOffset: 6, borderRadius: 12 } }
          : n,
      );
    }
    let styledEdges = styleEdges(derived.edges, editable && !wireMode);
    if (overlay) ({ nodes: laidOutNodes, edges: styledEdges } = styleGhosts(laidOutNodes, styledEdges, overlay));
    const labels = Object.fromEntries(laidOutNodes.map((n) => [n.id, n.data.label]));
    return { nodes: laidOutNodes, edges: styledEdges, nodeLabels: labels };
  }, [graphInput, overlay, loaded, editable, wireMode]);

  const refresh = useCallback(async () => {
    if (!id) return;
    try {
      setLoaded(await loadGraph(id));
    } catch (err: any) {
      toast.showError(err?.message || 'Failed to refresh the graph');
    }
  }, [id, toast]);

  const { addPhoto, editor: photoEditor } = useAddItemPhoto({
    deploymentId: id,
    input: loaded?.input,
    season: loaded?.season,
    year: loaded?.year,
    onAdded: refresh,
  });

  async function onApplyProposal() {
    if (!id || !assistant.proposal || zone === 'ALL') return;
    const rows = assistant.proposal.rows.filter((r) => r.valid && assistant.included.has(r.row_id));
    if (rows.length === 0) return;
    setApplying(true);
    setApplyResults({});
    try {
      // Send the effective (placement ∪ legacy connection) list so the replace write keeps what is already lit.
      const lookup = (lightId: string) => (loaded ? effectiveIlluminates(lightId, loaded.input) : []);
      const results = await applyProposal({
        api: { createPlacement, createConnection, updateConnection, removeConnection, updatePlacement },
        deploymentId: id,
        zone,
        rows,
        existingIlluminates: lookup,
        onResult: (rowId, r) => setApplyResults((prev) => ({ ...prev, [rowId]: r })),
      });
      const failed = Object.values(results).some((r) => r.status === 'error');
      if (failed) toast.showError('Some changes were not applied — see the table');
      else toast.showSuccess(`Applied ${rows.length} ${rows.length === 1 ? 'change' : 'changes'}`);
      await refresh();
      await loadStaged();
    } finally {
      setApplying(false);
    }
  }

  function onDiscardProposal() {
    assistant.clearProposal();
    setApplyResults({});
  }

  // Replace a light's illuminates list on its placement (C6, #695). `next` is the full effective list
  // (placement ∪ legacy), so the server's replace keeps everything the builder did not remove.
  const setIlluminates = useCallback(
    async (lightId: string, next: string[], successMessage?: string) => {
      if (!id || !effectiveInput) return;
      try {
        const placement = placementOf(lightId, effectiveInput);
        if (!placement?.placement_id) throw new Error('Declare that light in this zone before recording what it illuminates');
        const deduped = Array.from(new Set(next));
        if (deduped.length > MAX_ILLUMINATES) throw new Error(`A spotlight can illuminate at most ${MAX_ILLUMINATES} decorations`);
        await updatePlacement(id, placement.placement_id, { illuminates: deduped });
        if (successMessage) toast.showSuccess(successMessage);
        await refresh();
      } catch (err: any) {
        toast.showError(err?.message || 'Failed to update illuminates');
      }
    },
    [id, effectiveInput, refresh, toast],
  );

  // Re-parent a connection (C9 move mode). A 409 not_staged from a stale pick shows through the toast.
  const onMove = useCallback(
    async (connectionId: string, fromItemId: string, fromPort: string) => {
      if (!id) return;
      try {
        await moveConnection(id, connectionId, { from_item_id: fromItemId, from_port: fromPort });
        toast.showSuccess('Connection moved');
        await refresh();
      } catch (err: any) {
        toast.showError(err?.message || 'Failed to move the connection');
      }
    },
    [id, refresh, toast],
  );

  // Drag port -> port. Ports are auto-assigned: first free Female_N on the source,
  // Male_1 / Power_Inlet on the target. This is the only path that writes a CONNECTION- record.
  const onConnect = useCallback(
    async (c: Connection) => {
      if (!id || !loaded || !c.source || !c.target) return;
      const input = effectiveInput!;
      try {
        if (c.sourceHandle === 'illum-s') {
          await setIlluminates(c.source, [...effectiveIlluminates(c.source, input), c.target], 'Illuminates added');
          return;
        } else {
          const fromPort = freeFemalePorts(c.source, input)[0];
          const toPort = targetPortFor(input.items[c.target]);
          if (!fromPort || !toPort || zone === 'ALL') throw new Error('No free port available for that connection');
          await createConnection(id, {
            zone_code: zone,
            from_item_id: c.source,
            from_port: fromPort,
            to_item_id: c.target,
            to_port: toPort,
            notes: '',
          });
          toast.showSuccess('Connection created');
        }
        await refresh();
      } catch (err: any) {
        toast.showError(err?.message || 'Failed to connect');
      }
    },
    [id, loaded, effectiveInput, zone, refresh, toast, setIlluminates],
  );

  const isValidConnection = useCallback((c: Connection | Edge) => {
    if (!c.source || !c.target || c.source === c.target) return false;
    // Power handles pair with power handles, illuminates with illuminates — never crossed.
    return c.sourceHandle === 'illum-s' ? c.targetHandle === 'illum-t' : c.targetHandle === 't-t';
  }, []);

  // Derived layout -> controlled React Flow nodes, with any saved/dragged position winning.
  useEffect(() => {
    setFlowNodes(nodes.map((n) => ({ ...n, position: positions[n.id] || n.position })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes]);

  const onNodesChange = useCallback(
    (changes: NodeChange<Node<GraphNodeData>>[]) => setFlowNodes((ns) => applyNodeChanges(changes, ns)),
    [],
  );

  const onNodeDragStop = useCallback(() => {
    if (!id) return;
    const next: Positions = { ...positions };
    flowNodes.forEach((n) => {
      next[n.id] = n.position;
    });
    setPositions(next);
    savePositions(id, next);
  }, [id, positions, flowNodes]);

  // Accessory picker: cords/plugs/adapters are always wire-able without being declared.
  useEffect(() => {
    if (!editable || !id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await searchItems({ season: loaded?.season, connection_building: 'true' });
        const all: GraphItem[] = (res?.data?.items || []).filter(
          (i: any) => i.class === 'Accessory' && i.class_type !== 'Receptacle',
        );
        if (!cancelled) setAccessoryOptions(all);
      } catch (err) {
        console.error('[Schematic] accessory list failed:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editable, id, loaded?.season]);

  // Staged decorations / lights (STAGING record is the staged signal since #470), loaded from the
  // staging endpoint; refreshed after each add so the list shrinks.
  const loadStaged = useCallback(async () => {
    if (!id) return;
    try {
      const res = await getStagingTotes(id);
      const fromTotes = (res?.data?.staged_totes || []).flatMap((t: any) => t.contents_details || []);
      const loose = res?.data?.staged_non_packable || [];
      // #776 C3: staged loose Ready items (no tote) are declarable too.
      const looseReady = res?.data?.staged_loose_ready || [];
      const all: GraphItem[] = [...fromTotes, ...loose, ...looseReady].filter(
        (i: any) => i.class !== 'Accessory' && i.class_type !== 'Receptacle',
      );
      setStagedOptions(all);
    } catch (err) {
      console.error('[Schematic] staged list failed:', err);
    }
  }, [id]);

  useEffect(() => {
    if (editable) loadStaged();
  }, [editable, loadStaged]);

  const availableStaged = useMemo(() => {
    const inUse = fullInput ? itemsInUse(fullInput) : new Set<string>();
    return stagedOptions.filter((s) => !inUse.has(s.id));
  }, [stagedOptions, fullInput]);

  const availableAccessories = useMemo(() => {
    const inUse = fullInput ? itemsInUse(fullInput) : new Set<string>();
    const pinned = new Set(Object.keys(pending));
    return accessoryOptions.filter((a) => !inUse.has(a.id) && !pinned.has(a.id));
  }, [accessoryOptions, fullInput, pending]);

  // Picking a staged decoration / light declares it in the zone being viewed — the same
  // PLACEMENT- write the old Declare tab made, now one click on the graph.
  async function addStaged(itemId: string) {
    if (!id || zone === 'ALL') return;
    setAccessoryQuery('');
    try {
      await createPlacement(id, { zone_code: zone, item_id: itemId, notes: '' });
      await refresh();
      await loadStaged();
    } catch (err: any) {
      toast.showError(err?.message || 'Could not add that item');
    }
  }

  function pickItem(key: string) {
    if (availableStaged.some((s) => s.id === key)) addStaged(key);
    else addAccessory(key);
  }

  function addAccessory(itemId: string) {
    const item = accessoryOptions.find((a) => a.id === itemId);
    if (item && zone !== 'ALL') setPending((prev) => ({ ...prev, [itemId]: { item, zone } }));
    setAccessoryQuery('');
  }

  async function confirmRemove() {
    if (!id || !removeTarget) return;
    setRemoving(true);
    try {
      if (removeTarget.kind === 'declaration') {
        if (!removeTarget.placementId) throw new Error('Declaration not found');
        await updatePlacement(id, removeTarget.placementId, { removal_reason: 'Removed from deployment' });
        setRemoveTarget(null);
        setSelection(null);
        await refresh();
        await loadStaged();
        return;
      }
      if (removeTarget.kind === 'illuminates' && loaded) {
        // Replace the light's list on its placement with the effective list minus the one prop. The
        // server's replace also trims legacy connection entries, so legacy-only targets disappear too.
        const lightId = removeTarget.lightId!;
        const placement = placementOf(lightId, loaded.input);
        const next = effectiveIlluminates(lightId, loaded.input).filter((x) => x !== removeTarget.litId);
        if (placement?.placement_id) {
          await updatePlacement(id, placement.placement_id, { illuminates: next });
        } else {
          // A light that was only ever wired (no declaration): the deprecated connection mode is the only path.
          const legacy = loaded.input.connections.find((c) => c.to_item_id === lightId && (c.illuminates || []).includes(removeTarget.litId!));
          if (!legacy?.connection_id) throw new Error('Illuminates record not found');
          await updateConnection(id, legacy.connection_id, { illuminates: (legacy.illuminates || []).filter((x) => x !== removeTarget.litId) });
        }
      } else {
        const conn = loaded?.input.connections.find((c) => c.connection_id === removeTarget.connectionId);
        if (!conn?.connection_id) throw new Error('Connection not found');
        await removeConnection(id, conn.connection_id);
      }
      setRemoveTarget(null);
      setSelection(null);
      await refresh();
    } catch (err: any) {
      toast.showError(err?.message || 'Failed to remove');
    } finally {
      setRemoving(false);
    }
  }

  // ---- Wire mode (#695): gap list + the DetailPanel's illuminates / move actions --------------------
  const gaps = useMemo(
    () => (wireMode && effectiveInput && zone !== 'ALL' ? computeGaps(effectiveInput) : null),
    [wireMode, effectiveInput, zone],
  );
  const illuminatesOf = useCallback(
    (lightId: string) => (effectiveInput ? effectiveIlluminates(lightId, effectiveInput) : []),
    [effectiveInput],
  );
  const litBy = useCallback(
    (itemId: string) => {
      if (!effectiveInput) return [];
      return Array.from(
        new Set(
          effectiveInput.placements
            .filter((p) => (p.placement_type ?? 'deployment') === 'deployment' && isLight(effectiveInput.items[p.item_id]))
            .map((p) => p.item_id),
        ),
      ).filter((lightId) => effectiveIlluminates(lightId, effectiveInput).includes(itemId));
    },
    [effectiveInput],
  );
  const wireActions = useMemo<WireActions | undefined>(() => {
    if (!wireMode || !effectiveInput || zone === 'ALL') return undefined;
    const input = effectiveInput;
    const nameOf = (itemId: string) => input.items[itemId]?.short_name || nodeLabels[itemId] || itemId;
    return {
      illuminateOptions: (lightId) => {
        const lit = new Set(effectiveIlluminates(lightId, input));
        return input.placements
          .filter(
            (p) =>
              (p.placement_type ?? 'deployment') === 'deployment' &&
              p.item_id !== lightId &&
              input.items[p.item_id]?.class === 'Decoration' &&
              !lit.has(p.item_id),
          )
          .map((p) => ({ id: p.item_id, label: nameOf(p.item_id) }));
      },
      moveSources: (connectionId) => {
        const conn = input.connections.find((c) => c.connection_id === connectionId);
        if (!conn) return [];
        // Never offer the connection's own target or anything downstream of it (a self-connection / loop).
        const downstream = new Set<string>([conn.to_item_id]);
        const queue = [conn.to_item_id];
        while (queue.length) {
          const cur = queue.pop()!;
          input.connections
            .filter((c) => (c.connection_type ?? 'deployment') === 'deployment' && c.from_item_id === cur)
            .forEach((c) => !downstream.has(c.to_item_id) && (downstream.add(c.to_item_id), queue.push(c.to_item_id)));
        }
        const candidates = new Set<string>([
          ...Object.values(input.zones).flatMap((z) => z.receptacle_ids),
          ...input.placements.filter((p) => (p.placement_type ?? 'deployment') === 'deployment').map((p) => p.item_id),
          ...input.connections.flatMap((c) => [c.from_item_id, c.to_item_id]),
          ...(input.pending || []),
        ]);
        return Array.from(candidates)
          .filter((cid) => !downstream.has(cid) && input.items[cid]?.status !== 'Retired')
          .map((cid) => {
            const free = freeFemalePorts(cid, input);
            // The connection's own port frees up when it moves within the same source.
            const ports = cid === conn.from_item_id ? [...free, conn.from_port || ''].filter(Boolean).sort() : free;
            const hub = Object.values(input.zones).some((z) => z.receptacle_ids.includes(cid));
            return { id: cid, label: hub ? nodeLabels[cid] || cid : nameOf(cid), ports };
          })
          .filter((c) => c.ports.length > 0);
      },
      onMove,
      onSetIlluminates: (lightId, next) => setIlluminates(lightId, next),
    };
  }, [wireMode, effectiveInput, zone, nodeLabels, onMove, setIlluminates]);

  function selectGapNode(itemId: string) {
    const node = nodes.find((n) => n.id === itemId);
    if (node) setSelection({ type: 'node', node });
    rf?.fitView({ nodes: [{ id: itemId }], duration: 300, maxZoom: 1.1, padding: 0.6 });
  }

  if (!id) return null;

  return (
    <>
      {!embedded && (
        <>
          <Breadcrumbs
            crumbs={[
              { label: 'Deployments', to: '/' },
              { label: 'Graphs', to: '/graphs' },
              { label: id },
            ]}
          />
          <PageHeader title={id} subtitle={loaded ? undefined : 'Power-topology schematic'} />
        </>
      )}
      {editable && (
        <Tabs
          aria-label="Mode"
          size="sm"
          variant="bordered"
          color="primary"
          className="mb-3"
          selectedKey={mode}
          onSelectionChange={(k) => setMode(String(k) as Mode)}
        >
          <Tab key="declare" title="Declare" data-testid="graph-mode-declare" />
          <Tab key="wire" title="Wire" data-testid="graph-mode-wire" />
        </Tabs>
      )}
      {loaded && zoneTabs.length > 0 && (
        <Tabs
          aria-label="Zone"
          size="sm"
          className="mb-3"
          selectedKey={zone}
          onSelectionChange={(k) => {
            setSelection(null);
            setParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.set('zone', String(k));
                return next;
              },
              { replace: true },
            );
          }}
        >
          {[
            ...zoneTabs.map((z) => (
              <Tab
                key={z.code}
                data-testid={`graph-zone-${z.code}`}
                title={
                  <span className="flex items-center gap-2">
                    {DEPLOYMENT_CONFIG.ZONES.find((d) => d.zone_code === z.code)?.zone_name || z.code}
                    <Chip size="sm" variant="flat">
                      {z.items}
                    </Chip>
                    {wireMode && z.toWire > 0 && (
                      <Chip size="sm" variant="flat" color="warning">
                        {z.toWire} to wire
                      </Chip>
                    )}
                  </span>
                }
              />
            )),
            ...(editable ? [] : [<Tab key="ALL" title="All zones" data-testid="graph-zone-ALL" />]),
          ]}
        </Tabs>
      )}
      {editable && (
        <p className="mb-3 text-sm text-default-500">
          {wireMode
            ? 'Wire pass: drag from an outlet or cord\u2019s bottom handle to a declared item\u2019s top handle to connect them, and from a light\u2019s right handle to a prop\u2019s left handle to mark what it illuminates. Select an item to move a connection or assign decorations. The gap list shows what is left; it never blocks completing. Cords, plugs and adapters are added here and never declared.'
            : 'Declare: use Add to set up staged items in this zone and attach photos. Wiring and illumination happen in the Wire pass once everything is set up. Select an item to inspect it.'}
        </p>
      )}
      {editable && (
        <Autocomplete
          label={`Add manually to ${DEPLOYMENT_CONFIG.ZONES.find((d) => d.zone_code === zone)?.zone_name || 'zone'}`}
          placeholder="Search staged decorations and lights, or cords and plugs…"
          size="sm"
          className="mb-3 max-w-md"
          inputValue={accessoryQuery}
          onInputChange={setAccessoryQuery}
          selectedKey={null}
          onSelectionChange={(k) => k && pickItem(String(k))}
          data-testid="graph-add-item"
        >
          <AutocompleteSection title="Staged — adding one sets it up in this zone">
            {availableStaged.map((s) => (
              <AutocompleteItem key={s.id} textValue={`${s.short_name || s.id} ${s.id}`}>
                {s.short_name || s.id} <span className="text-xs text-default-400">{s.class_type}</span>
              </AutocompleteItem>
            ))}
          </AutocompleteSection>
          <AutocompleteSection title="Cords, plugs and adapters (wire pass)">
            {(wireMode ? availableAccessories : []).map((a) => (
              <AutocompleteItem key={a.id} textValue={`${a.short_name || a.id} ${a.id}`}>
                {a.short_name || a.id} <span className="text-xs text-default-400">{a.class_type}</span>
              </AutocompleteItem>
            ))}
          </AutocompleteSection>
        </Autocomplete>
      )}
      {wireMode && itemsAdminUrl && (
        <p className="mb-3 text-sm text-default-500">
          Missing an item?{' '}
          <HeroLink href={`${itemsAdminUrl}/create`} isExternal size="sm" data-testid="graph-create-item">
            Create it in Items
          </HeroLink>
          , then stage it from the offered prompt.
        </p>
      )}

      <div className="flex flex-col-reverse gap-4 lg:flex-row" data-testid="graph-workspace">
        <div className="min-w-0 flex-1">
      {loading ? (
        <LoadingState label="Loading schematic…" />
      ) : error ? (
        <ErrorState message={error} />
      ) : !loaded || nodes.length === 0 ? (
        <EmptyState
          icon="📊"
          title="No topology data for this deployment yet"
          message={embedded ? 'Use Add to put staged items into this zone' : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
          <div className="order-2 lg:order-1">
            <GraphLegend />
          </div>

          <div className="order-1 min-w-0 lg:order-2">
          <div className="h-[600px] rounded-medium border border-default-200">
            <div className="flex items-center justify-end border-b border-default-200 p-2">
              <ModeChip mode={loaded.mode} />
            </div>
            <div className="h-[calc(100%-45px)]">
              <ReactFlow
                nodes={flowNodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onNodeDragStop={onNodeDragStop}
                nodeTypes={nodeTypes}
                onInit={setRf}
                onNodeClick={(_, node) => setSelection({ type: 'node', node: node as Node<GraphNodeData> })}
                onEdgeClick={(_, edge) => setSelection({ type: 'edge', edge: edge as Edge<GraphEdgeData> })}
                onPaneClick={() => setSelection(null)}
                nodesConnectable={editable}
                onConnect={onConnect}
                isValidConnection={isValidConnection}
                deleteKeyCode={null}
                fitView
                fitViewOptions={{ padding: 0.2 }}
                nodesDraggable
                zoomOnScroll
                panOnDrag
              >
                <Background />
                <Controls />
              </ReactFlow>
            </div>
          </div>

          {gaps && (
            <Card className="mt-4" shadow="none" data-testid="graph-gap-list">
              <CardHeader className="flex items-center justify-between gap-2 border-b border-default-200">
                <h3 className="text-sm font-semibold text-foreground">Gap list</h3>
                <Chip size="sm" variant="flat" color={gaps.notWired.length + gaps.notAssigned.length ? 'warning' : 'success'}>
                  {gaps.notWired.length + gaps.notAssigned.length} to wire
                </Chip>
              </CardHeader>
              <CardBody>
                {gaps.notWired.length + gaps.notAssigned.length === 0 ? (
                  <EmptyState icon="✅" title="Nothing left to wire" message="Every powered item has a path to an outlet and every spotlight lights something." />
                ) : (
                  <Listbox
                    aria-label="Wire-pass gaps"
                    onAction={(key) => selectGapNode(String(key).split(':').slice(1).join(':'))}
                    emptyContent={null}
                  >
                    {[
                      ...(gaps.notWired.length
                        ? [
                            <ListboxSection key="not-wired" title="Not yet wired" showDivider={gaps.notAssigned.length > 0}>
                              {gaps.notWired.map((itemId) => (
                                <ListboxItem
                                  key={`not-wired:${itemId}`}
                                  textValue={nodeLabels[itemId] || itemId}
                                  endContent={<StatusChip value="not-wired" colorMap={GAP_KIND_COLORS} label={GAP_KIND_LABELS['not-wired']} />}
                                  data-testid={`gap-not-wired-${itemId}`}
                                >
                                  {nodeLabels[itemId] || itemId}
                                </ListboxItem>
                              ))}
                            </ListboxSection>,
                          ]
                        : []),
                      ...(gaps.notAssigned.length
                        ? [
                            <ListboxSection key="not-assigned" title="Not yet assigned">
                              {gaps.notAssigned.map((itemId) => (
                                <ListboxItem
                                  key={`not-assigned:${itemId}`}
                                  textValue={nodeLabels[itemId] || itemId}
                                  endContent={<StatusChip value="not-assigned" colorMap={GAP_KIND_COLORS} label={GAP_KIND_LABELS['not-assigned']} />}
                                  data-testid={`gap-not-assigned-${itemId}`}
                                >
                                  {nodeLabels[itemId] || itemId}
                                </ListboxItem>
                              ))}
                            </ListboxSection>,
                          ]
                        : []),
                    ]}
                  </Listbox>
                )}
              </CardBody>
            </Card>
          )}

          <div className="mt-4" data-testid="graph-detail-panel">
            <DetailPanel
              selection={selection}
              connections={effectiveInput!.connections}
              placements={effectiveInput!.placements}
              nodeLabels={nodeLabels}
              illuminatesOf={illuminatesOf}
              litBy={litBy}
              wire={wireActions}
              onRemove={editable ? (req) => setRemoveTarget(req) : undefined}
              onAddPhoto={editable ? addPhoto : undefined}
            />
          </div>
          </div>
        </div>
      )}
        </div>
        {assistantEnabled && (
          <AssistantPanel
            assistant={assistant}
            zoneName={DEPLOYMENT_CONFIG.ZONES.find((d) => d.zone_code === zone)?.zone_name || zone}
            open={!!panelOpen}
            onOpenChange={setAssistantOpenSaved}
            busyApplying={applying}
          />
        )}
      </div>
      {assistantEnabled && assistant.proposal && (
        <div ref={reviewRef}>
          <ProposalReview
            proposal={assistant.proposal}
            included={assistant.included}
            results={applyResults}
            applying={applying}
            onToggle={assistant.toggle}
            onApply={onApplyProposal}
            onDiscard={onDiscardProposal}
            labelFor={labelFor}
          />
        </div>
      )}
      {photoEditor}
      <ConfirmDialog
        isOpen={!!removeTarget}
        title={
          removeTarget?.kind === 'illuminates'
            ? 'Remove illuminates?'
            : removeTarget?.kind === 'declaration'
              ? 'Remove from deployment?'
              : 'Remove connection?'
        }
        body={
          <>
            <p className="font-medium">{removeTarget?.description}</p>
            <p className="mt-2 text-sm">
              {removeTarget?.kind === 'illuminates'
                ? 'The prop stays set up; it just stops being marked as lit by this light.'
                : removeTarget?.kind === 'declaration'
                  ? 'The item stays staged and can be added again.'
                  : 'This deletes the connection. Both items stay in the zone and become wire-able again.'}
            </p>
          </>
        }
        confirmLabel="Remove"
        isDestructive
        isLoading={removing}
        onConfirm={confirmRemove}
        onClose={() => setRemoveTarget(null)}
        confirmTestId="graph-edge-remove-confirm"
      />
    </>
  );
}
