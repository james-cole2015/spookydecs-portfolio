import type { ReactNode } from 'react';
import { Button } from '@heroui/react';
import type { LucideIcon } from 'lucide-react';
import { ChevronRight } from 'lucide-react';

export interface ActionRowProps {
  Icon: LucideIcon;
  title: string;
  description?: string;
  onPress?: () => void;
  href?: string;
  /** Right-aligned content (status chip) shown before the chevron. */
  trailing?: ReactNode;
  isDisabled?: boolean;
}

/** Filled action row: blue icon square, title/description, chevron. The "tool" shape. */
export function ActionRow({ Icon, title, description, onPress, href, trailing, isDisabled }: ActionRowProps) {
  const linkProps = href ? ({ as: 'a', href } as const) : {};
  return (
    <Button
      {...linkProps}
      variant="flat"
      onPress={onPress}
      isDisabled={isDisabled}
      className="h-auto w-full justify-start gap-3 bg-content2 px-3 py-3 text-left"
    >
      <span className="grid h-9 w-9 flex-none place-items-center rounded-medium bg-primary/15 text-primary">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-small font-semibold text-foreground">{title}</span>
        {description && <span className="line-clamp-2 block text-tiny text-default-500">{description}</span>}
      </span>
      {trailing}
      <ChevronRight size={16} className="flex-none text-default-400" aria-hidden="true" />
    </Button>
  );
}
