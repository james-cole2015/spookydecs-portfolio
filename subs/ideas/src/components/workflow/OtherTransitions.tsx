// "Other ways to move an idea" (#943): one container, three compact informational rows. No buttons.
import { ArrowRight, Archive, RotateCcw, Undo2 } from 'lucide-react';
import { Card } from '@heroui/react';
import { Typography } from '@spookydecs/ui';
import { ALTERNATIVE_TRANSITIONS, type AlternativeTransition } from './workflowModel';

const ICON: Record<AlternativeTransition['id'], typeof Undo2> = { 'send-back': Undo2, pass: Archive, restore: RotateCcw };

export function OtherTransitions() {
  return (
    <section className="flex flex-col gap-3" data-testid="gate-informational" aria-labelledby="other-transitions-heading">
      <Typography type="h5" as="h3">
        <span id="other-transitions-heading">Other ways to move an idea</span>
      </Typography>
      <Card shadow="none" className="border border-divider bg-content1">
        <ul className="divide-y divide-divider">
          {ALTERNATIVE_TRANSITIONS.map((t) => {
            const Icon = ICON[t.id];
            return (
              <li key={t.id} className="flex items-start gap-3 p-3 sm:px-4" data-testid={`alt-${t.id}`}>
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-medium bg-default-100 text-default-600" aria-hidden="true">
                  <Icon size={14} />
                </span>
                <div className="flex min-w-0 flex-col gap-0.5 text-small">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium text-foreground">{t.name}</span>
                    <span className="flex items-center gap-1 text-tiny text-default-500">
                      {t.from}
                      <ArrowRight size={12} aria-hidden="true" />
                      {t.to}
                    </span>
                  </div>
                  <span className="text-default-600">{t.description}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
