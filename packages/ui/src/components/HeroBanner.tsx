import type { ReactNode } from 'react';
import { StatRow, type StatItem } from './StatRow';

export interface HeroBannerProps {
  /** Small element top-left, usually `<Wordmark onPanel />`. */
  brand?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Free content under the description (feature list, actions). */
  children?: ReactNode;
  stats?: StatItem[];
  footer?: ReactNode;
  /** Layout: `panel` = tall side panel (login, hidden below lg); `banner` = compact full-width strip. */
  variant?: 'panel' | 'banner';
  /** Center title, description and stats. */
  centered?: boolean;
  className?: string;
}

/**
 * Deep-blue hero surface with a masked grid texture. Extracted from the login
 * BrandPanel (#738) so login and Items share one implementation (#729).
 */
export function HeroBanner({
  brand,
  title,
  description,
  children,
  stats,
  footer,
  variant = 'banner',
  centered = false,
  className = '',
}: HeroBannerProps) {
  const panel = variant === 'panel';
  return (
    <section
      className={`relative overflow-hidden bg-gradient-to-br from-primary-800 to-primary-900 text-white ${
        panel ? 'flex flex-col justify-between gap-8 p-10' : 'rounded-large p-6 sm:p-8'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-10 [background-image:linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] [background-size:36px_36px] [mask-image:radial-gradient(120%_90%_at_100%_100%,#000_0%,transparent_70%)]"
      />
      {brand && <div className="relative">{brand}</div>}
      <div className={`relative ${centered ? 'text-center' : ''}`}>
        <h2
          className={`text-balance font-bold leading-tight tracking-tight ${
            panel ? 'mb-3 max-w-[15ch] text-3xl' : 'mb-2 text-2xl'
          }`}
        >
          {title}
        </h2>
        {description && (
          <p className={`max-w-[48ch] text-primary-200 ${centered ? 'mx-auto ' : ''}${panel || children || stats ? 'mb-6' : ''}`}>{description}</p>
        )}
        {children}
        {stats && stats.length > 0 && <StatRow
            stats={stats}
            onPanel
            className={`${children ? 'mt-6' : ''} ${centered ? 'justify-center text-center' : ''}`}
          />}
      </div>
      {footer && <div className={`relative text-xs text-primary-200 ${centered ? 'text-center' : ''}`}>{footer}</div>}
    </section>
  );
}
