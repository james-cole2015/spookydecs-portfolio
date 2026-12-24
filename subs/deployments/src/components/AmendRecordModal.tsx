import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Chip,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  Tab,
  Tabs,
  Textarea,
} from '@heroui/react';
import { EntityPicker, useToast, type PickerOption } from '@spookydecs/ui';
import {
  amendDeployment,
  getAvailablePorts,
  getItem,
  searchItems,
  type AmendPlan,
  type AmendResult,
} from '../api/deploymentsApi';
import {
  EMPTY_AMEND_FORM,
  MIN_REASON,
  ZONES,
  buildAmendBody,
  classifyAmendError,
  femalePortsFor,
  formKey,
  isFormComplete,
  summarizePlan,
  switchKind,
  toPortsFor,
  type AmendFailure,
  type AmendForm,
} from '../lib/amend';

type Phase = 'form' | 'previewing' | 'plan' | 'applying' | 'success';

interface Props {
  isOpen: boolean;
  deploymentId: string;
  season?: string;
  /** Historical detail `zones` (items per zone) and `graph.zones` (receptacle_ids). */
  zones: Record<string, { items?: any[] }>;
  graphZones?: Record<string, { receptacle_ids?: string[] }>;
  onClose: () => void;
  /** Called after a successful apply so the page reloads the detail. */
  onDone: () => void;
}

function labelOf(i: any): string {
  return `${i.short_name || i.id} (${i.id})`;
}

function itemDescription(i: any): string {
  return [i.class, i.class_type].filter(Boolean).join(' · ');
}

/**
 * Amend an archived deployment (#717, A3): record one placement or connection after the fact.
 * Apply is only enabled after a clean dry-run Preview for the current field values; any edit
 * invalidates it. The server stays the authority on every rule (this only maps its answers).
 */
