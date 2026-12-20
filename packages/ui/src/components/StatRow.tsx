export type StatTone = 'default' | 'success' | 'warning' | 'danger' | 'primary';

export interface StatItem {
  label: string;
  value: number | string;
  /** Colored status dot before the number. Omit for a plain stat. */
  tone?: StatTone;
}

const DOT: Record<StatTone, string> = {
  default: 'bg-default-400',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  primary: 'bg-primary',
};

export interface StatRowProps {
  stats: StatItem[];
  /** `onPanel` = light text for use inside a HeroBanner. */
  onPanel?: boolean;
  className?: string;
}

/** Row of number + label stats, optionally with a colored dot. No emoji. */
export function StatRow({ stats, onPanel = false, className = '' }: StatRowProps) {
  return (
    <dl className={`flex flex-wrap gap-x-8 gap-y-3 ${className}`}>
      {stats.map((s) => (
        <div key={s.label} className="flex flex-col">
          <dd
            className={`flex items-center gap-2 text-2xl font-semibold tabular-nums ${
              onPanel ? 'text-white' : 'text-foreground'
            }`}
          >
            {s.tone && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[s.tone]}`} />}
            {s.value}
          </dd>
          <dt className={`order-last text-tiny ${onPanel ? 'text-primary-200' : 'text-default-500'}`}>{s.label}</dt>
        </div>
      ))}
    </dl>
  );
}
