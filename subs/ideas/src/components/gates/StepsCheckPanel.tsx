// "Check my steps" (#943): user-triggered plausibility check + the user's attested override.
// Everything shown comes from the server's derived fields (`steps_gate_state`, `steps_check_current`,
// `steps_override_current`, `steps_gate_ok`); the UI never hashes or derives them. The check judges the STORED
// record, so the panel lives on the detail page only (WF-11). The real route costs a model call: it runs on a click.
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, Card, CardBody, CardHeader, Chip, Progress } from '@heroui/react';
import { ConfirmDialog } from '@spookydecs/ui';
import { ApiError, getIdeaV2 } from '../../api/ideasApi';
import { STALE_COPY, isStaleWrite } from '../../api/lifecycleApi';
import { checkSteps, isStepsUnchanged, setStepsAttested, stepsCheckErrorText } from '../../api/stepsCheckApi';
import { attestationOutOfDate, descriptionTodo, shortDate } from '../../config/gates';
import { MIN_STEPS_FOR_BUILD, reasonText, type Idea, type StepsCheckReason } from '../../config/lifecycle';
import { isStaleSaved } from '../../lib/descriptionEval';

export const STEPS_CHECK_PANEL_ID = 'steps-check-panel';

const REASON_LABEL: Record<string, string> = {
  GAP: 'Gap in the plan',
  MISSING_PREREQ: 'Missing prerequisite',
  ORDERING: 'Out of order',
  IMPOSSIBLE: 'Not doable as written',
  MISMATCH: 'Does not match the description',
};

type Busy = 'check' | 'force' | 'confirm' | 'remove' | null;

function stepNumber(idea: Idea, ref?: string): number | undefined {
  if (!ref) return undefined;
  const i = (idea.build_instructions ?? []).findIndex((s) => s.step_id === ref);
  return i >= 0 ? i + 1 : undefined;
}

function ReasonRow({ idea, r }: { idea: Idea; r: StepsCheckReason }) {
  const n = stepNumber(idea, r.step_ref);
  return (
    <li className="flex flex-wrap items-baseline gap-x-2" data-testid="steps-reason">
      <span className="font-medium text-foreground">{REASON_LABEL[r.code] ?? r.code}</span>
      <span className="text-default-600">{r.message}</span>
      {n != null && (
        <RouterLink to={`/${idea.id}/edit#steps`} className="text-primary hover:underline">
          Step {n}
        </RouterLink>
      )}
    </li>
  );
}

