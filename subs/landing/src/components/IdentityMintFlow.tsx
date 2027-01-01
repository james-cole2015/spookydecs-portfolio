/**
 * IdentityMintFlow — the self-service "dungeon entrance" (#365).
 *
 * Two-step, fully-manual flow (no token handling, no auto-login):
 *   1. Generate → POST {API_ENDPOINT}/demo/session (public, unauthenticated) mints a
 *      throwaway Cognito user (DCC-themed username + random permanent password,
 *      env:demo + role:admin) and returns the plaintext creds to copy.
 *   2. Enter → a plain link to the genuine login on the environment's login host
 *      (config AUTH_URL), redirecting to admin. The visitor pastes the creds and
 *      logs in through real Cognito.
 *
 * Showcasing the real auth flow is a deliberate portfolio plus. Enter stays disabled
 * until Generate succeeds, so the visitor always has creds in hand before they go.
 *
 * Credential hygiene (show-once): the minted creds live ONLY in in-memory React state —
 * never localStorage/sessionStorage — so a page reload or re-roll clears them. Enter
 * opens auth in a NEW tab (target=_blank) so the landing tab stays put and the creds
 * remain visible to copy/paste without persisting them anywhere. A warning makes the
 * show-once behavior explicit, mirroring how AWS/GitHub surface a secret exactly once.
 */
import { useEffect, useState } from 'react';
import { Button, Snippet, Tooltip } from '@heroui/react';
import { AlertTriangle, ArrowRight, Dices, Loader2 } from 'lucide-react';
import { useConfig } from '@spookydecs/ui';
import { useSeason } from '../season/SeasonProvider';
import { SEASON_COPY } from '../season/seasons';
import { enterDemoUrl, MINT_SESSION_PATH } from '../config/landingConfig';

interface MintedIdentity {
  username: string;
  display_name: string;
  password: string;
}

type MintState = 'idle' | 'minting' | 'minted' | 'error';

// Show-once hardening (#447): auto-hide the minted creds after this many seconds
// so an abandoned session doesn't leave a plaintext admin login on screen.
const AUTOHIDE_SECONDS = 60;
// Below this many seconds the countdown bar shifts warning → danger.
const AUTOHIDE_URGENT_SECONDS = 10;

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function IdentityMintFlow() {
  const config = useConfig();
  const { API_ENDPOINT } = config;
  const { season } = useSeason();
  const copy = SEASON_COPY[season];

  const [state, setState] = useState<MintState>('idle');
  const [identity, setIdentity] = useState<MintedIdentity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  // Countdown → auto-hide (#447). One 1s timer per tick; cleanup clears it on
  // unmount and on re-roll (secondsLeft resets), so no leaked/duplicate timers.
  useEffect(() => {
    if (secondsLeft === null) return;
    if (secondsLeft <= 0) {
      setIdentity(null);
      setState('idle');
      setSecondsLeft(null);
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => (s === null ? null : s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  async function handleGenerate() {
    setState('minting');
    setError(null);
    try {
      const res = await fetch(`${API_ENDPOINT}${MINT_SESSION_PATH}`, { method: 'POST' });
      if (res.status === 429) {
        throw new Error('Too many crawlers entering at once — wait a moment and try again.');
      }
      if (!res.ok) throw new Error(`Mint failed (${res.status})`);
      const body = await res.json();
      const data: MintedIdentity = body?.data ?? body;
      if (!data?.username || !data?.password) throw new Error('Mint returned no credentials.');
      setIdentity(data);
      setState('minted');
      setSecondsLeft(AUTOHIDE_SECONDS);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate an identity.');
      setState('error');
    }
  }

  const minting = state === 'minting';

  return (
    <div className="sd-chip flex flex-col gap-4 rounded-xl px-5 py-5 backdrop-blur">
      <div>
        <p className="text-sm font-semibold text-foreground">Generate your crawler identity</p>
        <p className="mt-1 text-sm text-foreground/70">
          Roll a throwaway demo login — full access, wiped at the weekly floor collapse. Copy the
          credentials, then enter through the real sign-in.
        </p>
      </div>

      {/* Minted credentials */}
      {identity && (
        <div className="flex flex-col gap-2 rounded-lg bg-foreground/5 p-3">
          <p className="text-sm text-foreground">
            You are <span className="font-semibold sd-accent-text">{identity.display_name}</span>.
          </p>
          <label className="text-xs uppercase tracking-wide text-foreground/60">Username</label>
          <Snippet symbol="" variant="bordered" size="sm" className="w-full" codeString={identity.username}>
            {identity.username}
          </Snippet>
          <label className="text-xs uppercase tracking-wide text-foreground/60">Password</label>
          <Snippet symbol="" variant="bordered" size="sm" className="w-full" codeString={identity.password}>
            {identity.password}
          </Snippet>
          <p className="flex items-start gap-1.5 text-xs font-medium text-warning">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Copy these now — for security they’re shown only once, and auto-hide when the timer
              runs out (or if you reload / re-roll). You can always generate a new identity.
            </span>
          </p>

          {/* Auto-hide countdown (#447) — depleting bar + label, toast-dismiss style. */}
          {secondsLeft !== null && (
            <div className="mt-1 flex flex-col gap-1" aria-hidden="true">
              <div className="flex items-center justify-between text-xs font-medium text-foreground/60">
                <span>Auto-hides in</span>
                <span
                  className={`font-mono tabular-nums ${
                    secondsLeft <= AUTOHIDE_URGENT_SECONDS ? 'text-danger' : 'text-warning'
                  }`}
                >
                  {formatCountdown(secondsLeft)}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-foreground/10">
                <div
                  className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${
                    secondsLeft <= AUTOHIDE_URGENT_SECONDS ? 'bg-danger' : 'bg-warning'
                  }`}
                  style={{ width: `${(secondsLeft / AUTOHIDE_SECONDS) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          onPress={handleGenerate}
          isDisabled={minting}
          size="lg"
          variant="bordered"
          startContent={
            minting ? <Loader2 size={18} className="animate-spin" /> : <Dices size={18} />
          }
          className="font-semibold"
        >
          {minting ? 'Generating…' : identity ? 'Re-roll identity' : 'Generate identity'}
        </Button>

        <Tooltip
          content={
            identity
              ? 'Opens the real sign-in in a new tab — paste your username and password.'
              : 'Generate an identity first.'
          }
          placement="bottom"
        >
          {/* span wrapper keeps the tooltip working while the link is disabled */}
          <span className="inline-flex">
            <Button
              as={identity ? 'a' : 'button'}
              href={identity ? enterDemoUrl(config) : undefined}
              target={identity ? '_blank' : undefined}
              rel={identity ? 'noopener noreferrer' : undefined}
              isDisabled={!identity}
              size="lg"
              endContent={<ArrowRight size={18} />}
              className="sd-cta font-semibold"
            >
              {copy.cta}
            </Button>
          </span>
        </Tooltip>
      </div>
    </div>
  );
}
