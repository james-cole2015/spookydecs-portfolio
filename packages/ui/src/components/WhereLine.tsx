import { MapPin } from 'lucide-react';
import type { ReactNode } from 'react';

export type WhereTone = 'default' | 'success' | 'warning' | 'danger' | 'primary';

const TONE: Record<WhereTone, string> = {
  default: 'text-default-500',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  primary: 'text-primary',
};

export interface WhereLineProps {
  /** Where it is / what state it is in, e.g. "Packed in STOR-TOTE-001". */
  children: ReactNode;
  tone?: WhereTone;
  className?: string;
}

/** Status-aware one-line location/state ("where is this right now?"). */
export function WhereLine({ children, tone = 'default', className = '' }: WhereLineProps) {
  return (
    <p className={`flex items-center gap-1.5 text-small ${TONE[tone]} ${className}`}>
      <MapPin size={14} className="flex-none" aria-hidden="true" />
      <span className="truncate">{children}</span>
    </p>
  );
}
