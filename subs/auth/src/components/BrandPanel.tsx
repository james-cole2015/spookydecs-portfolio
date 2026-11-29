import { Box, Wrench, Zap } from 'lucide-react';
import { HeroBanner, Wordmark } from '@spookydecs/ui';

const FEATURES = [
  { Icon: Box, text: 'Items and storage, always located' },
  { Icon: Zap, text: 'Deployments mapped, connection by connection' },
  { Icon: Wrench, text: 'Maintenance and costs tracked over time' },
];

/** Left brand panel — hidden below lg; LoginForm shows a compact wordmark instead. */
export function BrandPanel() {
  return (
    <HeroBanner
      variant="panel"
      className="hidden lg:flex"
      brand={<Wordmark onPanel />}
      title="Run your holiday displays with confidence."
      description="Inventory, storage, deployments and maintenance for every season, in one place."
      footer="Private workspace. Authorized users only."
    >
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
    </HeroBanner>
  );
}
