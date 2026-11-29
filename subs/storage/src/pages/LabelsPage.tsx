import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, ButtonGroup, Input } from '@heroui/react';
import { Printer, Plus, X, GripVertical, FilePlus2, RotateCw, Trash2 } from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Breadcrumbs, PageHeader, LoadingState, ErrorState, EmptyState, Typography, SeasonChip } from '@spookydecs/ui';
import { storageAPI } from '../api/storageApi';
import type { StorageUnit } from '../config/storageConfig';
import { LabelTemplate, LABEL_H_IN, LABEL_W_IN } from '../components/LabelTemplate';
import { LidLabelTemplate, LID_W_IN, LID_H_IN } from '../components/LidLabelTemplate';
import { AVERY_5889, AVERY_8167, type LabelKind } from '../lib/averySheet';
import { readQueue, writeQueue } from '../lib/labelQueue';
import { nextTurn, turnProps, TURN_LABEL, encodeSlot, decodeSlot, type LabelTurn, type Slot } from '../lib/labelTurn';
import type { LabelItem } from '../lib/labelContents';

const POOL_PREFIX = 'pool:';
const ITEM_PREFIX = 'item:';
const SLOT_PREFIX = 'slot:';
const POOL_DROP = 'pool-drop';
const PREVIEW_SCALE = 0.7;
const SLOT_NAMES = ['Top', 'Bottom'];
// Side labels are usually stuck on two faces of a tote, so each add places a pair by default.
const COPIES_KEY = 'storage.labelCopies.v1';
const DEFAULT_COPIES = 2;
const MAX_COPIES = 10;

function loadCopies(): number {
  try {
    const n = Math.floor(Number(localStorage.getItem(COPIES_KEY)));
    if (n >= 1 && n <= MAX_COPIES) return n;
  } catch {
    /* storage unavailable — use default */
  }
  return DEFAULT_COPIES;
}

interface Offsets {
  x: number;
  y: number;
  gap: number;
  inset: number; // safe inset from the card edge, so content stays inside the perforation
}
// Defaults come from Avery's template. These are *adjustments* people tune per printer,
// so the inputs show the absolute position but start at the template values.
// inset 0.125in: a torn card measured ~5.95 x 3.9in from a photo of a real print (#707), i.e. the perforation
// sits ~0.03-0.05in inside Avery's 6x4 outline; the rest covers printer drift. Re-measure with a ruler to tighten.
const DEFAULT_OFFSETS: Offsets = { x: AVERY_5889.left, y: AVERY_5889.top, gap: AVERY_5889.gap, inset: 0.125 };
const slotTop = (base: number, i: number, gap: number) => base + i * (LABEL_H_IN + gap);
const OFFSETS_KEY = 'storage.labelOffsets.v4';
// Lid labels (#716) tune separately: rows touch on 8167, so the inset is small and only x/y nudges apply.
const LID_DEFAULT_OFFSETS: Offsets = { x: AVERY_8167.left, y: AVERY_8167.top, gap: 0, inset: 0.03 };
const LID_OFFSETS_KEY = 'storage.lidLabelOffsets.v1';
const LID_PREVIEW_SCALE = 0.9;

const perPageOf = (kind: LabelKind) => (kind === 'lid' ? AVERY_8167.perPage : AVERY_5889.perPage);
const labelSize = (kind: LabelKind) => (kind === 'lid' ? { w: LID_W_IN, h: LID_H_IN } : { w: LABEL_W_IN, h: LABEL_H_IN });
/** Top-left of cell `ci` (0-based within a sheet) in inches. Side: two stacked cards. Lid: 4x20 grid, row-major. */
function cellPos(kind: LabelKind, ci: number, off: Offsets) {
  if (kind === 'lid') return { left: off.x + (ci % AVERY_8167.cols) * AVERY_8167.pitchX, top: off.y + Math.floor(ci / AVERY_8167.cols) * AVERY_8167.pitchY };
  return { left: off.x, top: slotTop(off.y, ci, off.gap) };
}

