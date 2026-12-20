import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ActionRow } from './ActionRow';

export interface ToolTileProps {
  Icon: LucideIcon;
  title: string;
  description?: string;
  onPress: () => void;
  /** Optional status (e.g. a roll-up Chip) on the right. */
  status?: ReactNode;
}

/** In-app tool: filled ActionRow with chevron and blue icon square. */
export function ToolTile({ Icon, title, description, onPress, status }: ToolTileProps) {
  return <ActionRow Icon={Icon} title={title} description={description} onPress={onPress} trailing={status} />;
}
