import { useEffect, useMemo, useState } from 'react';
import type { Node, Edge } from '@xyflow/react';
import { Button, Select, SelectItem } from '@heroui/react';
import { Camera, X } from 'lucide-react';
import { nodeIcon } from './graphIcons';
import { PhotoLightbox, type LightboxPhoto, SpookyImage, photoUrls } from '@spookydecs/ui';
import { fetchImageById } from '../../api/deploymentsApi';
import type { GraphConnection, GraphPlacement, GraphNodeData, GraphEdgeData } from '../../lib/graphDerivation';
import { MAX_ILLUMINATES } from '../../lib/illuminates';

export type GraphSelection =
  | { type: 'node'; node: Node<GraphNodeData> }
  | { type: 'edge'; edge: Edge<GraphEdgeData> }
  | null;

/** Something the side panel can ask the page to delete (always confirmed by the page). */
export interface RemoveRequest {
  /** 'connection' hard-deletes the record; 'illuminates' drops one prop from a light's list (written on
   *  the light's placement, #695); 'declaration' takes an item out of the deployment (soft-removes its placement). */
  kind: 'connection' | 'illuminates' | 'declaration';
  connectionId?: string;
  placementId?: string;
  /** illuminates: the light and the lit prop. */
  lightId?: string;
  litId?: string;
  description: string;
}

/** Wire-mode actions (#695). Absent in Declare mode and in read-only views, which hides every wiring control. */
export interface WireActions {
  illuminateOptions(lightId: string): { id: string; label: string }[];
  /** Sources a connection could be re-parented onto, with their free ports (never a self-connection). */
  moveSources(connectionId: string): { id: string; label: string; ports: string[] }[];
  onMove(connectionId: string, fromItemId: string, fromPort: string): Promise<void>;
  onSetIlluminates(lightId: string, next: string[]): Promise<void>;
}

interface DetailContext {
  connections: GraphConnection[];
  placements: GraphPlacement[];
  /** id -> display label, covers every node kind (hub/load/branch/placeholder). */
  nodeLabels: Record<string, string>;
  /** Effective (placement ∪ legacy connection) illuminates of a light — the dual-read union (#695). */
  illuminatesOf: (lightId: string) => string[];
  /** Lights whose effective list contains this item. */
  litBy: (itemId: string) => string[];
  wire?: WireActions;
}

/** Re-parent one connection: pick a new source and one of its free ports (C9 move mode, #695). */
function MoveConnection({ connection, ctx }: { connection: GraphConnection; ctx: DetailContext }) {
  const sources = useMemo(() => ctx.wire!.moveSources(connection.connection_id!), [ctx.wire, connection.connection_id]);
  const [sourceId, setSourceId] = useState<string>('');
  const [port, setPort] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const ports = sources.find((x) => x.id === sourceId)?.ports ?? [];
  if (sources.length === 0) return <p className="text-xs text-default-400">No other source has a free port to move this connection to.</p>;
  return (
    <div className="flex flex-col gap-2" data-testid="graph-move">
      <span className="text-sm text-default-500">Move connection</span>
      <Select
        label="New source"
        size="sm"
        selectedKeys={sourceId ? [sourceId] : []}
        onSelectionChange={(keys) => {
          const id = String(Array.from(keys)[0] ?? '');
          setSourceId(id);
          setPort(sources.find((x) => x.id === id)?.ports[0] ?? '');
        }}
        data-testid="graph-move-source"
      >
        {sources.map((x) => (
          <SelectItem key={x.id} textValue={x.label}>
            {x.label}
          </SelectItem>
        ))}
      </Select>
      <Select
        label="Port"
        size="sm"
        isDisabled={!sourceId}
        selectedKeys={port ? [port] : []}
        onSelectionChange={(keys) => setPort(String(Array.from(keys)[0] ?? ''))}
        data-testid="graph-move-port"
      >
        {ports.map((pt) => (
          <SelectItem key={pt}>{pt}</SelectItem>
        ))}
      </Select>
      <Button
        size="sm"
        color="primary"
        variant="flat"
        className="self-start"
        isDisabled={!sourceId || !port}
        isLoading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await ctx.wire!.onMove(connection.connection_id!, sourceId, port);
          } finally {
            setBusy(false);
          }
        }}
        data-testid="graph-move-apply"
      >
        Move
      </Button>
    </div>
  );
}

