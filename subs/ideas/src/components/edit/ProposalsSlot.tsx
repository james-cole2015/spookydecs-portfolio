// UC6 slot (#927): Scratchpad card + Drafts panel. EditPage.tsx mounts this and is never edited.
import { useEffect, useRef, useState } from 'react';
import type { Idea } from '../../config/lifecycle';
import DraftsPanel from './DraftsPanel';
import ScratchpadCard from './ScratchpadCard';

export interface ProposalsSlotProps {
  idea: Idea;
  /** True while the page has unsaved edits (Save-before-Tidy, UC5.7). */
  dirty: boolean;
  /** Saves the page; resolves true on success, false on refusal. */
  onSaveFirst: () => Promise<boolean>;
  /** Hand the page a fresh server record (editors re-seed and adopt its updated-at). */
  onChanged: (next: Idea) => void;
  /** The page draft's scratchpad (saved with the page's Save); edited through onScratchpadChange. */
  scratchpad: string;
  onScratchpadChange: (next: string) => void;
}

export default function ProposalsSlot({ idea, dirty, onSaveFirst, onChanged, scratchpad, onScratchpadChange }: ProposalsSlotProps) {
  // Tidy and the draft worker finish asynchronously from the user's point of view: never re-seed the
  // editors over unsaved edits made meanwhile. The result is picked up by the next Save's response.
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  const [held, setHeld] = useState(false);

  const adoptIfClean = (next: Idea): boolean => {
    if (dirtyRef.current) {
      setHeld(true);
      return false;
    }
    setHeld(false);
    onChanged(next);
    return true;
  };

  useEffect(() => {
    if (!dirty) setHeld(false);
  }, [dirty]);

  const planning = idea.status === 'Idea' || idea.status === 'Planning';

  return (
    <>
      <ScratchpadCard
        idea={idea}
        dirty={dirty}
        scratchpad={scratchpad}
        onScratchpadChange={onScratchpadChange}
        onSaveFirst={onSaveFirst}
        adoptIfClean={adoptIfClean}
      />
      {planning && (
        <>
          {held && (
            <p className="text-small text-default-600" role="status" data-testid="drafts-held">
              New drafts are ready. Save your changes to load them.
            </p>
          )}
          <DraftsPanel idea={idea} dirty={dirty} onSaveFirst={onSaveFirst} onChanged={onChanged} adoptIfClean={adoptIfClean} />
        </>
      )}
    </>
  );
}
