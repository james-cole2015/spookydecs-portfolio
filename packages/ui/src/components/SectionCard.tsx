import type { ReactNode } from 'react';
import { Card, CardBody, CardHeader } from '@heroui/react';

export interface SectionRow {
  label: string;
  value: ReactNode;
}

export interface SectionCardProps {
  id?: string;
  title: string;
  /** Right side of the header row (button, chip). */
  actions?: ReactNode;
  /** Label/value rows. */
  rows?: SectionRow[];
  children?: ReactNode;
}

/** Detail section: header row + label/value rows. */
export function SectionCard({ id, title, actions, rows, children }: SectionCardProps) {
  return (
    <Card id={id} shadow="md" className="scroll-mt-24 bg-content1">
      <CardHeader className="flex items-center justify-between gap-2">
        <h3 className="text-medium font-semibold text-foreground">{title}</h3>
        {actions}
      </CardHeader>
      <CardBody className="gap-0 pt-0">
        {rows && (
          <dl className="divide-y divide-divider">
            {rows.map((r) => (
              <div key={r.label} className="flex items-baseline justify-between gap-4 py-2 text-small">
                <dt className="text-default-500">{r.label}</dt>
                <dd className="text-right text-foreground">{r.value ?? '—'}</dd>
              </div>
            ))}
          </dl>
        )}
        {children}
      </CardBody>
    </Card>
  );
}
