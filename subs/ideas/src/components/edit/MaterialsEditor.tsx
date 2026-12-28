// Materials editor (#926): name, Have / To buy, needed_for, "No materials needed" (plan-ready rule 4).
import { useState } from 'react';
import { Button, Input, Select, SelectItem, Switch } from '@heroui/react';
import { Trash2 } from 'lucide-react';
import { SectionCard } from '@spookydecs/ui';
import type { PlanStep } from '../../config/lifecycle';
import type { NormalizedMaterial } from '../../lib/format';
import type { PastedMaterial } from '../../lib/pasteList';
import PasteListSheet from './PasteListSheet';
import QuickAddRow from './QuickAddRow';

interface Props {
  materials: NormalizedMaterial[];
  materialsNone: boolean;
  steps: PlanStep[];
  onChange: (p: { materials?: NormalizedMaterial[]; materials_none?: boolean }) => void;
  error?: string;
}

export default function MaterialsEditor({ materials, materialsNone, steps, onChange, error }: Props) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const patch = (i: number, p: Partial<NormalizedMaterial>) =>
    onChange({ materials: materials.map((m, j) => (j === i ? { ...m, ...p } : m)) });
  // Adding a material clears "no materials needed".
  const add = (rows: NormalizedMaterial[]) => onChange({ materials: [...materials, ...rows], materials_none: false });

  return (
    <SectionCard id="materials" title="Materials" actions={<span className="text-small text-default-500">{materials.length} item(s)</span>}>
      {error && <p className="mb-3 text-small text-danger">{error}</p>}
      <Switch
        size="sm"
        className="mb-3"
        isSelected={materialsNone}
        isDisabled={materials.length > 0}
        onValueChange={(v) => onChange({ materials_none: v })}
        data-testid="materials-none"
      >
        No materials needed
      </Switch>
      <ul className="space-y-3" data-testid="materials-list">
        {materials.map((m, i) => (
          <li key={i} className="grid grid-cols-1 gap-2 rounded-medium border border-divider p-3 sm:grid-cols-[1fr_9rem_1fr_auto]" data-testid="material-row">
            <Input aria-label={`Material ${i + 1} name`} value={m.name} onValueChange={(v) => patch(i, { name: v })} isInvalid={m.name.trim() === ''} />
            <Select
              aria-label="Have or to buy"
              placeholder="Have / To buy"
              selectedKeys={m.status ? [m.status] : []}
              onSelectionChange={(k) => {
                const v = [...k][0];
                patch(i, { status: v ? (String(v) as 'have' | 'to_buy') : undefined });
              }}
            >
              <SelectItem key="have">Have</SelectItem>
              <SelectItem key="to_buy">To buy</SelectItem>
            </Select>
            <Select
              aria-label="Needed for"
              placeholder="Needed for (steps)"
              selectionMode="multiple"
              selectedKeys={m.needed_for ?? []}
              onSelectionChange={(k) => patch(i, { needed_for: [...k].map(String) })}
            >
              {steps.filter((s) => s.step_id).map((s) => (
                <SelectItem key={s.step_id as string}>{`${steps.indexOf(s) + 1}. ${s.title || 'Untitled'}`}</SelectItem>
              ))}
            </Select>
            <Button isIconOnly variant="light" color="danger" aria-label="Delete material" className="h-11 min-w-11" onPress={() => onChange({ materials: materials.filter((_, j) => j !== i) })}>
              <Trash2 size={16} />
            </Button>
          </li>
        ))}
      </ul>
      <QuickAddRow label="material" placeholder="Add a material, press Enter" testId="material-quick-add" onAdd={(t) => add([{ name: t, done: false }])} onPaste={() => setPasteOpen(true)} />
      <PasteListSheet
        kind="materials"
        isOpen={pasteOpen}
        onClose={() => setPasteOpen(false)}
        onApply={(rows: PastedMaterial[]) => add(rows.map((r) => ({ name: r.name, done: false, ...(r.status ? { status: r.status } : {}) })))}
      />
    </SectionCard>
  );
}