function loadOffsets(key = OFFSETS_KEY, defaults = DEFAULT_OFFSETS): Offsets {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return { ...defaults, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable — use defaults */
  }
  return defaults;
}


/** Slots are the model: index 2n = top card of sheet n, 2n+1 = bottom. null = blank card. */
function normalize(slots: Slot[], perPage: number = AVERY_5889.perPage): Slot[] {
  const out = [...slots];
  while (out.length < perPage || out.length % perPage !== 0) out.push(null);
  return out;
}

function PoolRow({ unit, onAdd, onSheet }: { unit: StorageUnit; onAdd: () => void; onSheet: number }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: POOL_PREFIX + unit.id });
  return (
    <div
      ref={setNodeRef}
      className={`flex items-center gap-2 rounded-large border border-divider px-3 py-2 ${isDragging ? 'opacity-40' : ''} ${onSheet > 0 ? 'bg-primary/10' : 'bg-content1'}`}
      data-testid={`pool-${unit.id}`}
    >
      <button type="button" className="cursor-grab text-default-400" aria-label={`Drag ${unit.short_name}`} {...attributes} {...listeners}>
        <GripVertical size={16} />
      </button>
      <div className="min-w-0 flex-1">
        <Typography type="body-sm" as="div" className="truncate text-foreground">{unit.short_name}</Typography>
        <Typography type="body-xs" as="div" className="truncate font-mono text-default-500">{unit.id}{onSheet > 0 ? ` · ×${onSheet} on sheet` : ''}</Typography>
      </div>
      <SeasonChip value={String(unit.season ?? '')} label={String(unit.season ?? '—')} />
      <Button isIconOnly size="sm" variant="flat" aria-label={`Add ${unit.short_name}`} onPress={onAdd}>
        <Plus size={16} />
      </Button>
    </div>
  );
}

