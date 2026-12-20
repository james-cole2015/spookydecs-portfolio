export type StatTone = 'default' | 'success' | 'warning' | 'danger' | 'primary';

export interface StatItem {
  label: string;
  value: number | string;
  /** Colored status dot before the number. Omit for a plain stat. */
  tone?: StatTone;
  /** `layout="grid"` only: stat spans both cells (e.g. an odd last stat). */
  span?: 2;
  /** Tooltip / extra meaning that does not fit in the label. */
  title?: string;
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
  /** `row` (default) = wrapping flex row; `grid` = 2-col grid, centered stats, dot beside the label. */
  layout?: 'row' | 'grid';
  /** `sm` = tighter number size (grid layout). Default `md`. */
  size?: 'md' | 'sm';
}

/** Row of number + label stats, optionally with a colored dot. No emoji. */
export function StatRow({ stats, onPanel = false, className = '', layout = 'row', size = 'md' }: StatRowProps) {
  if (layout === 'grid') {
    return (
      <dl className={`grid grid-cols-2 content-start items-start gap-x-4 gap-y-3 ${className}`}>
        {stats.map((s) => (
          <div
            key={s.label}
            title={s.title}
            className={`flex flex-col items-center text-center ${s.span === 2 ? 'col-span-2' : ''}`}
          >
            <dd
              className={`font-semibold tabular-nums ${size === 'sm' ? 'text-2xl' : 'text-3xl'} ${
                onPanel ? 'text-white' : 'text-foreground'
              }`}
            >
              {s.value}
            </dd>
            <dt className={`order-last text-tiny ${onPanel ? 'text-primary-200' : 'text-default-500'}`}>
              {/* Label text is what centers under the number; the dot hangs off its left edge. */}
              <span className="relative inline-block">
                {s.tone && (
                  <span
                    aria-hidden="true"
                    className={`absolute right-full top-1 mr-1.5 h-2 w-2 rounded-full ${DOT[s.tone]}`}
                  />
                )}
                {s.label}
              </span>
            </dt>
          </div>
        ))}
      </dl>
    );
  }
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
