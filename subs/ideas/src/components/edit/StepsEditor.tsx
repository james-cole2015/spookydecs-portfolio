// Steps editor (#926, C2). Unset fields show their default italic/dotted and are never sent (UC5.1).
import { useState } from 'react';
import { Button, Chip, Input, Select, SelectItem, Switch, Textarea } from '@heroui/react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { SectionCard } from '@spookydecs/ui';
import type { PlanStep } from '../../config/lifecycle';
import { generateStepId, type PastedStep } from '../../lib/pasteList';
import PasteListSheet from './PasteListSheet';
import QuickAddRow from './QuickAddRow';

interface Props {
  steps: PlanStep[];
  onChange: (steps: PlanStep[]) => void;
  /** Called when a step is removed so materials/other rows can drop their references. */
  onRemove: (stepId: string) => void;
  error?: string;
}

const dashed = (set: boolean) => ({
  inputWrapper: set ? '' : 'border-dashed',
  input: set ? '' : 'placeholder:italic',
});

const numOrUndef = (v: string, int = false) => {
  if (v.trim() === '') return undefined;
  const n = int ? parseInt(v, 10) : parseFloat(v);
  return Number.isFinite(n) ? n : undefined;
};

const STATUS_COLOR = { pending: 'default', in_progress: 'warning', done: 'success' } as const;