/** Touch-friendly path to assign what a light illuminates (the drag handle is the desktop path). */
function AddDecoration({ lightId, ctx }: { lightId: string; ctx: DetailContext }) {
  const options = ctx.wire!.illuminateOptions(lightId);
  const current = ctx.illuminatesOf(lightId);
  if (options.length === 0) return null;
  return (
    <Select
      label="Add decoration"
      size="sm"
      selectedKeys={[]}
      onSelectionChange={(keys) => {
        const id = String(Array.from(keys)[0] ?? '');
        if (id) ctx.wire!.onSetIlluminates(lightId, [...current, id]);
      }}
      data-testid="graph-add-decoration"
    >
      {options.map((o) => (
        <SelectItem key={o.id} textValue={o.label}>
          {o.label}
        </SelectItem>
      ))}
    </Select>
  );
}

function DefRow({ label, value }: { label: string; value?: string | number | null }) {
  if (value == null || value === '') return null;
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-default-500">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  );
}

function formatDateTime(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

async function resolvePhotos(photoIds: string[] | undefined): Promise<LightboxPhoto[]> {
  if (!photoIds || photoIds.length === 0) return [];
  const results = await Promise.all(
    photoIds.map((id) => fetchImageById(id).catch(() => null)),
  );
  return results
    .filter((r): r is any => !!r?.cloudfront_url)
    .map((r) => ({ url: r.cloudfront_url, thumbUrl: r.thumb_cloudfront_url || r.cloudfront_url }));
}

function LabeledList({
  label,
  items,
}: {
  label: string;
  items: { id: string; text: string; onRemove?: () => void; removeLabel?: string }[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-default-500">{label}</span>
      <div className="flex flex-col gap-1">
        {items.map((it) => (
          <div key={it.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs text-foreground">{it.text}</span>
            {it.onRemove && (
              <Button
                isIconOnly
                size="sm"
                variant="light"
                color="danger"
                aria-label={it.removeLabel || 'Remove'}
                onPress={it.onRemove}
                data-testid="graph-row-remove"
              >
                <X size={14} />
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Every connection/placement touching this node, split by direction. */
function connectionsForNode(nodeId: string, ctx: DetailContext) {
  const incoming = ctx.connections.filter((c) => c.to_item_id === nodeId);
  const outgoing = ctx.connections.filter((c) => c.from_item_id === nodeId);
  const placement = ctx.placements.find((p) => p.item_id === nodeId);
  return { incoming, outgoing, placement };
}

function NodeDetail({
  node,
  ctx,
  onRemove,
  onAddPhoto,
}: {
  node: Node<GraphNodeData>;
  ctx: DetailContext;
  onRemove?: (req: RemoveRequest) => void;
  onAddPhoto?: (itemId: string) => void;
}) {
  const { data } = node;
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [declaredPhotos, setDeclaredPhotos] = useState<LightboxPhoto[]>([]);
  // Deployment photos live on the item's declaration (PLACEMENT- photo_ids) or, for an item that was
  // wired without ever being declared, on its inbound connection. Show both, de-duplicated (#638, #639).
  const photoKey = useMemo(() => {
    const ids = [
      ...(ctx.placements.find((p) => p.item_id === node.id)?.photo_ids || []),
      ...ctx.connections.filter((c) => c.to_item_id === node.id).flatMap((c) => c.photo_ids || []),
    ];
    return Array.from(new Set(ids)).join(',');
  }, [ctx.placements, ctx.connections, node.id]);

  useEffect(() => {
    let cancelled = false;
    setDeclaredPhotos([]);
    resolvePhotos(photoKey ? photoKey.split(',') : []).then((p) => {
      if (!cancelled) setDeclaredPhotos(p);
    });
    return () => {
      cancelled = true;
    };
  }, [photoKey]);

  useEffect(() => {
    let cancelled = false;
    setPhotoUrl(null);
    const photoId = data.item?.images?.primary_photo_id;
    if (!photoId) return;
    fetchImageById(photoId)
      .then((r) => {
        if (!cancelled && r?.cloudfront_url) setPhotoUrl(r.cloudfront_url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [data.item?.images?.primary_photo_id]);

  if (data.kind === 'hub') {
    return (
      <div className="flex max-w-xl flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">{data.label}</h3>
        <p className="text-xs text-default-500">Circuit source — synthetic zone outlet, not an item.</p>
        <DefRow label="Zone" value={data.zone?.zone_name} />
        <DefRow label="Receptacle ID" value={node.id} />
        <DefRow label="Rollup" value={data.rollupAmps != null ? `${data.rollupAmps}A` : undefined} />
      </div>
    );
  }

  if (data.kind === 'placeholder') {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">{node.id}</h3>
        <p className="text-xs text-default-500">
          This item no longer exists — it was likely deleted after this graph was last derived.
        </p>
      </div>
    );
  }

  const item = data.item;
  const { incoming, outgoing, placement } = connectionsForNode(node.id, ctx);
  const deployedAt = formatDateTime(incoming[0]?.connected_at || placement?.placed_at);
  // A light's illuminates list is the dual-read union (placement list ∪ legacy connection list, #695).
  const isLightNode = data.kind === 'light';
  const illuminates = isLightNode ? ctx.illuminatesOf(node.id) : [];
  const lightsHere = ctx.litBy(node.id);
  const wired = !!ctx.wire; // Wire mode only: wiring edits (illuminates, move, disconnect)

  const nameOf = (id: string) => ctx.nodeLabels[id] || id;
  const removeConn = (c: GraphConnection) =>
    wired && onRemove && c.connection_id
      ? () =>
          onRemove({
            kind: 'connection',
            connectionId: c.connection_id!,
            description: `${nameOf(c.from_item_id)} → ${nameOf(c.to_item_id)}`,
          })
      : undefined;

  const incomingRows = incoming.map((c) => ({
    id: c.connection_id || c.from_item_id,
    text: `← ${nameOf(c.from_item_id)}${c.from_port ? ` (${c.from_port})` : ''}`,
    onRemove: removeConn(c),
    removeLabel: 'Remove this connection',
  }));
  const outgoingRows = outgoing.map((c) => ({
    id: c.connection_id || c.to_item_id,
    text: `→ ${nameOf(c.to_item_id)}${c.to_port ? ` (${c.to_port})` : ''}`,
    onRemove: removeConn(c),
    removeLabel: 'Remove this connection',
  }));
  // Each lit prop is removable alone; the write replaces the light's placement list (C6).
  const illuminatesRows = illuminates.map((litId) => ({
    id: litId,
    text: `💡 ${nameOf(litId)}`,
    onRemove:
      wired && onRemove
        ? () =>
            onRemove({
              kind: 'illuminates',
              lightId: node.id,
              litId,
              description: `${nameOf(node.id)} no longer lights ${nameOf(litId)}`,
            })
        : undefined,
    removeLabel: 'Stop illuminating',
  }));
  const litByRows = lightsHere.map((lightId) => ({
    id: lightId,
    text: `💡 ${nameOf(lightId)}`,
    onRemove:
      wired && onRemove
        ? () =>
            onRemove({
              kind: 'illuminates',
              lightId,
              litId: node.id,
              description: `${nameOf(lightId)} no longer lights ${nameOf(node.id)}`,
            })
        : undefined,
    removeLabel: 'Stop illuminating',
  }));

  return (
    <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        {photoUrl || declaredPhotos[0]?.url ? (
          <SpookyImage {...photoUrls({ url: photoUrl || declaredPhotos[0]?.url, thumbUrl: declaredPhotos[0]?.thumbUrl })} alt={data.label} ratio="auto" fit="cover" className="h-32 w-full rounded-medium" />
        ) : (
          <div className="flex h-32 items-center justify-center rounded-medium bg-default-100 text-default-400">
            {(() => {
              const Icon = nodeIcon(data);
              return <Icon size={48} strokeWidth={1.5} aria-hidden />;
            })()}
          </div>
        )}
        <h3 className="text-sm font-semibold text-foreground">{data.label}</h3>
        {declaredPhotos.length > 0 && (
          <div className="flex flex-col gap-1" data-testid="graph-deployment-photos">
            <span className="text-xs text-default-500">Deployment photos ({declaredPhotos.length})</span>
            <PhotoLightbox photos={declaredPhotos} className="grid grid-cols-3 gap-2" thumbnailClassName="h-14 w-full rounded-medium object-cover" />
          </div>
        )}
        {(onAddPhoto || onRemove) && (
          <div className="flex flex-col gap-2">
            {onAddPhoto && (placement || incoming.length > 0) && (
              <Button size="sm" variant="flat" startContent={<Camera size={14} />} onPress={() => onAddPhoto(node.id)} data-testid="graph-add-photo">
                Add photo
              </Button>
            )}
            {onRemove && placement?.placement_id && (
              incoming.length === 0 && outgoing.length === 0 ? (
                <Button
                  size="sm"
                  color="danger"
                  variant="flat"
                  onPress={() =>
                    onRemove({
                      kind: 'declaration',
                      placementId: placement.placement_id!,
                      description: `Take ${nameOf(node.id)} out of this deployment`,
                    })
                  }
                  data-testid="graph-remove-declared"
                >
                  Remove from deployment
                </Button>
              ) : (
                <p className="text-xs text-default-400">Disconnect this item first (in Wire mode) to remove it from the deployment.</p>
              )
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <DefRow label="Class type" value={data.classType} />
        <DefRow label="Status" value={item?.status} />
        {data.hasPowerData ? (
          <>
            <DefRow label="Amps" value={item?.power_data?.amps} />
            <DefRow label="Watts" value={item?.power_data?.watts} />
          </>
        ) : (
          <p className="text-xs text-default-400">No power_data recorded for this item.</p>
        )}
        <DefRow label="Male ends" value={item?.male_ends} />
        <DefRow label="Female ends" value={item?.female_ends} />
        <DefRow label="Length" value={item?.length} />
        <DefRow label="Load through" value={data.throughAmps ? `${data.throughAmps}A` : undefined} />
        <DefRow label="Deployed" value={deployedAt} />
      </div>

      <div className="flex flex-col gap-2">
        <LabeledList label="Illuminates" items={illuminatesRows} />
        <LabeledList label="Illuminated by" items={litByRows} />
        {wired && isLightNode && (
          placement ? (
            illuminates.length < MAX_ILLUMINATES ? (
              <AddDecoration lightId={node.id} ctx={ctx} />
            ) : (
              <p className="text-xs text-default-400">This light illuminates the maximum of {MAX_ILLUMINATES} decorations.</p>
            )
          ) : (
            <p className="text-xs text-default-400">Declare this light in the zone to record what it illuminates.</p>
          )
        )}
        <LabeledList label="Incoming connections" items={incomingRows} />
        <LabeledList label="Outgoing connections" items={outgoingRows} />
        {wired && incoming.length === 1 && incoming[0].connection_id && <MoveConnection key={incoming[0].connection_id} connection={incoming[0]} ctx={ctx} />}
      </div>
    </div>
  );
}

function EdgeDetail({
  edge,
  ctx,
  onRemove,
}: {
  edge: Edge<GraphEdgeData>;
  ctx: DetailContext;
  onRemove?: (req: RemoveRequest) => void;
}) {
  const [photos, setPhotos] = useState<LightboxPhoto[]>([]);
  const photoIds = edge.data?.connection?.photo_ids;

  useEffect(() => {
    let cancelled = false;
    setPhotos([]);
    resolvePhotos(photoIds).then((p) => {
      if (!cancelled) setPhotos(p);
    });
    return () => {
      cancelled = true;
    };
  }, [photoIds]);

  const conn = edge.data?.connection;
  const when = formatDateTime(conn?.connected_at);

  if (edge.data?.kind === 'illuminates') {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">Illuminates</h3>
        <p className="text-xs text-default-500">
          {ctx.nodeLabels[edge.source] || edge.source} lights {ctx.nodeLabels[edge.target] || edge.target}.
        </p>
        {onRemove && (
          <Button
            size="sm"
            color="danger"
            variant="flat"
            onPress={() =>
              onRemove({
                kind: 'illuminates',
                lightId: edge.data?.lightId || edge.source,
                litId: edge.data?.litId || edge.target,
                description: `${ctx.nodeLabels[edge.source] || edge.source} no longer lights ${ctx.nodeLabels[edge.target] || edge.target}`,
              })
            }
            data-testid="graph-edge-remove"
          >
            Remove illuminates
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">Connection</h3>
        <DefRow label="From port" value={conn?.from_port} />
        <DefRow label="To port" value={conn?.to_port} />
        <DefRow label="Zone" value={conn?.zone_code} />
        <DefRow label="Signal" value={edge.data?.label} />
        <DefRow label="Deployed" value={when} />
      </div>
      <div className="flex flex-col gap-2">
        {photos.length > 0 ? (
          <PhotoLightbox photos={photos} className="grid grid-cols-3 gap-2" thumbnailClassName="h-16 w-full rounded-medium object-cover" />
        ) : (
          <p className="text-xs text-default-400">No photos recorded for this connection.</p>
        )}
        {onRemove && (
          <Button
            size="sm"
            color="danger"
            variant="flat"
            className="self-start"
            onPress={() =>
              onRemove({
                kind: 'connection',
                connectionId: conn?.connection_id || '',
                description: `${ctx.nodeLabels[edge.source] || edge.source} → ${ctx.nodeLabels[edge.target] || edge.target}`,
              })
            }
            data-testid="graph-edge-remove"
          >
            Remove connection
          </Button>
        )}
      </div>
    </div>
  );
}

/** Persistent detail panel under the graph — not a modal/Drawer (#466 plan §2a). */
export default function DetailPanel({
  selection,
  connections,
  placements,
  nodeLabels,
  illuminatesOf,
  litBy,
  wire,
  onRemove,
  onAddPhoto,
}: {
  selection: GraphSelection;
  /** Present only in authoring mode — attaches a photo to a declared / wired item. */
  onAddPhoto?: (itemId: string) => void;
  /** Present only in authoring mode — enables the remove buttons on node and edge details. */
  onRemove?: (req: RemoveRequest) => void;
} & DetailContext) {
  if (!selection) {
    return (
      <div className="flex items-center justify-center rounded-medium border border-dashed border-default-200 p-5 text-center text-sm text-default-400">
        Click a node or edge to preview its item photo and power_data…
      </div>
    );
  }

  const ctx: DetailContext = { connections, placements, nodeLabels, illuminatesOf, litBy, wire };

  return (
    <div className="rounded-medium border border-default-200 p-4">
      {selection.type === 'node' ? (
        <NodeDetail node={selection.node} ctx={ctx} onRemove={onRemove} onAddPhoto={onAddPhoto} />
      ) : (
        <EdgeDetail edge={selection.edge} ctx={ctx} onRemove={wire ? onRemove : undefined} />
      )}
    </div>
  );
}
