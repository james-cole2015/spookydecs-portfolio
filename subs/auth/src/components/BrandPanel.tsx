import { Box, Wrench, Zap } from 'lucide-react';
import { Wordmark } from './Logo';

const FEATURES = [
  { Icon: Box, text: 'Items and storage, always located' },
  { Icon: Zap, text: 'Deployments mapped, connection by connection' },
  { Icon: Wrench, text: 'Maintenance and costs tracked over time' },
];

/** Left brand panel — hidden below lg; LoginForm shows a compact wordmark instead. */
export function BrandPanel() {
  return (
    <aside
      aria-label="About SpookyDecs"
      className="relative hidden flex-col justify-between gap-8 overflow-hidden bg-gradient-to-br from-primary-800 to-primary-900 p-10 text-white lg:flex"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-10 [background-image:linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] [background-size:36px_36px] [mask-image:radial-gradient(120%_90%_at_100%_100%,#000_0%,transparent_70%)]"
      />
      <div className="relative">
        <Wordmark onPanel />
      </div>
      <div className="relative">
        <h2 className="mb-3 max-w-[15ch] text-balance text-3xl font-bold leading-tight tracking-tight">
          Run your holiday displays with confidence.
        </h2>
        <p className="mb-7 max-w-[38ch] text-primary-200">
          Inventory, storage, deployments and maintenance for every season, in one place.
        </p>
        <ul className="flex flex-col gap-3.5">
          {FEATURES.map(({ Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm">
              <span className="grid h-[30px] w-[30px] flex-none place-items-center rounded-lg border border-white/10 bg-white/10">
                <Icon size={16} aria-hidden="true" />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-xs text-primary-200">Private workspace. Authorized users only.</p>
    </aside>
  );
}
