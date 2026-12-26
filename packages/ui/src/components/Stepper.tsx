import { Check } from 'lucide-react';

export type StepperProps = {
  steps: string[];
  /** 1-based index of the current step. */
  current: number;
  /** Show a "Step {current} of {steps.length}" caption above the list. */
  showCount?: boolean;
  /** Hide non-current labels below the `sm` breakpoint (CSS only). */
  compact?: boolean;
  /** Replaces the default `mb-6` on the list when provided. */
  className?: string;
};

/**
 * Numbered wizard stepper (#747, promoted to the shared package in #765): completed steps
 * show a check, the current step is filled blue, later steps are muted. Display only; the
 * wizard owns navigation. Defaults reproduce the original storage render exactly.
 */
export function Stepper({ steps, current, showCount = false, compact = false, className }: StepperProps) {
  const list = (
    <ol className={`${className ?? 'mb-6'} flex flex-wrap items-center gap-2`} aria-label="Progress">
      {steps.map((label, i) => {
        const n = i + 1;
        const done = current > n;
        const on = current === n;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={on ? 'step' : undefined}>
            {i > 0 && <span aria-hidden="true" className="h-px w-7 bg-default-300" />}
            <span
              className={`grid h-6 w-6 place-items-center rounded-full text-tiny font-semibold ${
                on ? 'bg-primary text-primary-foreground' : done ? 'bg-primary/15 text-primary' : 'bg-default-100 text-default-500'
              }`}
            >
              {done ? <Check size={14} aria-hidden="true" /> : n}
            </span>
            <span
              className={`text-small font-medium ${on ? 'text-foreground' : done ? 'text-default-600' : 'text-default-400'}${
                compact && !on ? ' hidden sm:inline' : ''
              }`}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
  if (!showCount) return list;
  return (
    <>
      <p className="text-small text-default-500">
        Step {current} of {steps.length}
      </p>
      {list}
    </>
  );
}
