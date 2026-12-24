/**
 * System Map — the grid of sub tiles below the dashboard. Ported from the vanilla
 * components/SystemMap.js. External tiles link to each sub's URL (resolved from
 * config); the Iris-admin tile navigates internally; items carries live stats.
 * Placeholder/Coming-Soon tiles (audit, or any sub with no URL) are dimmed.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chip } from '@heroui/react';
import { SubTile, ToolTile, Typography, isDemoEnv } from '@spookydecs/ui';
import {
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
import { calculateSystemHealth, fetchSubStats, getSubdomainUrls } from '../api/adminApi';
import {
  SUBDOMAINS,
  SUBDOMAIN_GROUPS,
  type SubStats,
  type Subdomain,
  type SubdomainUrls,
  type SystemHealth,
} from '../config/adminConfig';
import { overallStatus } from '../config/validationRegistry';

export function SystemMap() {
  const navigate = useNavigate();
  const [urls, setUrls] = useState<SubdomainUrls | null>(null);
  const [, setHealth] = useState<SystemHealth>({});
  const [stats, setStats] = useState<Record<string, SubStats>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [healthData, urlData] = await Promise.all([calculateSystemHealth(), getSubdomainUrls()]);
        if (cancelled) return;
        setHealth(healthData);
        setUrls(urlData);

        // Fan out to /stats/{key} for every tile that declares a statsKey.
        const withStats = SUBDOMAINS.filter((s) => s.statsKey);
        const results = await Promise.all(
          withStats.map(async (s) => [s.statsKey as string, await fetchSubStats(s.statsKey as string)] as const),
        );
        if (cancelled) return;
        const next: Record<string, SubStats> = {};
        for (const [key, data] of results) {
          if (data) next[key] = data;
        }
        setStats(next);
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

  return (
    <>
      <section className="mt-6">
        <Typography type="h4" className="mb-4">
          Run inside this app
        </Typography>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tools.map((tool) => (
            <ToolTile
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
      <section className="mt-8">
        <Typography type="h4" className="mb-4">
          System Map
        </Typography>
        <div className="flex flex-col gap-6">
          {SUBDOMAIN_GROUPS.map((group) => {
            const members = subs.filter((s) => s.group === group.id);
            if (members.length === 0) return null;
            return (
              <div key={group.id}>
                <Typography type="h4" className="mb-3 text-default-500">
                  {group.label}
                </Typography>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {members.map((sub) => {
                    const url = sub.urlKey ? urls?.[sub.urlKey] || '' : '';
                    const st = sub.statsKey ? stats[sub.statsKey] : undefined;
                    return (
                      <SubTile
                        key={sub.id}
                        Icon={SUB_ICONS[sub.id] ?? Boxes}
                        title={sub.title}
                        description={sub.description}
                        href={url || undefined}
                        disabled={sub.placeholder || !url}
                        status={
                          st && st.total_items !== undefined ? (
                            <p className="text-small text-default-600">{st.total_items} total items</p>
                          ) : undefined
                        }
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
