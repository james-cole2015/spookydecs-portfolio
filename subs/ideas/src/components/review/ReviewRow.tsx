// One idea on the review screen with the actions its reason allows (#928, H-3).
// Every write goes through the shared `putIdea` (echoes id/title/season, N-10), carries
// `expected_updated_at`, and never sends `target_year: null`.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, CardBody, Input, Popover, PopoverContent, PopoverTrigger } from '@heroui/react';
import { SeasonChip, StatusChip, useToast } from '@spookydecs/ui';
import { ApiError, putIdea, type GateReason } from '../../api/ideasApi';
import { STAGE_COLOR, carryOverYear, readUpdatedAt, reasonText, type Idea } from '../../config/lifecycle';
import { formatDate } from '../../lib/format';
import { SendBackModal } from '../SendBackModal';
import {
  REASON_ACTIONS,
  REASON_COLOR,
  REASON_LABEL,
  touchedText,
  warningText,
  whyText,
  type Reason,
} from './reviewGroups';

export interface ReviewRowProps {
  idea: Idea;
  reason: Reason;
  now: Date;
  /** The server flag cleared: the row leaves the queue and counts as reviewed. */
  onResolved: (id: string) => void;
  /** The write succeeded but the idea is still in the queue: swap in the fresh copy. */
  onUpdated: (idea: Idea) => void;
  /** 409 STALE_WRITE: the page refetches. */
  onStaleWrite: () => void;
}

interface RowError {
  message: string;
  reasons: GateReason[];
}

function toRowError(e: unknown): RowError {
  if (e instanceof ApiError) {
    const reasons = e.reasons ?? [];
    if (e.code === 'STALE_WRITE' || reasons.some((r) => r.code === 'STALE_WRITE')) {
      return { message: reasonText({ code: 'STALE_WRITE' }) + ' Reloading.', reasons: [] };
    }
    return { message: reasons.length ? '' : e.message, reasons };
  }
  return { message: e instanceof Error ? e.message : 'Something went wrong.', reasons: [] };
}

export function ReviewRow({ idea, reason, now, onResolved, onUpdated, onStaleWrite }: ReviewRowProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<RowError | null>(null);
  const [passOpen, setPassOpen] = useState(false);
  const [passReason, setPassReason] = useState('');
  const [sendBackOpen, setSendBackOpen] = useState(false);

  const actions = REASON_ACTIONS[reason];
  const year = carryOverYear(idea, now);
  const version = readUpdatedAt(idea);

  /** Run one PUT; resolve the row when the server flag clears, otherwise show the fresh copy. */
  async function write(label: string, patch: Record<string, unknown>, after?: () => void): Promise<boolean> {
    setBusy(label);
    setError(null);
    try {
      const { data, warnings } = await putIdea(idea, patch, { expectedUpdatedAt: version });
      for (const w of warnings) toast.showWarning(warningText(w));
      after?.();
      if (!data || data.review_reason == null) onResolved(idea.id);
      else onUpdated(data);
      return true;
    } catch (e) {
      const re = toRowError(e);
      setError(re);
      if (e instanceof ApiError && (e.code === 'STALE_WRITE' || e.reasons.some((r) => r.code === 'STALE_WRITE'))) {
        onStaleWrite();
      }
      return false;
    } finally {
      setBusy(null);
    }
  }

  const keep = () => write('keep', {});
  const carry = () => write('carry', { target_year: year });
  const pass = async () => {
    const trimmed = passReason.trim();
    const ok = await write('pass', { status: 'Passed', ...(trimmed ? { passed_reason: trimmed } : {}) });
    if (ok) setPassOpen(false);
  };
  const plan = () => navigate(reason === 'stale' ? `/${idea.id}/edit?plan=1` : `/${idea.id}/edit`);

  const sendBack = async ({ reason: why, targetYear }: { reason?: string; targetYear?: number }) => {
    const trimmed = why?.trim();
    await write(
      'sendBack',
      {
        status: 'Planning',
        send_back: true,
        ...(trimmed ? { send_back_reason: trimmed } : {}),
        ...(typeof targetYear === 'number' ? { target_year: targetYear } : {}),
      },
      () => setSendBackOpen(false),
    );
  };

  return (
    <Card shadow="sm" data-testid="review-row" data-idea-id={idea.id}>
      <CardBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/${idea.id}`} className="min-w-0 break-words text-medium font-semibold text-foreground hover:underline">
            {idea.title}
          </Link>
          <StatusChip value={REASON_LABEL[reason]} colorMap={REASON_COLOR} size="sm" />
          <StatusChip value={idea.status} colorMap={STAGE_COLOR} size="sm" />
          <SeasonChip value={idea.season} size="sm" />
        </div>
        <p className="text-small text-default-500">
          {whyText(reason, idea)} {touchedText(idea.last_touched_at, formatDate)}.
        </p>

        {error && (
          <div role="alert" className="text-small text-danger">
            {error.message && <p>{error.message}</p>}
            {error.reasons.map((r, i) => (
              <p key={`${r.code}-${i}`}>{reasonText(r)}</p>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {actions.includes('keep') && (
            <Button size="sm" color="primary" variant="flat" onPress={keep} isLoading={busy === 'keep'} isDisabled={!!busy}>
              Keep
            </Button>
          )}
          {actions.includes('carry') && (
            <Button size="sm" color="primary" variant="flat" onPress={carry} isLoading={busy === 'carry'} isDisabled={!!busy}>
              Carry to {year}
            </Button>
          )}
          {actions.includes('sendBack') && (
            <Button size="sm" color="primary" variant="flat" onPress={() => setSendBackOpen(true)} isDisabled={!!busy}>
              Send back
            </Button>
          )}
          {actions.includes('plan') && (
            <Button size="sm" variant="flat" onPress={plan} isDisabled={!!busy}>
              Plan it
            </Button>
          )}
          {actions.includes('pass') && (
            <Popover isOpen={passOpen} onOpenChange={setPassOpen} placement="bottom">
              <PopoverTrigger>
                <Button size="sm" color="warning" variant="flat" isDisabled={!!busy && busy !== 'pass'}>
                  Pass
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-72 items-stretch gap-2 p-3">
                <Input
                  label="Reason (optional)"
                  size="sm"
                  value={passReason}
                  onValueChange={setPassReason}
                  classNames={{ input: 'text-base' }}
                />
                <Button size="sm" color="warning" onPress={pass} isLoading={busy === 'pass'}>
                  Pass on this idea
                </Button>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </CardBody>

      {actions.includes('sendBack') && (
        <SendBackModal
          title={idea.title}
          isOpen={sendBackOpen}
          onClose={() => setSendBackOpen(false)}
          onConfirm={sendBack}
          defaultTargetYear={year}
          isLoading={busy === 'sendBack'}
          error={error ? { message: error.message, reasons: error.reasons } : undefined}
          variant="carryOver"
        />
      )}
    </Card>
  );
}
