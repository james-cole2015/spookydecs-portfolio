import { Sparkles } from 'lucide-react';

export interface LogoMarkProps {
  /** Square size in px. Default 32. */
  size?: number;
  /** Render white-on-translucent for use on a HeroBanner / deep-blue panel. */
  onPanel?: boolean;
  className?: string;
}

/** The SpookyDecs mark: sparkle in a rounded square. Shared by AppHeader, login and HeroBanner. */
export function LogoMark({ size = 32, onPanel = false, className = '' }: LogoMarkProps) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`grid flex-none place-items-center rounded-lg ${
        onPanel ? 'bg-white text-primary-900' : 'bg-primary text-primary-foreground'
      } ${className}`}
    >
      <Sparkles size={Math.round(size * 0.56)} />
    </span>
  );
}

/** Mark + "SpookyDecs" wordmark. */
export function Wordmark({ onPanel = false, size = 32 }: { onPanel?: boolean; size?: number }) {
  return (
    <div className={`flex items-center gap-2.5 text-lg font-semibold ${onPanel ? 'text-white' : 'text-foreground'}`}>
      <LogoMark onPanel={onPanel} size={size} />
      SpookyDecs
    </div>
  );
}