export function StepsCheckPanel({ idea, onChanged }: { idea: Idea; onChanged: (next: Idea) => void }) {
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [unchanged, setUnchanged] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const stepCount = (idea.build_instructions ?? []).length;
  const stage = idea.status;
  if (stage !== 'Planning' && !(stage === 'Idea' && stepCount >= MIN_STEPS_FOR_BUILD)) return null;

  const state = idea.steps_gate_state ?? 'missing';
  const check = idea.steps_check;
  const tooThin = stepCount < MIN_STEPS_FOR_BUILD;
  const notRobust = idea.description_robust !== true;
  const blocked = tooThin || notRobust;
  const overrideCurrent = idea.steps_override_current === true;
  const outdatedAttestation = attestationOutOfDate(idea);
  const checkCurrent = idea.steps_check_current === true;
  const working = busy !== null;

  async function refresh(fallback?: Idea) {
    try {
      const fresh = await getIdeaV2(idea.id);
      if (fresh) {
        onChanged(fresh);
        return;
      }
    } catch {
      /* fall through to the response we already hold */
    }
    if (fallback) onChanged(fallback);
  }

  function fail(e: unknown) {
    if (e instanceof ApiError && isStaleWrite(e)) {
      setStale(true);
      setError(STALE_COPY);
      return;
    }
    setError(stepsCheckErrorText(e));
  }

  async function run(force: boolean) {
    setBusy(force ? 'force' : 'check');
    setError('');
    setStale(false);
    setUnchanged(false);
    try {
      await checkSteps(idea.id, { force });
      await refresh();
    } catch (e) {
      if (e instanceof ApiError && isStepsUnchanged(e)) {
        setUnchanged(true);
        // The 409 leaves the stored verdict as it was; nothing to refetch.
      } else {
        fail(e);
      }
    } finally {
      setBusy(null);
    }
  }

  async function attest(next: boolean) {
    setBusy(next ? 'confirm' : 'remove');
    setError('');
    setStale(false);
    try {
      const { data } = await setStepsAttested(idea, next);
      setConfirmOpen(false);
      await refresh(data);
    } catch (e) {
      setConfirmOpen(false);
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function reload() {
    setError('');
    setStale(false);
    await refresh();
  }

  // chip
  let chip: { label: string; color: 'default' | 'success' | 'warning' | 'primary' } = { label: 'Not checked', color: 'default' };
  if (state === 'ok_override') chip = { label: 'Confirmed by you', color: 'primary' };
  else if (state === 'ok_verdict') chip = { label: 'Plausible', color: 'success' };
  else if (state === 'not_plausible') chip = { label: 'Found problems', color: 'warning' };
  else if (state === 'stale') chip = { label: 'Out of date', color: 'warning' };
  else if (outdatedAttestation) chip = { label: 'Confirmation out of date', color: 'warning' };

  const checkedLine = check
    ? `Checked ${shortDate(check.evaluated_at)}${check.model_id ? ` with ${check.model_id.replace(/^us\.anthropic\./, '')}` : ''}.`
    : '';
  const checkLabel = checkCurrent && check ? 'Check again' : 'Check my steps';
  const verdictMuted = !checkCurrent;

  return (
    <Card shadow="sm" id={STEPS_CHECK_PANEL_ID} className="scroll-mt-24" data-testid="steps-check-panel" data-state={state}>
      <CardHeader className="flex items-center justify-between gap-2">
        <h3 className="text-medium font-semibold text-foreground">Check my steps</h3>
        <Chip size="sm" variant="flat" color={chip.color} data-testid="steps-check-chip">
          {chip.label}
        </Chip>
      </CardHeader>
      <CardBody className="gap-3 pt-0 text-small">
        {busy === 'check' || busy === 'force' ? (
          <div role="status" className="flex flex-col gap-2" data-testid="steps-check-running">
            <p className="text-default-600">Checking {stepCount} steps. This can take up to 30 seconds. You can stay on this page.</p>
            <Progress size="sm" isIndeterminate aria-label="Checking your steps" />
          </div>
        ) : (
          <>
            {!check && !tooThin && !notRobust && (
              <p className="text-default-600">
                Igor reads your {stepCount} steps and tells you whether the plan holds together. It can take up to 30 seconds.
              </p>
            )}

            {tooThin && (
              <p className="text-default-600" data-testid="steps-check-thin">
                {reasonText({ code: 'PLAN_TOO_THIN', count: stepCount, min: MIN_STEPS_FOR_BUILD })}
              </p>
            )}
            {!tooThin && notRobust && (
              <p className="text-default-600" data-testid="steps-check-not-robust">
                {isStaleSaved(idea)
                  ? 'Held: the check reads your description, and its check is out of date.'
                  : `Check is unavailable until the description is robust, because the check reads it too. ${
                      descriptionTodo(idea.description_unmet) ?? 'The description is not detailed enough yet.'
                    }.`}{' '}
                You can still confirm the steps yourself.{' '}
                <RouterLink to={`/${idea.id}/edit#description`} className="text-primary hover:underline">
                  {isStaleSaved(idea) ? 'Edit and evaluate' : 'Edit description'}
                </RouterLink>
              </p>
            )}

            {check && (
              <div className={verdictMuted ? 'opacity-70' : undefined} data-testid="steps-verdict">
                <p className="text-default-600">
                  {checkedLine}{' '}
                  {check.verdict === 'plausible' ? 'These steps hang together.' : null}
                </p>
                {check.reasons?.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {check.reasons.map((r, i) => (
                      <ReasonRow key={`${r.code}-${i}`} idea={idea} r={r} />
                    ))}
                  </ul>
                )}
              </div>
            )}

            {state === 'stale' && (
              <p className="text-warning-700 dark:text-warning" data-testid="steps-stale">
                You changed the steps after the last check. Check again before you start the build.
              </p>
            )}
            {state === 'ok_override' && (
              <p className="text-default-600" data-testid="steps-confirmed">
                Confirmed by you on {shortDate(idea.steps_override?.attested_at)}.
                {check ? ` The last check said: ${check.verdict === 'plausible' ? 'plausible' : `found problems (${check.reasons?.length ?? 0})`}.` : ''}
              </p>
            )}
            {state === 'ok_verdict' && overrideCurrent && (
              <p className="text-default-500">You also confirmed these steps on {shortDate(idea.steps_override?.attested_at)}.</p>
            )}
            {outdatedAttestation && state !== 'ok_override' && (
              <p className="text-default-600" data-testid="steps-attest-outdated">
                You confirmed these steps{idea.steps_override?.attested_at ? ` on ${shortDate(idea.steps_override.attested_at)}` : ''}, then changed
                them. Check again or confirm again.
              </p>
            )}

            {unchanged && (
              <div className="flex flex-col items-start gap-2" data-testid="steps-unchanged">
                <p className="text-default-600">{reasonText({ code: 'STEPS_UNCHANGED' })}</p>
                <Button size="sm" variant="flat" onPress={() => void run(true)} data-testid="steps-check-force">
                  Check again anyway
                </Button>
              </div>
            )}
          </>
        )}

        {error && (
          <div role="alert" className="flex flex-col items-start gap-2 text-danger" data-testid="steps-check-error">
            <p>{error}</p>
            {stale && (
              <Button size="sm" variant="flat" onPress={() => void reload()}>
                Reload
              </Button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            color="primary"
            isLoading={busy === 'check'}
            isDisabled={blocked || working}
            onPress={() => void run(false)}
            data-testid="steps-check-btn"
          >
            {busy === 'check' ? 'Checking...' : checkLabel}
          </Button>
          {!tooThin && (
            <Button
              size="sm"
              variant="bordered"
              color="warning"
              isDisabled={working}
              onPress={() => setConfirmOpen(true)}
              data-testid="steps-confirm-btn"
            >
              {state === 'ok_override' ? 'Confirm again' : 'Confirm steps are plausible'}
            </Button>
          )}
          {idea.steps_override != null && (
            <Button size="sm" variant="light" isLoading={busy === 'remove'} isDisabled={working} onPress={() => void attest(false)} data-testid="steps-remove-btn">
              {overrideCurrent ? 'Remove confirmation' : 'Remove old confirmation'}
            </Button>
          )}
        </div>
      </CardBody>

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Confirm these steps are plausible?"
        body={
          <p>
            You are confirming the plan, not the model. This is recorded with today&apos;s date and goes out of date if you change the steps.
          </p>
        }
        confirmLabel="Confirm steps"
        confirmColor="warning"
        isLoading={busy === 'confirm'}
        onConfirm={() => void attest(true)}
        onClose={() => (busy === 'confirm' ? undefined : setConfirmOpen(false))}
        confirmTestId="steps-confirm-ok"
      />
    </Card>
  );
}
