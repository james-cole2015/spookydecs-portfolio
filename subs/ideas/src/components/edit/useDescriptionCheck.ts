// Evaluate and Confirm checklist flows (UC14, #945), shared by the edit card, the Tidy-accept alert and the
// detail block. Both save first when the page is dirty (the server judges the STORED text, UC5b) and adopt the
// refreshed idea only while the page is still clean (the dirty-ref guard from ProposalsSlot): adopting over
// unsaved edits would re-seed the editors and a later Save would write old ticks over the verdict.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, getIdeaV2 } from '../../api/ideasApi';
import { STALE_COPY, isStaleWrite } from '../../api/lifecycleApi';
import {
  confirmDescriptionCheck,
  descriptionCheckErrorText,
  evaluateDescription,
  unchangedInfo,
} from '../../api/descriptionCheckApi';
import { readUpdatedAt, type Idea } from '../../config/lifecycle';

export type DescriptionBusy = null | 'saving' | 'evaluating' | 'confirming';

export interface UseDescriptionCheckOptions {
  idea: Idea;
  /** True while the page has unsaved edits. The detail page has no draft: omit. */
  dirty?: boolean;
  /** Saves the page; resolves true on success. Omit on the detail page. */
  onSaveFirst?: () => Promise<boolean>;
  /** Hand the page the fresh record (editors re-seed, version token adopted). */
  onChanged: (next: Idea) => void;
}

export interface DescriptionCheckController {
  busy: DescriptionBusy;
  error: string | null;
  /** A 409 DESCRIPTION_UNCHANGED: offer "Evaluate again anyway". */
  unchanged: { evaluatedAt?: string } | null;
  /** The call finished but the page had unsaved edits, so the result was not adopted. */
  held: boolean;
  evaluate: (force?: boolean) => Promise<void>;
  confirm: () => Promise<void>;
  clear: () => void;
}

export function useDescriptionCheck({ idea, dirty = false, onSaveFirst, onChanged }: UseDescriptionCheckOptions): DescriptionCheckController {
  const [busy, setBusy] = useState<DescriptionBusy>(null);
  const [error, setError] = useState<string | null>(null);
  const [unchanged, setUnchanged] = useState<{ evaluatedAt?: string } | null>(null);
  const [held, setHeld] = useState(false);

  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
    if (!dirty) setHeld(false);
  }, [dirty]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true; // StrictMode mounts, unmounts and re-mounts in dev: the flag must be re-armed
    return () => {
      alive.current = false;
    };
  }, []);
  const set = <T,>(fn: (v: T) => void, v: T) => {
    if (alive.current) fn(v);
  };

  const clear = useCallback(() => {
    setError(null);
    setUnchanged(null);
    setHeld(false);
  }, []);

  /** Refetch (the check response carries no `item`) and adopt only if the page is still clean. */
  async function adoptFresh(): Promise<void> {
    const fresh = await getIdeaV2(idea.id);
    if (!fresh) {
      set(setError, 'This idea no longer exists.');
      return;
    }
    if (dirtyRef.current) {
      set(setHeld, true);
      return;
    }
    set(setHeld, false);
    onChanged(fresh);
  }

  async function saveFirst(): Promise<boolean> {
    if (!dirty || !onSaveFirst) return true;
    set(setBusy, 'saving');
    if (await onSaveFirst()) return true;
    set(setError, 'Fix the errors above, then evaluate.');
    return false;
  }

  async function evaluate(force = false): Promise<void> {
    clear();
    set(setBusy, dirty ? 'saving' : 'evaluating');
    try {
      if (!(await saveFirst())) return;
      set(setBusy, 'evaluating');
      await evaluateDescription(idea.id, { force });
      await adoptFresh();
    } catch (e) {
      const same = unchangedInfo(e);
      if (same) set(setUnchanged, same);
      else set(setError, descriptionCheckErrorText(e));
    } finally {
      set(setBusy, null);
    }
  }

  async function confirm(): Promise<void> {
    clear();
    set(setBusy, dirty ? 'saving' : 'confirming');
    try {
      let target: Idea = idea;
      if (dirty && onSaveFirst) {
        if (!(await onSaveFirst())) {
          set(setError, 'Fix the errors above, then confirm.');
          return;
        }
        // The save moved the version token; the prop is one render behind, so read the saved record.
        const saved = await getIdeaV2(idea.id);
        if (saved) target = saved;
      }
      set(setBusy, 'confirming');
      await confirmDescriptionCheck(target, readUpdatedAt(target));
      await adoptFresh();
    } catch (e) {
      if (e instanceof ApiError && isStaleWrite(e)) set(setError, STALE_COPY);
      else set(setError, descriptionCheckErrorText(e));
    } finally {
      set(setBusy, null);
    }
  }

  return { busy, error, unchanged, held, evaluate, confirm, clear };
}