/** One card position on a sheet: a drop target; when filled, also draggable to another slot. */
function SheetSlot({
  kind,
  index,
  unit,
  contents,
  inset,
  offsets,
  turn,
  onRotate,
  onRemove,
}: {
  kind: LabelKind;
  index: number;
  unit: StorageUnit | null;
  contents: LabelItem[] | null;
  inset: number;
  offsets: Offsets;
  turn: LabelTurn;
  onRotate: () => void;
  onRemove: () => void;
}) {
  const ci = index % perPageOf(kind);
  const lid = kind === 'lid';
  const size = labelSize(kind);
  const pos = cellPos(kind, ci, offsets);
  const drop = useDroppable({ id: SLOT_PREFIX + index });
  const drag = useDraggable({ id: ITEM_PREFIX + index, disabled: !unit });
  return (
    <div
      ref={(node) => {
        drop.setNodeRef(node);
        drag.setNodeRef(node);
      }}
      className={`absolute ${drag.isDragging ? 'opacity-40' : ''} ${unit ? '' : `border-2 border-dashed ${drop.isOver ? 'border-primary bg-primary-50' : 'border-default-300'}`} ${unit && drop.isOver ? 'outline outline-4 outline-primary' : ''}`}
      style={{ left: `${pos.left}in`, top: `${pos.top}in`, width: `${size.w}in`, height: `${size.h}in` }}
      data-testid={`slot-${index}`}
      {...(lid && unit ? { ...drag.attributes, ...drag.listeners } : {})}
    >
      {unit && lid ? (
        <>
          <LidLabelTemplate unit={unit} inset={inset} />
          <button
            type="button"
            className="absolute right-[0.02in] top-[0.02in] flex h-[0.14in] w-[0.14in] items-center justify-center rounded-full bg-neutral-900/80 text-white"
            aria-label={`Remove ${unit.short_name}`}
            data-testid={`remove-${unit.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onRemove}
          >
            <X className="h-[0.1in] w-[0.1in]" />
          </button>
        </>
      ) : unit ? (
        <>
          <LabelTemplate unit={unit} contents={contents} inset={inset} {...turnProps(turn)} />
          <div className="absolute right-[0.1in] top-[0.1in] flex gap-[0.08in]">
            <button
              type="button"
              className="flex h-[0.4in] w-[0.4in] items-center justify-center rounded bg-neutral-900/80 text-white"
              aria-label={`Rotate ${unit.short_name} label, now ${TURN_LABEL[turn]}`}
              data-testid={`rotate-${index}`}
              onClick={onRotate}
            >
              <RotateCw className="h-[0.28in] w-[0.28in]" />
            </button>
            <button
              type="button"
              className="flex h-[0.4in] w-[0.4in] cursor-grab items-center justify-center rounded bg-neutral-900/80 text-white"
              aria-label={`Move ${unit.short_name}`}
              {...drag.attributes}
              {...drag.listeners}
            >
              <GripVertical className="h-[0.28in] w-[0.28in]" />
            </button>
            <button
              type="button"
              className="flex h-[0.4in] w-[0.4in] items-center justify-center rounded bg-neutral-900/80 text-white"
              aria-label={`Remove ${unit.short_name}`}
              data-testid={`remove-${unit.id}`}
              onClick={onRemove}
            >
              <X className="h-[0.28in] w-[0.28in]" />
            </button>
          </div>
        </>
      ) : (
        <div className={`flex h-full items-center justify-center text-neutral-500 ${lid ? 'text-[7pt]' : 'text-[16pt]'}`}>
          {lid ? 'blank' : 'Blank card · drop a label here'}
        </div>
      )}
    </div>
  );
}

/** Real-size print pages: only pages that have at least one label, blank slots left empty. */
function PrintPages({
  kind,
  slots,
  byId,
  offsets,
  contentsById,
}: {
  kind: LabelKind;
  slots: Slot[];
  byId: Map<string, StorageUnit>;
  offsets: Offsets;
  contentsById: Record<string, LabelItem[]>;
}) {
  const perPage = perPageOf(kind);
  const pages: ({ unit: StorageUnit; turn: LabelTurn } | null)[][] = [];
  for (let i = 0; i < slots.length; i += perPage) {
    const page = slots.slice(i, i + perPage).map((sl) => {
      const unit = sl ? byId.get(sl.id) : undefined;
      return sl && unit ? { unit, turn: sl.turn } : null;
    });
    if (page.some(Boolean)) pages.push(page);
  }
  return (
    <>
      {pages.map((page, pi) => (
        <div
          key={pi}
          className="print-page"
          style={{
            breakAfter: pi === pages.length - 1 ? 'auto' : 'page',
            position: 'relative',
            width: `${AVERY_5889.pageW}in`,
            height: `${AVERY_5889.pageH}in`,
            overflow: 'hidden',
          }}
        >
          {page.map((cell, ci) => {
            if (!cell) return null;
            const { unit: u, turn } = cell;
            const pos = cellPos(kind, ci, offsets);
            return (
              <div key={ci} className="absolute" style={{ left: `${pos.left}in`, top: `${pos.top}in` }}>
                {kind === 'lid' ? (
                  <LidLabelTemplate unit={u} inset={offsets.inset} />
                ) : (
                  <LabelTemplate unit={u} contents={contentsById[u.id] ?? []} inset={offsets.inset} {...turnProps(turn)} />
                )}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

function PoolDrop({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: POOL_DROP });
  return (
    <div ref={setNodeRef} className={`flex flex-col gap-2 rounded-lg ${isOver ? 'bg-danger-50 ring-2 ring-danger' : ''}`}>
      {children}
    </div>
  );
}

export default function LabelsPage() {
  const [searchParams] = useSearchParams();
  const [units, setUnits] = useState<StorageUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[]>(normalize([]));
  const [contentsById, setContentsById] = useState<Record<string, LabelItem[]>>({});
  const [search, setSearch] = useState('');
  const [copies, setCopies] = useState<number>(loadCopies);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sideOffsets, setSideOffsets] = useState<Offsets>(() => loadOffsets());
  const [lidOffsets, setLidOffsets] = useState<Offsets>(() => loadOffsets(LID_OFFSETS_KEY, LID_DEFAULT_OFFSETS));
  // Which stock this print job targets (#716). Not persisted, like orientation.
  const [kind, setKind] = useState<LabelKind>('side');
  const lid = kind === 'lid';
  const offsets = lid ? lidOffsets : sideOffsets;
  const perPage = perPageOf(kind);
  const scale = lid ? LID_PREVIEW_SCALE : PREVIEW_SCALE;
  const guideOff = lid ? LID_DEFAULT_OFFSETS : DEFAULT_OFFSETS;
  // Per print job (not persisted). Tall = label turned 90deg on the same wide stock.
  // Default turn for newly added labels; the rotate button also applies it to every label already on the sheet.
  const [turn, setTurn] = useState<LabelTurn>('wide');

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const filled = useMemo(() => slots.filter((s): s is NonNullable<Slot> => Boolean(s)), [slots]);
  const filledIds = useMemo(() => filled.map((s) => s.id), [filled]);

  async function loadUnits() {
    setLoading(true);
    setError(null);
    try {
      const all = await storageAPI.getAll();
      setUnits(all);
      // Queue (from detail pages) plus a deep link from elsewhere: /storage/labels?ids=A,B
      const preset = (searchParams.get('ids') ?? '').split(',').filter(Boolean);
      const queued = readQueue().map(decodeSlot);
      // Repeats in the queue are copies; a deep-link id only adds one if it isn't already queued.
      const entries = [...queued, ...preset.filter((id) => !queued.some((q) => q.id === id)).map((id) => decodeSlot(id))].filter((e) => all.some((u) => u.id === e.id));
      setSlots(normalize(entries, perPage));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load storage units');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUnits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The queue mirrors what is on the sheet (positions are session-only; blanks are not saved).
  useEffect(() => {
    if (!loading) writeQueue(filled.map(encodeSlot));
  }, [filled, loading]);

  // Contents come from the unit detail endpoint (contents_details); fetch once per unit on the sheet.
  useEffect(() => {
    if (lid) return; // lid labels carry no contents
    const missing = [...new Set(filledIds)].filter((id) => !(id in contentsById));
    if (missing.length === 0) return;
    let live = true;
    missing.forEach(async (id) => {
      try {
        const unit = await storageAPI.getById(id);
        const details = (unit?.contents_details as LabelItem[] | undefined) ?? [];
        if (live) setContentsById((prev) => ({ ...prev, [id]: details }));
      } catch {
        if (live) setContentsById((prev) => ({ ...prev, [id]: [] }));
      }
    });
    return () => {
      live = false;
    };
  }, [filledIds, contentsById, lid]);

  function updateOffset(key: keyof Offsets, value: string) {
    const next = { ...offsets, [key]: Number(value) || 0 };
    (lid ? setLidOffsets : setSideOffsets)(next);
    try {
      localStorage.setItem(lid ? LID_OFFSETS_KEY : OFFSETS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  const byId = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const pool = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Self units (shelving) have no lid, so lid mode lists totes only.
    return units.filter((u) => (!lid || u.class_type === 'Tote') && (!q || `${u.short_name} ${u.id} ${u.season}`.toLowerCase().includes(q)));
  }, [units, search, lid]);

  function switchKind(next: LabelKind) {
    if (next === kind) return;
    const keep = filled.filter((s) => next === 'side' || byId.get(s.id)?.class_type === 'Tote');
    setKind(next);
    setSlots(normalize(keep, perPageOf(next)));
  }

  // Lid sheets are 80-up, so reusing a partly peeled sheet matters: leading blanks = labels already used.
  const startAt = Math.max(0, slots.findIndex(Boolean)) + 1;
  function setStartAt(v: string) {
    const n = Math.min(Math.max(Math.floor(Number(v)) || 1, 1), AVERY_8167.perPage);
    setSlots(normalize([...Array(n - 1).fill(null), ...filled], perPage));
  }

  // Sheets that will actually print = those holding at least one label.
  const sheetCount = Math.ceil(slots.length / perPage);
  const printSheets = Array.from({ length: sheetCount }, (_, p) => slots.slice(p * perPage, p * perPage + perPage)).filter((pg) =>
    pg.some(Boolean),
  ).length;
  const blankSlots = printSheets * perPage - filledIds.length;

  // Adds `count` copies of a tote, filling the next free slots (a new sheet is added when full).
  const place = (id: string, count = 1) =>
    setSlots((prev) => {
      const next = [...prev];
      for (let c = 0; c < count; c++) {
        const target = next.indexOf(null);
        if (target >= 0) next[target] = { id, turn: lid ? 'wide' : turn };
        else next.push({ id, turn: lid ? 'wide' : turn });
      }
      return normalize(next, perPage);
    });

  const copiesPerAdd = lid ? 1 : copies;
  const onSheetCount = useMemo(() => {
    const m = new Map<string, number>();
    filledIds.forEach((id) => m.set(id, (m.get(id) ?? 0) + 1));
    return m;
  }, [filledIds]);

  function rotateAt(index: number) {
    setSlots((prev) => prev.map((s, k) => (k === index && s ? { ...s, turn: nextTurn(s.turn) } : s)));
  }
  function rotateAll() {
    const t = nextTurn(turn);
    setTurn(t);
    setSlots((prev) => prev.map((s) => (s ? { ...s, turn: t } : s)));
  }

  function updateCopies(v: string) {
    const n = Math.min(Math.max(Math.floor(Number(v)) || 1, 1), MAX_COPIES);
    setCopies(n);
    try {
      localStorage.setItem(COPIES_KEY, String(n));
    } catch {
      /* ignore */
    }
  }

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const from = String(active.id);
    const to = String(over.id);

    if (from.startsWith(POOL_PREFIX)) {
      const id = from.slice(POOL_PREFIX.length);
      if (!to.startsWith(SLOT_PREFIX)) return;
      const j = Number(to.slice(SLOT_PREFIX.length));
      setSlots((prev) => {
        const next = [...prev];
        next[j] = { id, turn: lid ? 'wide' : turn }; // drops one copy here; anything that was in the slot returns to the list
        return normalize(next, perPage);
      });
      return;
    }

    if (from.startsWith(ITEM_PREFIX)) {
      const i = Number(from.slice(ITEM_PREFIX.length));
      if (to === POOL_DROP) {
        setSlots((prev) => prev.map((s, k) => (k === i ? null : s)));
      } else if (to.startsWith(SLOT_PREFIX)) {
        const j = Number(to.slice(SLOT_PREFIX.length));
        if (i === j) return;
        setSlots((prev) => {
          const next = [...prev];
          [next[i], next[j]] = [next[j], next[i]]; // swap, so a blank target just moves the label
          return next;
        });
      }
    }
  }

  const activeUnit = (() => {
    if (!activeId) return null;
    if (activeId.startsWith(POOL_PREFIX)) return byId.get(activeId.slice(POOL_PREFIX.length)) ?? null;
    if (activeId.startsWith(ITEM_PREFIX)) {
      const id = slots[Number(activeId.slice(ITEM_PREFIX.length))]?.id;
      return id ? byId.get(id) ?? null : null;
    }
    return null;
  })();

  return (
    <div>
      <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Totes', to: '/storage' }, { label: 'Print labels' }]} />
      <PageHeader
        title="Print Labels"
        subtitle="Build a sheet of tote or lid labels."
        actions={
          <Button color="primary" className="h-[38px]" startContent={<Printer size={18} />} isDisabled={filledIds.length === 0} onPress={() => window.print()} data-testid="print-labels">
            Print {filledIds.length > 0 ? `(${filledIds.length})` : ''}
          </Button>
        }
      />

      {loading ? (
        <LoadingState label="Loading storage units…" />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUnits} />
      ) : units.length === 0 ? (
        <EmptyState title="No storage units" message="Create a unit first." />
      ) : (
        <>
          <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd}>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[20rem_1fr]">
              <div className="flex flex-col gap-3 self-start rounded-large border border-divider bg-content1 p-4">
                <Input size="sm" variant="bordered" placeholder="Search units" value={search} onValueChange={setSearch} aria-label="Search units" />
                {!lid && (
                  <Input
                    size="sm"
                    variant="bordered"
                    type="number"
                    min={1}
                    max={MAX_COPIES}
                    label="Copies per add"
                    value={String(copies)}
                    onValueChange={updateCopies}
                    data-testid="copies"
                  />
                )}
                <Typography type="body-xs" className="text-default-500">Press + to add {copiesPerAdd === 1 ? 'a label' : `${copiesPerAdd} copies`}, or drag a unit onto a card slot to place one. Drop a placed label here to take it off the sheet.</Typography>
                <PoolDrop>
                  <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto">
                    {pool.map((u) => (
                      <PoolRow key={u.id} unit={u} onSheet={onSheetCount.get(u.id) ?? 0} onAdd={() => place(u.id, copiesPerAdd)} />
                    ))}
                  </div>
                </PoolDrop>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Typography type="body-sm" className="text-default-500">
                    {filledIds.length} label{filledIds.length === 1 ? '' : 's'} · {printSheets} sheet{printSheets === 1 ? '' : 's'} to print
                  </Typography>
                  <ButtonGroup size="sm" variant="flat">
                    {(['side', 'lid'] as const).map((k) => (
                      <Button key={k} color={kind === k ? 'primary' : 'default'} onPress={() => switchKind(k)} data-testid={`kind-${k}`} aria-pressed={kind === k}>
                        {k === 'side' ? 'Side card (6×4)' : 'Lid (8167)'}
                      </Button>
                    ))}
                  </ButtonGroup>
                  {!lid && (
                    <Button size="sm" variant="flat" color="primary" startContent={<RotateCw size={16} />} onPress={rotateAll} data-testid="rotate-label" aria-label={`Rotate all labels, now ${TURN_LABEL[turn]}`}>
                      Rotate all · {TURN_LABEL[turn]}
                    </Button>
                  )}
                  {lid && (
                    <Input
                      size="sm"
                      type="number"
                      min={1}
                      max={AVERY_8167.perPage}
                      className="w-36"
                      label="Start at label"
                      value={String(startAt)}
                      onValueChange={setStartAt}
                      data-testid="start-at"
                    />
                  )}
                  <Button size="sm" variant="flat" startContent={<FilePlus2 size={16} />} onPress={() => setSlots((p) => normalize([...p, ...Array(perPage).fill(null)], perPage))} data-testid="add-sheet">
                    Add sheet
                  </Button>
                  {filledIds.length > 0 && (
                    <Button size="sm" variant="bordered" color="danger" className="ml-auto" startContent={<Trash2 size={16} />} onPress={() => setSlots(normalize([], perPage))} data-testid="clear-sheet">
                      Clear sheet
                    </Button>
                  )}
                </div>
                {!lid && filled.some((sl) => sl.turn !== 'wide') && (
                  <Typography type="body-xs" className="text-default-500" data-testid="tall-hint">
                    Tall labels turn 90° on the same 6×4 card. Stick a right-turned one with the card's right edge at the tote's top, a left-turned one with its left edge. Use the rotate button on a label to turn just that one.
                  </Typography>
                )}
                {filledIds.length > 0 && blankSlots > 0 && (
                  <Typography type="body-xs" className="text-warning-600" data-testid="blank-note">
                    {blankSlots === 1 ? '1 card slot stays' : `${blankSlots} card slots stay`} blank across {printSheets} sheet{printSheets === 1 ? '' : 's'}.
                  </Typography>
                )}

                <div className="flex flex-wrap gap-6 rounded-large bg-content2 p-4" data-testid="label-sheet">
                  {Array.from({ length: sheetCount }, (_, p) => (
                    <div key={p}>
                      <Typography type="body-xs" className="mb-1 text-default-500">Sheet {p + 1} · top edge is at the top</Typography>
                      <div style={{ width: `${AVERY_5889.pageW * scale}in`, height: `${AVERY_5889.pageH * scale}in` }}>
                        <div
                          className="relative bg-white shadow-lg"
                          style={{
                            width: `${AVERY_5889.pageW}in`,
                            height: `${AVERY_5889.pageH}in`,
                            transform: `scale(${scale})`,
                            transformOrigin: 'top left',
                          }}
                          data-testid={`preview-page-${p}`}
                        >
                          {Array.from({ length: perPage }, (_, ci) => {
                            const g = cellPos(kind, ci, guideOff);
                            const size = labelSize(kind);
                            return (
                              <div key={`g${ci}`}>
                                <div
                                  className="absolute border border-dashed border-primary"
                                  style={{ left: `${g.left}in`, top: `${g.top}in`, width: `${size.w}in`, height: `${size.h}in` }}
                                >
                                  <div className="absolute border border-dotted border-danger" style={{ inset: `${offsets.inset}in` }} />
                                </div>
                                {!lid && (
                                  <div className="absolute text-[12pt] text-neutral-500" style={{ left: `${g.left}in`, top: `${g.top - 0.3}in` }}>
                                    {SLOT_NAMES[ci]} card
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          {Array.from({ length: perPage }, (_, ci) => {
                            const index = p * perPage + ci;
                            const slot = slots[index];
                            const id = slot?.id;
                            const unit = id ? byId.get(id) ?? null : null;
                            return (
                              <SheetSlot
                                key={index}
                                kind={kind}
                                index={index}
                                unit={unit}
                                contents={id ? contentsById[id] ?? null : null}
                                inset={offsets.inset}
                                offsets={offsets}
                                turn={slot?.turn ?? 'wide'}
                                onRotate={() => rotateAt(index)}
                                onRemove={() => setSlots((prev) => prev.map((s, k) => (k === index ? null : s)))}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <Typography type="body-xs" className="text-default-500">
                  {lid
                    ? 'Dashed blue = Avery 8167 label outline. Dotted red = safe area. Rows touch on this stock, so a vertical misalignment clips text. To reuse a partly used sheet, set "Start at label" to the first label still on the sheet.'
                    : 'Dashed blue = Avery 5889 card outline. Dotted red = safe area (content stays inside it, clear of the perforation). To reuse a half sheet, put your labels in the cards that are still attached and leave the others blank.'}
                </Typography>

                <details className="rounded-large border border-divider bg-content1 p-3">
                  <summary className="cursor-pointer text-sm text-foreground">Print alignment (inches)</summary>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {((lid ? ['x', 'y', 'inset'] : ['x', 'y', 'gap', 'inset']) as ('x' | 'y' | 'gap' | 'inset')[]).map((k) => (
                      <Input
                        key={k}
                        size="sm"
                        type="number"
                        step="0.05"
                        className="w-28"
                        label={k === 'x' ? 'Left' : k === 'y' ? 'Top' : k === 'gap' ? 'Gap' : 'Safe inset'}
                        value={String(offsets[k])}
                        onValueChange={(v) => updateOffset(k, v)}
                      />
                    ))}
                  </div>
                  <Typography type="body-xs" className="mt-2 text-default-500">
                    {lid
                      ? "Defaults are Avery's 8167 template (0.3 in left, 0.5 in top). Print at 100% scale with margins set to none; adjust only if the labels drift on your printer."
                      : "Defaults are Avery's 5889 template (1.25 in left and top, 0.5 in gap). Print at 100% scale with margins set to none; adjust only if the card edges drift on your printer."}
                  </Typography>
                </details>
              </div>
            </div>
            <DragOverlay>
              {activeUnit ? (
                <div className="rounded-lg border border-default-300 bg-content1 p-2 text-sm shadow-lg">{activeUnit.short_name}</div>
              ) : null}
            </DragOverlay>
          </DndContext>

          {/* Print-only: real-size pages, blank slots left empty. Everything else is hidden by index.css @media print. */}
          <div className="print-area hidden print:block" aria-hidden>
            <PrintPages kind={kind} slots={slots} byId={byId} offsets={offsets} contentsById={contentsById} />
          </div>
        </>
      )}
    </div>
  );
}
