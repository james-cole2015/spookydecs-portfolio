/**
 * KpiRow — four-up KPI strip for the dashboard stat panels (#730 refined layout).
 * Each KPI is a number over a dot-labelled caption, separated by vertical dividers.
 * Local to admin (the shared StatRow is a boxed-tile grid; this is the flat strip).
 */
export type KpiTone = 'danger' | 'warning' | 'yellow' | 'success' | 'none';

export interface Kpi {
  label: string;
  /** undefined = still loading, null = unavailable / no data source. */
  value: number | null | undefined;
  tone?: KpiTone;
  title?: string;
}

const DOT: Record<KpiTone, string> = {
  danger: 'bg-danger',
  warning: 'bg-warning',
  yellow: 'bg-yellow-500',
  success: 'bg-success',
  none: '',
};

function display(v: Kpi['value']): string {
  if (v === undefined) return '…';
  if (v === null) return '–';
  return String(v);
}

export function KpiRow({ kpis }: { kpis: Kpi[] }) {
  return (
    <dl className="grid flex-1 grid-cols-2 content-center gap-y-3.5 sm:grid-cols-4">
      {kpis.map((k) => (
        <div
          key={k.label}
          title={k.title}
          className="flex flex-col gap-0.5 border-l border-divider px-3.5 first:border-l-0 first:pl-0 max-sm:odd:border-l-0 max-sm:odd:pl-0"
        >
          <dt className="order-2 flex items-center gap-1.5 text-tiny text-default-500">
            {k.tone && k.tone !== 'none' && (
              <span aria-hidden="true" className={`h-2 w-2 flex-none rounded-full ${DOT[k.tone]}`} />
            )}
            {k.label}
          </dt>
          <dd className="order-1 text-[22px] font-semibold leading-tight tracking-tight tabular-nums text-foreground">
            {display(k.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
