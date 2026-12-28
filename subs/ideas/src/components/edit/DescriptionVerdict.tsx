// Igor's per-prompt verdict (UC14, #945): what, size, where, look, each Met / Not met with Igor's reason, set
// against the four ticks (the override). A stale verdict stays visible but muted and labelled "(old check)".
import { Card, CardBody, CardHeader, Chip } from '@heroui/react';
import { AlertTriangle, Check, Circle } from 'lucide-react';
import { readDescriptionVerdict } from '../../api/descriptionCheckApi';
import { shortDate } from '../../config/gates';
import type { Idea } from '../../config/lifecycle';
import {
  PROMPT_KEYS,
  PROMPT_LABELS,
  STALE_BANNER_PENDING,
  STALE_BANNER_SAVED,
  STATE_TAG,
  promptState,
} from '../../lib/descriptionEval';
import type { DescriptionAttest } from './draft';

interface Props {
  idea: Idea;
  /** The ticks as the editor shows them (draft). */
  ticks: DescriptionAttest;
  staleSaved: boolean;
  stalePending: boolean;
}

export function StaleBanner({ pending }: { pending: boolean }) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-medium bg-warning/10 p-3 text-small text-foreground" data-testid="description-stale">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />
      <span>{pending ? STALE_BANNER_PENDING : STALE_BANNER_SAVED}</span>
    </div>
  );
}

export default function DescriptionVerdict({ idea, ticks, staleSaved, stalePending }: Props) {
  const verdict = readDescriptionVerdict(idea);
  if (!verdict) return null;
  const old = staleSaved;
  const overridden = idea.description_check_overridden === true;
  const manual = idea.description_check_source === 'manual';

  return (
    <Card shadow="none" className="mt-4 border border-divider" data-testid="description-verdict" data-stale={String(old)}>
      <CardHeader className="flex items-center justify-between gap-2 pb-0">
        <h4 className="text-small font-semibold text-foreground">Igor&apos;s check</h4>
        <div className="flex flex-wrap items-center gap-2">
          {old ? (
            <Chip size="sm" variant="flat" color="warning">
              Out of date
            </Chip>
          ) : verdict.evaluatedAt ? (
            <Chip size="sm" variant="flat" color="success">
              Checked {shortDate(verdict.evaluatedAt)}
            </Chip>
          ) : null}
          {overridden && (
            <Chip size="sm" variant="flat" color="secondary" data-testid="verdict-overridden">
              You changed the verdict
            </Chip>
          )}
        </div>
      </CardHeader>
      <CardBody className="gap-3">
        {(old || stalePending) && <StaleBanner pending={!old} />}
        <ul className={`flex flex-col gap-3 ${old ? 'opacity-70' : ''}`}>
          {PROMPT_KEYS.map((k) => {
            const p = verdict.prompts[k];
            if (!p) return null;
            const tick = ticks[k];
            const state = promptState(tick, p.met);
            const tag = STATE_TAG[state];
            const icon = old ? (
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-label="Kept, not counting" />
            ) : tick ? (
              <Check size={16} className="mt-0.5 shrink-0 text-success" aria-label="Counts" />
            ) : state === 'unmet' ? (
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-label="Not covered" />
            ) : (
              <Circle size={16} className="mt-0.5 shrink-0 text-default-400" aria-label="Not ticked" />
            );
            return (
              <li key={k} className="flex items-start gap-2 text-small" data-testid={`verdict-${k}`} data-state={state}>
                {icon}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="font-semibold">{PROMPT_LABELS[k]}</b>
                    {old && <span className="text-tiny text-default-500">(old check)</span>}
                    <Chip size="sm" variant="flat" color={p.met ? 'success' : 'warning'}>
                      {p.met ? 'Met' : 'Not met'}
                    </Chip>
                  </span>
                  {p.reason && <span className="break-words text-default-600">{p.reason}</span>}
                  {tag && (
                    <span className="text-tiny text-secondary" data-testid={`verdict-tag-${k}`}>
                      {tag}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!old && (
          <p className="text-tiny text-default-500" data-testid="verdict-source">
            {manual
              ? "Set by you. Igor's check is kept as a record."
              : `Set by Igor${verdict.modelId ? `, ${verdict.modelId.replace(/^us\.anthropic\./, '')}` : ''}`}
          </p>
        )}
      </CardBody>
    </Card>
  );
}
