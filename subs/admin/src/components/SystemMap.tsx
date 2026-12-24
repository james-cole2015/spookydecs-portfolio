/**
 * System Map — the grid of sub tiles below the dashboard. Ported from the vanilla
 * components/SystemMap.js. External tiles link to each sub's URL (resolved from
 * config); the Iris-admin tile navigates internally; items carries live stats.
 * Placeholder/Coming-Soon tiles (audit, or any sub with no URL) are dimmed.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chip } from '@heroui/react';
import { isDemoEnv } from '@spookydecs/ui';
import {
  ArrowUpRight,
  Boxes,
  Camera,
  ClipboardCheck,
  Coins,
  Container,
  Hammer,
  Image as ImageIcon,
  Images,
  Lightbulb,
  ListChecks,
  PlugZap,
  ScrollText,
  Search,
  ShieldCheck,
  Truck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { ToolRow } from './ToolRow';
import { fetchSubStats, getSubdomainUrls } from '../api/adminApi';
import {
  SUBDOMAINS,
  SUBDOMAIN_GROUPS,
  SYSTEM_MAP_ORDER,
  type SubStats,
  type Subdomain,
  type SubdomainUrls,
} from '../config/adminConfig';
import { liveMeta, type LiveMeta } from '../lib/liveMeta';
import type { DashboardStats } from '../hooks/useDashboardStats';
import { overallStatus } from '../config/validationRegistry';

export function SystemMap({ dash }: { dash: DashboardStats }) {
  const navigate = useNavigate();
  const [urls, setUrls] = useState<SubdomainUrls | null>(null);
  const [stats, setStats] = useState<Record<string, SubStats>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const urlData = await getSubdomainUrls();
        if (cancelled) return;
        setUrls(urlData);

        // Items is the only tile fed by /stats/{key}; the other live statuses come
        // from the shared useDashboardStats hook so nothing double-fires (#731).
        const items = await fetchSubStats('items');
        if (cancelled) return;
        setStats(items ? { items } : {});
      } catch (err) {
        console.error('Failed to load system data:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const tools = SUBDOMAINS.filter((s) => s.kind === 'tool' && !(s.id === 'validation' && isDemoEnv()));
  const subs = SUBDOMAINS.filter((s) => s.kind === 'sub');
  const rank = (id: string) => SYSTEM_MAP_ORDER.indexOf(id);

  return (
    <>
      <section>
        <SectionLabel title="Tools" aside="Run inside this app" />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {tools.map((tool) => (
            <ToolRow
              key={tool.id}
              Icon={TOOL_ICONS[tool.id] ?? PlugZap}
              title={tool.title}
              description={tool.description}
              onPress={() => navigate(tool.internalRoute as string)}
              status={tool.id === 'validation' ? <ValidationStatus /> : undefined}
            />
          ))}
        </div>
      </section>
      <section>
        <SectionLabel title="System map" aside="Opens each subdomain" />
        <div className="flex flex-col gap-3.5">
          {SUBDOMAIN_GROUPS.map((group) => {
            const members = subs.filter((s) => s.group === group.id).sort((x, y) => rank(x.id) - rank(y.id));
            if (members.length === 0) return null;
            return (
              <div key={group.id} className="grid grid-cols-1 items-start gap-1.5 sm:grid-cols-[110px_minmax(0,1fr)] sm:gap-3">
                <h3 className="text-tiny font-medium text-default-500 sm:pt-3">{group.label}</h3>
                <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-2.5">
                  {members.map((sub) => {
                    const url = sub.urlKey ? urls?.[sub.urlKey] || '' : '';
                    const meta = liveMeta(sub.statsKey, {
                      items: stats.items,
                      inspector: dash.inspector.state === 'ok' ? dash.inspector.data : null,
                      workbench: dash.workbench.state === 'ok' ? dash.workbench.data : null,
                      maintenance: dash.maintenance.state === 'ok' ? dash.maintenance.data : null,
                    });
                    return (
                      <SubCard
                        key={sub.id}
                        Icon={SUB_ICONS[sub.id] ?? Boxes}
                        title={sub.title}
                        description={sub.shortDescription ?? sub.description}
                        href={url || undefined}
                        disabled={sub.placeholder || !url}
                        status={meta ?? undefined}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

/** Small uppercase section label with a right-aligned aside (mockup `.r-h`). */
function SectionLabel({ title, aside }: { title: string; aside: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between">
      <h2 className="text-small font-semibold uppercase tracking-wider text-default-500">{title}</h2>
      <span className="text-tiny text-default-500">{aside}</span>
    </div>
  );
}

/**
 * Compact System Map card: icon tile + title + optional status slot + arrow, short
 * description beneath. Links out to the sub (hostname as the native tooltip); an
 * inactive card (no URL / placeholder) is dimmed and not a link. Status slot is
 * left empty unless data exists (live status, #731).
 */
function SubCard({
  Icon,
  title,
  description,
  href,
  disabled,
  status,
}: {
  Icon: LucideIcon;
  title: string;
  description: string;
  href?: string;
  disabled?: boolean;
  status?: LiveMeta;
}) {
  const inactive = disabled || !href;
  const host = (() => {
    try {
      return href ? new URL(href).hostname : undefined;
    } catch {
      return undefined;
    }
  })();
  const cls =
    'group flex min-w-0 flex-col gap-1 rounded-large border border-divider bg-content1 px-3.5 py-3 ' +
    (inactive ? 'opacity-60' : 'transition-colors hover:border-default-300');
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span
          className={`grid h-[26px] w-[26px] flex-none place-items-center rounded-[7px] border border-divider text-default-600 ${
            inactive ? '' : 'group-hover:border-primary group-hover:text-primary'
          }`}
        >
          <Icon size={16} aria-hidden="true" />
        </span>
        <h4 className="whitespace-nowrap text-small font-semibold text-foreground">{title}</h4>
        <span className="flex-1" />
        {status && (
          <span className="inline-flex items-center gap-[5px] whitespace-nowrap text-[11px] tabular-nums text-default-600">
            {status.tone && (
              <span
                aria-hidden="true"
                className={`h-2 w-2 flex-none rounded-full ${status.tone === 'danger' ? 'bg-danger' : 'bg-warning'}`}
              />
            )}
            {status.label}
          </span>
        )}
        {!inactive && <ArrowUpRight size={14} className="flex-none text-default-300" aria-hidden="true" />}
      </div>
      <p className="line-clamp-2 pl-[34px] text-tiny text-default-500">{description}</p>
    </>
  );
  return inactive ? (
    <div className={cls}>{body}</div>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" title={host} className={cls}>
      {body}
    </a>
  );
}

const TOOL_ICONS: Record<string, LucideIcon> = {
  validation: ClipboardCheck,
  'place-photo': Camera,
  'iris-admin': Search,
  'add-outlet': PlugZap,
};

const SUB_ICONS: Record<string, LucideIcon> = {
  ideas: Lightbulb,
  workbench: Hammer,
  maintenance: Wrench,
  items: Boxes,
  storage: Container,
  images: ImageIcon,
  deployments: Truck,
  gallery: Images,
  finance: Coins,
  audit: ScrollText,
  inspector: ShieldCheck,
  tracker: ListChecks,
};

/** Pass/fail roll-up for the Run Validation tool. Status chip color follows §5 (success/warning). */
function ValidationStatus() {
  const { passing, total, latest } = overallStatus();
  return (
    <Chip
      size="sm"
      variant="flat"
      color={passing === total ? 'success' : 'warning'}
      className="shrink-0"
      title={`Last run ${latest}`}
    >
      {passing}/{total} passing
    </Chip>
  );
}
