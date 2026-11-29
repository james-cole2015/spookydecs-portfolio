import type { ReactNode } from 'react';
import { Card, CardBody, Tooltip } from '@heroui/react';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';

export interface SubTileProps {
  Icon: LucideIcon;
  title: string;
  description?: string;
  /** Link out to the sub. Omit (or set `disabled`) for a dimmed "coming soon" tile. */
  href?: string;
  disabled?: boolean;
  /** Optional status line / chip. */
  status?: ReactNode;
}

/** Link-out to another sub: outlined, icon, short copy, hostname as tooltip. */
export function SubTile({ Icon, title, description, href, disabled, status }: SubTileProps) {
  const inactive = disabled || !href;
  const host = (() => {
    try {
      return href ? new URL(href).hostname : '';
    } catch {
      return '';
    }
  })();
  const card = (
    <Card
      shadow="none"
      isPressable={!inactive}
      as={inactive ? 'div' : 'a'}
      {...(inactive ? {} : { href, target: '_blank', rel: 'noopener noreferrer' })}
      className={`h-full border border-default-200 bg-transparent ${inactive ? 'opacity-60' : 'hover:border-primary'}`}
    >
      <CardBody className="gap-2">
        <div className="flex items-center gap-2">
          <Icon size={18} className="text-primary" aria-hidden="true" />
          <h3 className="flex-1 text-medium font-semibold text-foreground">{title}</h3>
          {!inactive && <ArrowUpRight size={16} className="text-default-400" aria-hidden="true" />}
        </div>
        {description && <p className="text-small text-default-500">{description}</p>}
        {inactive ? <p className="text-tiny text-default-400">Coming soon</p> : status}
      </CardBody>
    </Card>
  );
  return host ? (
    <Tooltip content={host} placement="bottom" delay={400}>
      <div className="h-full">{card}</div>
    </Tooltip>
  ) : (
    card
  );
}
