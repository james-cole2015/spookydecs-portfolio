// StageActions slot (UC4). #768 mounts this in the detail header and renders nothing;
// #929 replaces the body with Start build / Send back and never edits DetailPage.tsx.
import type { Idea } from '../config/lifecycle';

export interface StageActionsProps {
  idea: Idea;
  onChanged: (next: Idea) => void;
}

export function StageActions(_props: StageActionsProps) {
  return null;
}
