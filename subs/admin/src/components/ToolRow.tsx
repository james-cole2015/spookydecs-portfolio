/**
 * ToolRow — in-app tool action row (#730 refined): icon tile, title, full description
 * (wraps on narrow screens, never truncated), optional status chip, chevron. Local copy
 * of the shared ToolTile/ActionRow shape because that one clamps to a single nowrap line.
 */
import type { ReactNode } from 'react';
import { Button } from '@heroui/react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

export function ToolRow({
  Icon,
  title,
  description,
  onPress,
  status,
}: {
  Icon: LucideIcon;
  title: string;
  description: string;
  onPress: () => void;
  status?: ReactNode;
}) {
  return (
    <Button
      variant="flat"
      onPress={onPress}
      className="h-auto w-full justify-start gap-3 whitespace-normal bg-content2 px-3.5 py-3 text-left"
    >
      <span className="grid h-9 w-9 flex-none place-items-center rounded-[9px] bg-primary/15 text-primary">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-small font-semibold text-foreground">{title}</span>
        <span className="block text-tiny text-default-500">{description}</span>
      </span>
      {status}
      <ChevronRight size={16} className="flex-none text-default-400" aria-hidden="true" />
    </Button>
  );
}
