import { Check } from 'lucide-react';

/**
 * Numbered wizard stepper (#747): completed steps show a check, the current step is
 * filled blue, later steps are muted. Display only; the wizard owns navigation.
 */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-6 flex flex-wrap items-center gap-2" aria-label="Progress">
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
            <span className={`text-small font-medium ${on ? 'text-foreground' : done ? 'text-default-600' : 'text-default-400'}`}>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
