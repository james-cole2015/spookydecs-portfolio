// UC6 stub (#926): renders nothing. #927 replaces this body (Scratchpad card + Drafts panel) and never edits EditPage.tsx.
import type { Idea } from '../../config/lifecycle';

export interface ProposalsSlotProps {
  idea: Idea;
  /** True while the page has unsaved edits (Save-before-Tidy, UC5.7). */
  dirty: boolean;
  /** Saves the page; resolves true on success, false on refusal. */
  onSaveFirst: () => Promise<boolean>;
  /** Hand the page a fresh server record (editors re-seed and adopt its updated-at). */
  onChanged: (next: Idea) => void;
  /** The page draft's scratchpad (saved with the page's Save); #927 edits it through onScratchpadChange. */
  scratchpad: string;
  onScratchpadChange: (next: string) => void;
}

export default function ProposalsSlot(_props: ProposalsSlotProps) {
  return null;
}
