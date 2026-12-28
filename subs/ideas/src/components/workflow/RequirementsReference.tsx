// Collapsible comparison of the requirements across the two gated transitions (#943). Collapsed by default.
// Cells carry a text label plus a small glyph (never color alone); only "Required" is emphasised.
import { Check, Minus } from 'lucide-react';
import { Accordion, AccordionItem, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@heroui/react';
import { referenceRows, type ReferenceRow } from './workflowModel';

function Status({ value }: { value: ReferenceRow['ideaToPlanning'] }) {
  if (value === 'Required') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-foreground" data-status="required">
        <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
        Required
      </span>
    );
  }
  if (value === 'Already met') {
    return (
      <span className="inline-flex items-center gap-1.5 text-default-500" data-status="already-met">
        <Check size={14} aria-hidden="true" />
        Already met
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-default-400" data-status="not-needed">
      <Minus size={14} aria-hidden="true" />
      Not needed
    </span>
  );
}

export function RequirementsReference() {
  const rows = referenceRows();
  return (
    <div className="rounded-large border border-divider bg-content1 px-4" data-testid="requirements-reference">
      <Accordion isCompact selectionMode="single" itemClasses={{ title: 'text-medium font-semibold', subtitle: 'text-small' }}>
        <AccordionItem key="reference" aria-label="Requirements reference" title="Requirements reference" subtitle="Compare requirements across stages." data-testid="reference-toggle">
          <div className="overflow-x-auto pb-3">
            <Table aria-label="Requirements by stage" removeWrapper data-testid="gate-table">
              <TableHeader>
                <TableColumn>REQUIREMENT</TableColumn>
                <TableColumn>IDEA TO PLANNING</TableColumn>
                <TableColumn>PLANNING TO BUILDING</TableColumn>
                <TableColumn>WHERE TO SATISFY IT</TableColumn>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} data-testid={`gate-table-row-${r.id}`}>
                    <TableCell className="min-w-[14rem]">{r.label}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Status value={r.ideaToPlanning} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Status value={r.planningToBuilding} />
                    </TableCell>
                    <TableCell className="min-w-[10rem] text-default-500">{r.where}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </AccordionItem>
      </Accordion>
    </div>
  );
}