export default function StepsEditor({ steps, onChange, onRemove, error }: Props) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState<Record<string, boolean>>({});

  const patch = (i: number, p: Partial<PlanStep>) => onChange(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const weather = (i: number, p: Record<string, unknown>) => patch(i, { weather: { ...(steps[i].weather ?? {}), ...p } });

  return (
    <SectionCard id="steps" title="Steps" actions={<span className="text-small text-default-500">{steps.length} step(s)</span>}>
      {error && <p className="mb-3 text-small text-danger">{error}</p>}
      {steps.length === 0 && <p className="text-small text-default-500">No steps yet. Add one below or paste a list.</p>}
      <ol className="space-y-3" data-testid="steps-list">
        {steps.map((s, i) => {
          const id = s.step_id ?? String(i);
          const w = s.weather ?? {};
          const others = steps.filter((o, j) => j !== i && o.step_id);
          return (
            <li key={id} className="rounded-medium border border-divider p-3" data-testid="step-row">
              <div className="flex items-start gap-2">
                <span className="mt-3 w-6 text-small text-default-500">{i + 1}.</span>
                <Input
                  aria-label={`Step ${i + 1} title`}
                  value={s.title ?? ''}
                  onValueChange={(v) => patch(i, { title: v })}
                  isInvalid={(s.title ?? '').trim() === ''}
                />
                <div className="flex shrink-0">
                  <Button isIconOnly variant="light" aria-label="Move up" className="h-11 min-w-11" isDisabled={i === 0} onPress={() => move(i, -1)}>
                    <ArrowUp size={16} />
                  </Button>
                  <Button isIconOnly variant="light" aria-label="Move down" className="h-11 min-w-11" isDisabled={i === steps.length - 1} onPress={() => move(i, 1)}>
                    <ArrowDown size={16} />
                  </Button>
                  <Button
                    isIconOnly
                    variant="light"
                    color="danger"
                    aria-label="Delete step"
                    className="h-11 min-w-11"
                    onPress={() => (s.step_id ? onRemove(s.step_id) : onChange(steps.filter((_, j) => j !== i)))}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Textarea
                  aria-label="Detail"
                  label="Detail"
                  minRows={1}
                  value={s.detail ?? ''}
                  onValueChange={(v) => patch(i, { detail: v })}
                  className="sm:col-span-2 lg:col-span-3"
                />
                <Select
                  label="Location"
                  placeholder="either (default)"
                  selectedKeys={s.location ? [s.location] : []}
                  classNames={{ trigger: s.location ? '' : 'border-dashed border-1 border-default-300', value: s.location ? '' : 'italic' }}
                  onSelectionChange={(k) => {
                    const v = [...k][0];
                    patch(i, { location: v ? (String(v) as PlanStep['location']) : undefined });
                  }}
                >
                  {['indoor', 'outdoor', 'either'].map((l) => (
                    <SelectItem key={l}>{l}</SelectItem>
                  ))}
                </Select>
                <Input
                  label="Estimate (min)"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="60 (default)"
                  classNames={dashed(s.est_min !== undefined)}
                  value={s.est_min !== undefined ? String(s.est_min) : ''}
                  onValueChange={(v) => patch(i, { est_min: numOrUndef(v, true) })}
                />
                <Select
                  label="Confidence"
                  placeholder="unset"
                  selectedKeys={s.estimate_confidence ? [s.estimate_confidence] : []}
                  onSelectionChange={(k) => {
                    const v = [...k][0];
                    patch(i, { estimate_confidence: v ? (String(v) as PlanStep['estimate_confidence']) : undefined });
                  }}
                >
                  {['low', 'medium', 'high'].map((l) => (
                    <SelectItem key={l}>{l}</SelectItem>
                  ))}
                </Select>
                <Input
                  label="Cure (hours)"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  placeholder="none"
                  classNames={dashed(s.cure_hours !== undefined)}
                  value={s.cure_hours !== undefined ? String(s.cure_hours) : ''}
                  onValueChange={(v) => patch(i, { cure_hours: numOrUndef(v) })}
                />
                <Select
                  label="Depends on"
                  placeholder="nothing"
                  selectionMode="multiple"
                  selectedKeys={s.depends_on ?? []}
                  className="sm:col-span-1 lg:col-span-2"
                  onSelectionChange={(k) => patch(i, { depends_on: [...k].map(String) })}
                >
                  {others.map((o) => (
                    <SelectItem key={o.step_id as string}>{`${steps.indexOf(o) + 1}. ${o.title || 'Untitled'}`}</SelectItem>
                  ))}
                </Select>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <Button
                  size="sm"
                  variant="light"
                  className="h-9"
                  startContent={weatherOpen[id] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  onPress={() => setWeatherOpen((o) => ({ ...o, [id]: !o[id] }))}
                >
                  Weather limits
                </Button>
                {s.status && (
                  <Chip size="sm" variant="flat" color={STATUS_COLOR[s.status] ?? 'default'}>
                    {s.status.replace('_', ' ')}
                  </Chip>
                )}
              </div>
              {weatherOpen[id] && (
                <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-3">
                  <Input label="Min temp (F)" type="number" inputMode="numeric" value={w.min_temp_f !== undefined ? String(w.min_temp_f) : ''} onValueChange={(v) => weather(i, { min_temp_f: numOrUndef(v) })} />
                  <Input label="Max temp (F)" type="number" inputMode="numeric" value={w.max_temp_f !== undefined ? String(w.max_temp_f) : ''} onValueChange={(v) => weather(i, { max_temp_f: numOrUndef(v) })} />
                  <Input label="Dry hours after" type="number" inputMode="decimal" value={w.dry_hours_after !== undefined ? String(w.dry_hours_after) : ''} onValueChange={(v) => weather(i, { dry_hours_after: numOrUndef(v) })} />
                  <Input label="Max wind (mph)" type="number" inputMode="numeric" value={w.max_wind_mph !== undefined ? String(w.max_wind_mph) : ''} onValueChange={(v) => weather(i, { max_wind_mph: numOrUndef(v) })} />
                  <Input label="Max humidity (%)" type="number" inputMode="numeric" value={w.max_humidity_pct !== undefined ? String(w.max_humidity_pct) : ''} onValueChange={(v) => weather(i, { max_humidity_pct: numOrUndef(v) })} />
                  <Switch size="sm" isSelected={!!w.needs_dry} onValueChange={(v) => weather(i, { needs_dry: v ? true : undefined })}>
                    Needs dry
                  </Switch>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <QuickAddRow
        label="step"
        placeholder="Add a step, press Enter"
        testId="step-quick-add"
        onAdd={(t) => onChange([...steps, { step_id: generateStepId(), title: t }])}
        onPaste={() => setPasteOpen(true)}
      />
      <PasteListSheet
        kind="steps"
        isOpen={pasteOpen}
        onClose={() => setPasteOpen(false)}
        existingStepIds={steps.map((s) => s.step_id ?? '')}
        onApply={(rows: PastedStep[]) => onChange([...steps, ...rows])}
      />
    </SectionCard>
  );
}
