// Basics: title, season, target year, link, tags, cost, remaining units, notes (#926, UC5).
import { useState } from 'react';
import { Button, Chip, Input, Select, SelectItem, Textarea } from '@heroui/react';
import { Plus } from 'lucide-react';
import { SectionCard } from '@spookydecs/ui';
import { targetYearOptions } from '../../config/lifecycle';
import type { EditDraft } from './draft';

interface Props {
  draft: EditDraft;
  onChange: (patch: Partial<EditDraft>) => void;
  /** The record's own year, so it stays selectable when outside [current..current+2] (H-2). */
  recordTargetYear?: number;
  error?: string;
}

/** Halloween and Christmas; Shared only when the record already has it. */
function seasonChoices(current: string): string[] {
  const base = ['Halloween', 'Christmas'];
  return current && !base.includes(current) ? [...base, current] : base;
}

export default function BasicsCard({ draft, onChange, recordTargetYear, error }: Props) {
  const [tagText, setTagText] = useState('');
  const years = targetYearOptions(new Date(), [recordTargetYear, draft.target_year]);

  const addTag = () => {
    const t = tagText.trim();
    if (t && !draft.tags.includes(t)) onChange({ tags: [...draft.tags, t] });
    setTagText('');
  };

  return (
    <SectionCard id="basics" title="Basics">
      {error && <p className="mb-3 text-small text-danger">{error}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Title"
          isRequired
          value={draft.title}
          onValueChange={(v) => onChange({ title: v })}
          isInvalid={draft.title.trim() === ''}
          errorMessage="A title is required"
          className="sm:col-span-2"
        />
        <Select
          label="Season"
          isRequired
          disallowEmptySelection
          selectedKeys={draft.season ? [draft.season] : []}
          onSelectionChange={(keys) => {
            const k = [...keys][0];
            if (k) onChange({ season: String(k) });
          }}
        >
          {seasonChoices(draft.season).map((s) => (
            <SelectItem key={s}>{s}</SelectItem>
          ))}
        </Select>
        <Select
          label="Target year"
          description="Needed before an idea can move to Planning"
          selectedKeys={draft.target_year ? [String(draft.target_year)] : []}
          onSelectionChange={(keys) => {
            const k = [...keys][0];
            onChange({ target_year: k ? parseInt(String(k), 10) : undefined });
          }}
        >
          {years.map((y) => (
            <SelectItem key={String(y)}>{String(y)}</SelectItem>
          ))}
        </Select>
        <Input
          label="Link"
          type="url"
          value={draft.link}
          onValueChange={(v) => onChange({ link: v })}
          className="sm:col-span-2"
        />
        <div className="sm:col-span-2">
          <div className="flex items-end gap-2">
            <Input
              label="Tags"
              placeholder="Add a tag, press Enter"
              value={tagText}
              onValueChange={setTagText}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTag();
                }
              }}
            />
            <Button isIconOnly aria-label="Add tag" className="h-11 min-w-11" variant="flat" onPress={addTag}>
              <Plus size={16} />
            </Button>
          </div>
          {draft.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {draft.tags.map((t) => (
                <Chip key={t} size="sm" variant="flat" onClose={() => onChange({ tags: draft.tags.filter((x) => x !== t) })}>
                  {t}
                </Chip>
              ))}
            </div>
          )}
        </div>
        <Input
          label="Estimated cost"
          type="number"
          inputMode="decimal"
          min={0}
          startContent={<span className="text-default-400">$</span>}
          value={draft.estimated_cost}
          onValueChange={(v) => onChange({ estimated_cost: v })}
        />
        <Input
          label="Remaining units"
          type="number"
          inputMode="numeric"
          min={0}
          value={draft.remaining_units}
          onValueChange={(v) => onChange({ remaining_units: v })}
        />
        <Textarea
          label="Notes"
          minRows={2}
          value={draft.notes}
          onValueChange={(v) => onChange({ notes: v })}
          className="sm:col-span-2"
        />
      </div>
    </SectionCard>
  );
}
