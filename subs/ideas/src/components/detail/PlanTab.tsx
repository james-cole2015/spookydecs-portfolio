// Plan tab: read-only steps table, materials (Have / To buy), target year, costs.
// Editing lives on /:id/edit (D19/D24).
import { useState } from 'react';
import { Button, Card, CardBody, CardHeader, Chip, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react';
import { StatusChip } from '@spookydecs/ui';
import { STEP_STATUS_CHIP_COLOR } from '../../config/ideasConfig';
import type { Idea, PlanStep } from '../../config/lifecycle';
import { formatDuration, normalizeMaterials } from '../../lib/format';
import { CostsSection } from '../CostsSection';
import { CostLogModal } from '../CostLogModal';

type ReadMaterial = { name: string; done?: boolean; status?: string; needed_for?: string[] };

const LOCATION_LABEL: Record<string, string> = { indoor: 'Indoor', outdoor: 'Outdoor', either: 'Either' };

function stepLabel(s: PlanStep, i: number): string {
  return s.title || `Step ${s.step ?? i + 1}`;
}

export function PlanTab({ idea }: { idea: Idea }) {
  const [costOpen, setCostOpen] = useState(false);
  const [costRefresh, setCostRefresh] = useState(0);
  const steps = idea.build_instructions ?? [];
  const ordinalById = new Map<string, number>();
  steps.forEach((s, i) => {
    if (s.step_id) ordinalById.set(s.step_id, s.step ?? i + 1);
  });
  const materials = normalizeMaterials(idea.materials as never) as ReadMaterial[];
  const canLogCost = idea.status === 'Planning' || idea.status === 'Building';
  const showCosts = idea.status !== 'Idea';

  return (
    <div className="flex flex-col gap-4">
      <Card shadow="sm">
        <CardHeader className="flex items-center justify-between gap-2">
          <h3 className="text-medium font-semibold text-foreground">Steps</h3>
          <span className="text-small text-default-500">
            {idea.target_year != null ? `Target year ${idea.target_year}` : 'No target year'}
          </span>
        </CardHeader>
        <CardBody className="pt-0">
          {steps.length === 0 ? (
            <p className="text-small text-default-400">No steps yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table aria-label="Build steps" removeWrapper data-testid="steps-table">
                <TableHeader>
                  <TableColumn>#</TableColumn>
                  <TableColumn>Step</TableColumn>
                  <TableColumn>Where</TableColumn>
                  <TableColumn>Est</TableColumn>
                  <TableColumn>After</TableColumn>
                  <TableColumn>Cure</TableColumn>
                  <TableColumn>Status</TableColumn>
                </TableHeader>
                <TableBody>
                  {steps.map((s, i) => (
                    <TableRow key={s.step_id || i}>
                      <TableCell>{s.step ?? i + 1}</TableCell>
                      <TableCell>
                        <div className="min-w-40">
                          <p className="font-medium text-foreground">{stepLabel(s, i)}</p>
                          {s.detail && <p className="whitespace-pre-wrap text-tiny text-default-500">{s.detail}</p>}
                        </div>
                      </TableCell>
                      <TableCell>{s.location ? LOCATION_LABEL[s.location] ?? s.location : '—'}</TableCell>
                      <TableCell>{s.est_min ? formatDuration(s.est_min) : '—'}</TableCell>
                      <TableCell>
                        {(s.depends_on ?? []).length
                          ? (s.depends_on ?? []).map((d) => ordinalById.get(d) ?? '?').join(', ')
                          : '—'}
                      </TableCell>
                      <TableCell>{s.cure_hours ? `${s.cure_hours} h` : '—'}</TableCell>
                      <TableCell>
                        <StatusChip
                          value={s.status ?? 'pending'}
                          label={(s.status ?? 'pending').replace('_', ' ')}
                          colorMap={STEP_STATUS_CHIP_COLOR}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card shadow="sm">
        <CardHeader>
          <h3 className="text-medium font-semibold text-foreground">Materials</h3>
        </CardHeader>
        <CardBody className="pt-0">
          {materials.length === 0 ? (
            <p className="text-small text-default-400">
              {idea.materials_none ? 'No materials needed.' : 'No materials listed yet.'}
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-small" data-testid="materials-list">
              {materials.map((m, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <span className={m.done ? 'text-default-400 line-through' : 'text-foreground/80'}>{m.name}</span>
                  {m.status === 'to_buy' && (
                    <Chip size="sm" variant="flat" color="warning">
                      To buy
                    </Chip>
                  )}
                  {m.status === 'have' && (
                    <Chip size="sm" variant="flat" color="success">
                      Have
                    </Chip>
                  )}
                  {(m.needed_for ?? []).length > 0 && (
                    <span className="text-tiny text-default-400">
                      for step {(m.needed_for ?? []).map((n) => ordinalById.get(n) ?? '?').join(', ')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {showCosts && (
        <Card shadow="sm">
          <CardHeader className="flex items-center justify-between gap-2">
            <h3 className="text-medium font-semibold text-foreground">Costs</h3>
            {canLogCost && (
              <Button size="sm" color="primary" onPress={() => setCostOpen(true)}>
                + Log Cost
              </Button>
            )}
          </CardHeader>
          <CardBody className="pt-0">
            <CostsSection ideaId={idea.id} refreshKey={costRefresh} />
          </CardBody>
        </Card>
      )}

      <CostLogModal
        idea={idea}
        isOpen={costOpen}
        onClose={() => setCostOpen(false)}
        onSaved={() => setCostRefresh((n) => n + 1)}
      />
    </div>
  );
}