export function AmendRecordModal({ isOpen, deploymentId, season, zones, graphZones, onClose, onDone }: Props) {
  const toast = useToast();
  const [form, setForm] = useState<AmendForm>(EMPTY_AMEND_FORM);
  const [phase, setPhase] = useState<Phase>('form');
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [plan, setPlan] = useState<AmendPlan | null>(null);
  const [failure, setFailure] = useState<AmendFailure | null>(null);
  const [result, setResult] = useState<AmendResult | null>(null);

  // item pickers
  const [itemQuery, setItemQuery] = useState('');
  const [itemOptions, setItemOptions] = useState<any[]>([]);
  const [itemLoading, setItemLoading] = useState(false);
  const [pickedItem, setPickedItem] = useState<any | null>(null);
  const [fromQuery, setFromQuery] = useState('');
  // ports
  const [ports, setPorts] = useState<any | null>(null);
  const [portsLoading, setPortsLoading] = useState(false);
  const [fromItemRecord, setFromItemRecord] = useState<any | null>(null);
  const [toItemRecord, setToItemRecord] = useState<any | null>(null);

  const recorded = useMemo(() => {
    const ids = new Set<string>();
    Object.values(zones || {}).forEach((z) => (z.items || []).forEach((i: any) => ids.add(i.id)));
    return ids;
  }, [zones]);

  const reset = useCallback(() => {
    setForm(EMPTY_AMEND_FORM);
    setPhase('form');
    setPreviewKey(null);
    setPlan(null);
    setFailure(null);
    setResult(null);
    setItemQuery('');
    setItemOptions([]);
    setPickedItem(null);
    setFromQuery('');
    setPorts(null);
    setFromItemRecord(null);
    setToItemRecord(null);
  }, []);

  useEffect(() => {
    if (isOpen) reset();
  }, [isOpen, reset]);

  const currentKey = formKey(form);
  const previewValid = previewKey === currentKey && plan !== null;

  /** Any edit drops the preview and any failure banner. */
  function edit(patch: Partial<AmendForm>) {
    setForm((f) => ({ ...f, ...patch }));
    setPlan(null);
    setPreviewKey(null);
    setFailure(null);
    if (phase === 'plan') setPhase('form');
  }

  // Season-scoped (+ Shared) item search; same rule as add-record.
  const searchSeq = useRef(0);
  useEffect(() => {
    if (!isOpen) return;
    const q = itemQuery.trim();
    if (q.length < 2 || (pickedItem && q === labelOf(pickedItem))) return;
    const seq = ++searchSeq.current;
    setItemLoading(true);
    const t = setTimeout(async () => {
      try {
        const seasons = Array.from(new Set([season, 'Shared'].filter(Boolean))) as string[];
        const results = await Promise.all(seasons.map((s) => searchItems({ season: s, search: q })));
        if (seq !== searchSeq.current) return;
        const byId = new Map<string, any>();
        results.forEach((r) => (r?.data?.items || []).forEach((i: any) => byId.set(i.id, i)));
        setItemOptions(Array.from(byId.values()).slice(0, 25));
      } catch (e) {
        console.error('[AmendRecordModal] item search failed:', e);
        if (seq === searchSeq.current) setItemOptions([]);
      } finally {
        if (seq === searchSeq.current) setItemLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [itemQuery, season, isOpen, pickedItem]);

  // Free ports in the chosen zone (GET, unaffected by the archive lock).
  useEffect(() => {
    if (!isOpen || form.kind !== 'connection' || !form.zone) {
      setPorts(null);
      return;
    }
    let cancelled = false;
    setPortsLoading(true);
    getAvailablePorts(deploymentId, form.zone)
      .then((r) => !cancelled && setPorts(r?.data ?? null))
      .catch((e) => {
        console.error('[AmendRecordModal] ports failed:', e);
        if (!cancelled) setPorts(null);
      })
      .finally(() => !cancelled && setPortsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [isOpen, form.kind, form.zone, deploymentId]);

  // Item records for port lists (female_ends / male_ends).
  useEffect(() => {
    if (!form.fromItemId) return setFromItemRecord(null);
    let c = false;
    getItem(form.fromItemId)
      .then((r) => !c && setFromItemRecord(r?.data ?? r))
      .catch(() => !c && setFromItemRecord(null));
    return () => {
      c = true;
    };
  }, [form.fromItemId]);
  useEffect(() => {
    if (form.kind !== 'connection' || !form.itemId) return setToItemRecord(null);
    let c = false;
    getItem(form.itemId)
      .then((r) => !c && setToItemRecord(r?.data ?? r))
      .catch(() => !c && setToItemRecord(null));
    return () => {
      c = true;
    };
  }, [form.kind, form.itemId]);

  const itemPickerOptions: PickerOption[] = useMemo(() => {
    const opts = [...itemOptions];
    if (pickedItem && !opts.some((o) => o.id === pickedItem.id)) opts.unshift(pickedItem);
    return opts.map((i) => ({
      id: i.id,
      label: labelOf(i),
      description: recorded.has(i.id) ? `Already recorded · ${itemDescription(i)}` : itemDescription(i),
    }));
  }, [itemOptions, pickedItem, recorded]);

  const fromCandidates = useMemo(() => {
    if (!form.zone) return [] as any[];
    const map = new Map<string, any>();
    (zones?.[form.zone]?.items || []).forEach((i: any) => map.set(i.id, i));
    (graphZones?.[form.zone]?.receptacle_ids || []).forEach((id) => {
      if (!map.has(id)) map.set(id, { id, short_name: id, class: 'Receptacle' });
    });
    (ports?.items || []).forEach((p: any) => {
      map.set(p.item_id, { ...(map.get(p.item_id) || {}), id: p.item_id, short_name: p.short_name || p.item_id, class: p.class });
    });
    return Array.from(map.values());
  }, [form.zone, zones, graphZones, ports]);

  const fromOptions: PickerOption[] = useMemo(() => {
    const q = fromQuery.trim().toLowerCase();
    return fromCandidates
      .filter((i) => !q || `${i.short_name} ${i.id}`.toLowerCase().includes(q))
      .slice(0, 50)
      .map((i) => ({ id: i.id, label: labelOf(i), description: itemDescription(i) || undefined }));
  }, [fromCandidates, fromQuery]);

  const fromPorts = useMemo(
    () => (form.fromItemId ? femalePortsFor(form.fromItemId, ports, Number(fromItemRecord?.female_ends)) : { free: [], used: [] }),
    [form.fromItemId, ports, fromItemRecord],
  );
  const toPorts = useMemo(() => toPortsFor(toItemRecord), [toItemRecord]);

  async function runPreview() {
    setPhase('previewing');
    setFailure(null);
    const key = currentKey;
    try {
      const res = await amendDeployment(deploymentId, buildAmendBody(form, true));
      setPlan(res.plan);
      setPreviewKey(key);
      setPhase('plan');
    } catch (e) {
      setPlan(null);
      setPreviewKey(null);
      setFailure(classifyAmendError(e));
      setPhase('form');
    }
  }

  async function runApply() {
    if (!previewValid) return;
    setPhase('applying');
    setFailure(null);
    try {
      const res = await amendDeployment(deploymentId, buildAmendBody(form, false));
      setResult(res);
      setPhase('success');
      toast.showSuccess(`Recorded ${res.record_id || 'amendment'} on ${deploymentId}`);
      onDone();
    } catch (e) {
      const f = classifyAmendError(e);
      setFailure(f);
      if (f.type !== 'error') {
        setPlan(null);
        setPreviewKey(null);
        setPhase('form');
      } else {
        setPhase('plan'); // the transaction is all-or-nothing, so the preview still stands: retry Apply
      }
    }
  }

  const busy = phase === 'previewing' || phase === 'applying';
  const locked = busy || phase === 'success';
  const complete = isFormComplete(form);
  const sections = plan ? summarizePlan(plan, pickedItem?.status) : [];
  const recId = result?.record_id || (result?.plan?.record?.deployment_item_id as string | undefined);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      placement="center"
      scrollBehavior="inside"
      backdrop="blur"
      isDismissable={!busy}
      hideCloseButton={busy}
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span>Amend archived deployment</span>
            <Chip color="secondary" variant="flat" size="sm">
              Archived
            </Chip>
          </div>
          <span className="font-mono text-xs text-default-500">{deploymentId}</span>
        </ModalHeader>
        <ModalBody className="gap-3">
          {phase === 'success' ? (
            <Alert
              color="success"
              variant="flat"
              title="Recorded"
              description={`${recId ?? 'The record'} added to ${result?.plan?.zone_code ?? form.zone}. Statistics and the snapshot were updated together. Item status and storage were not touched.`}
            />
          ) : (
            <>
              <Alert
                color="warning"
                variant="flat"
                description="This changes archived history. It adds a record and updates stats and the snapshot, and is logged as amended by you. It never changes item status or storage."
              />
              <Tabs
                aria-label="Record kind"
                selectedKey={form.kind}
                isDisabled={locked}
                onSelectionChange={(k) => {
                  setForm((f) => switchKind(f, k as AmendForm['kind']));
                  setPickedItem(null);
                  setItemQuery('');
                  setFromQuery('');
                  setPlan(null);
                  setPreviewKey(null);
                  setFailure(null);
                  setPhase('form');
                }}
              >
                <Tab key="placement" title="Placement" />
                <Tab key="connection" title="Connection" />
              </Tabs>
              <Select
                label="Zone"
                variant="bordered"
                isDisabled={locked}
                selectedKeys={form.zone ? [form.zone] : []}
                onSelectionChange={(keys) => {
                  const z = Array.from(keys)[0] as string | undefined;
                  edit({ zone: z ?? '', fromItemId: null, fromPort: '' });
                  setFromQuery('');
                }}
              >
                {ZONES.map((z) => (
                  <SelectItem key={z.code} textValue={`${z.code} · ${z.name}`}>
                    {z.code} · {z.name}
                  </SelectItem>
                ))}
              </Select>

              {form.kind === 'connection' && (
                <>
                  <EntityPicker
                    label="From item (already in this deployment)"
                    options={fromOptions}
                    query={fromQuery}
                    onQueryChange={setFromQuery}
                    selectedId={form.fromItemId}
                    onSelect={(id) => edit({ fromItemId: id, fromPort: '' })}
                    hint="Only items already in the deployed set or zone receptacles. Record the upstream link first if missing."
                    isDisabled={locked || !form.zone}
                    loading={portsLoading}
                  />
                  <Select
                    label="From port"
                    variant="bordered"
                    isDisabled={locked || !form.fromItemId || portsLoading}
                    isLoading={portsLoading}
                    selectedKeys={form.fromPort ? [form.fromPort] : []}
                    disabledKeys={fromPorts.used}
                    onSelectionChange={(keys) => edit({ fromPort: (Array.from(keys)[0] as string) ?? '' })}
                    description={
                      form.fromItemId && !portsLoading && fromPorts.free.length === 0
                        ? 'Every port on this item is in use. Pick another source item, or amend a different link.'
                        : undefined
                    }
                    placeholder={form.fromItemId && fromPorts.free.length === 0 && !portsLoading ? 'No free ports' : undefined}
                  >
                    {[...fromPorts.free, ...fromPorts.used].map((p) => (
                      <SelectItem key={p} textValue={p}>
                        {p}
                        {fromPorts.used.includes(p) ? ' (in use)' : ''}
                      </SelectItem>
                    ))}
                  </Select>
                </>
              )}

              <EntityPicker
                label={form.kind === 'connection' ? 'To item' : 'Decoration / item'}
                options={itemPickerOptions}
                query={itemQuery}
                onQueryChange={setItemQuery}
                selectedId={form.itemId}
                onSelect={(id) => {
                  const found = [...itemOptions, ...(pickedItem ? [pickedItem] : [])].find((i) => i.id === id) || null;
                  if (id && recorded.has(id)) {
                    toast.showWarning('That item is already recorded in this deployment.');
                    setPickedItem(null);
                    edit({ itemId: null, toPort: '' });
                    return;
                  }
                  setPickedItem(found);
                  edit({ itemId: id, toPort: '' });
                }}
                loading={itemLoading}
                isDisabled={locked}
                hint={`${season ? `${season} and Shared` : 'Season and Shared'} items. Type at least 2 characters.`}
              />
              {form.kind === 'connection' && (
                <Select
                  label="To port"
                  variant="bordered"
                  isDisabled={locked || !form.itemId}
                  selectedKeys={form.toPort ? [form.toPort] : []}
                  onSelectionChange={(keys) => edit({ toPort: (Array.from(keys)[0] as string) ?? '' })}
                >
                  {toPorts.map((p) => (
                    <SelectItem key={p} textValue={p}>
                      {p}
                    </SelectItem>
                  ))}
                </Select>
              )}

              <Textarea
                label="Reason (recorded in the audit trail)"
                variant="bordered"
                minRows={2}
                isDisabled={locked}
                value={form.reason}
                onValueChange={(v) => edit({ reason: v })}
                description={`${form.reason.trim().length} / min ${MIN_REASON}`}
              />

              {failure && <FailureAlert failure={failure} />}

              {phase === 'previewing' && (
                <Card>
                  <CardBody className="gap-2 text-sm text-default-500">Previewing (dry run, nothing written)...</CardBody>
                </Card>
              )}
              {plan && previewValid && (
                <Card data-testid="amend-plan">
                  <CardBody className="gap-2">
                    <div className="flex items-center justify-between">
                      <b className="text-sm text-foreground">Preview</b>
                      <Chip size="sm" color="primary" variant="flat">
                        dry run · nothing written
                      </Chip>
                    </div>
                    {sections.map((s) => (
                      <div key={s.title}>
                        <div className="mt-1 text-xs uppercase tracking-wide text-default-500">{s.title}</div>
                        {s.rows.map((r) => (
                          <div key={`${s.title}-${r.label}`} className="flex justify-between gap-3 py-0.5 text-sm">
                            <span className="min-w-0 break-words text-default-600">{r.label}</span>
                            <span className={r.tone === 'delta' ? 'text-success' : 'text-default-500'}>{r.value}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </CardBody>
                </Card>
              )}
            </>
          )}
        </ModalBody>
        <ModalFooter>
          {phase === 'success' ? (
            <>
              <Button variant="light" onPress={reset}>
                Amend another
              </Button>
              <Button color="primary" onPress={onClose}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button variant="light" onPress={onClose} isDisabled={busy}>
                Cancel
              </Button>
              <Button
                variant="bordered"
                onPress={runPreview}
                isDisabled={!complete || busy}
                isLoading={phase === 'previewing'}
                data-testid="amend-preview"
              >
                Preview
              </Button>
              <Button
                color="primary"
                onPress={runApply}
                isDisabled={!previewValid || busy}
                isLoading={phase === 'applying'}
                data-testid="amend-apply"
              >
                Apply amendment
              </Button>
            </>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function FailureAlert({ failure }: { failure: AmendFailure }) {
  if (failure.type === 'problems') {
    return (
      <Alert
        color="danger"
        variant="flat"
        title="Can't record this"
        data-testid="amend-problems"
        description={
          <ul className="list-disc pl-4">
            {failure.problems.map((p, i) => (
              <li key={`${p.code}-${i}`}>
                <span className="font-mono text-xs">{p.code}</span> {p.message}
                {p.record_id ? ` (${p.record_id})` : ''}
              </li>
            ))}
          </ul>
        }
      />
    );
  }
  if (failure.type === 'conflict') {
    return (
      <Alert color="warning" variant="flat" title="This deployment changed since the preview" description={failure.message} data-testid="amend-conflict" />
    );
  }
  if (failure.type === 'locked' || failure.type === 'forbidden') {
    return <Alert color="danger" variant="flat" title="Not allowed" description={failure.message} data-testid="amend-blocked" />;
  }
  return <Alert color="danger" variant="flat" title="Could not apply" description={failure.message} data-testid="amend-error" />;
}
