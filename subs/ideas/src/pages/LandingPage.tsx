// Landing hub (#764, UC8): HeroBanner stats from one listIdeasV2() fetch, a season strip, and
// nine ActionRows that deep-link into the list / review per the UC3 URL params.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chip } from '@heroui/react';
import {
  Lightbulb,
  Plus,
  Hammer,
  ClipboardList,
  CheckCircle2,
  Sparkles,
  Archive,
  ShoppingCart,
  Image as ImageIcon,
  Route as RouteIcon,
} from 'lucide-react';
import { HeroBanner, ActionRow, ErrorState, LoadingState, type StatItem } from '@spookydecs/ui';
import { listIdeasV2 } from '../api/ideasApi';
import { pendingCount, readyToBuild, seasonState, type Idea } from '../config/lifecycle';

/** One constant to flip when the acquisitions sub lands (#773, UI-6). */
export const ACQUISITIONS_HREF = '/acquisitions';

export interface LandingCounts {
  ideas: number;
  planning: number;
  building: number;
  planReady: number;
  needsPlan: number;
  readyToComplete: number;
  igorWaiting: number;
  review: number;
}

/** Derive landing counts from the list (UC8). Derived flags are read, never recomputed. "Plan-ready" / "Needs a plan" use `readyToBuild` (plan_ready and the server's steps gate). */
export function deriveCounts(ideas: Idea[]): LandingCounts {
  const planning = ideas.filter((i) => i.status === 'Planning');
  const building = ideas.filter((i) => i.status === 'Building');
  return {
    ideas: ideas.filter((i) => i.status === 'Idea').length,
    planning: planning.length,
    building: building.length,
    planReady: planning.filter((i) => readyToBuild(i)).length,
    needsPlan: planning.filter((i) => !readyToBuild(i)).length,
    readyToComplete: building.filter((i) => i.ready_to_complete).length,
    igorWaiting: ideas.filter((i) => pendingCount(i) > 0).length,
    review: ideas.filter((i) => i.review_reason != null).length,
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export default function LandingPage() {
  const navigate = useNavigate();
  const [counts, setCounts] = useState<LandingCounts | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    listIdeasV2()
      .then((ideas) => setCounts(deriveCounts(ideas)))
      // Surface a real backend failure instead of an empty landing (#513).
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load ideas.'));
  };

  useEffect(load, []);

  const season = useMemo(() => seasonState(), []);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!counts) return <LoadingState />;

  const planningTotal = counts.planning;
  const stats: StatItem[] = [
    { label: 'Ideas', value: counts.ideas },
    { label: 'Planning', value: counts.planning },
    { label: 'Building', value: counts.building },
    { label: 'Plan-ready', value: `${counts.planReady} of ${planningTotal}` },
    { label: 'Igor waiting', value: counts.igorWaiting, tone: counts.igorWaiting > 0 ? 'warning' : undefined },
  ];

  const countChip = (n: number, color: 'default' | 'warning' = 'default') =>
    n > 0 ? (
      <Chip size="sm" variant="flat" color={color}>
        {n}
      </Chip>
    ) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <HeroBanner
        title="Ideas"
        description="Capture, plan and build decoration ideas."
        stats={stats}
        centered
      />

      <p className="text-center text-small text-default-500" role="status">
        {season.open
          ? 'Off-season is open. Builds close September 30.'
          : `Off-season is closed. Builds resume ${longDate(season.opensOn)}.`}
      </p>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <ActionRow
          Icon={Lightbulb}
          title="Browse Ideas"
          description="Search and filter every idea."
          onPress={() => navigate('/list')}
        />
        <ActionRow
          Icon={Plus}
          title="Add Idea"
          description="Capture a new decoration idea."
          onPress={() => navigate('/create')}
        />
        <ActionRow
          Icon={Hammer}
          title="Active Builds"
          description="Ideas being built right now."
          onPress={() => navigate('/list?status=Building')}
          trailing={
            !season.open ? (
              <Chip size="sm" variant="flat" color="default">
                Opens Mar 1
              </Chip>
            ) : (
              countChip(counts.building)
            )
          }
        />
        <ActionRow
          Icon={ClipboardList}
          title="Needs a plan"
          description="Planning ideas that are not plan-ready yet."
          onPress={() => navigate('/list?status=Planning&plan=needs')}
          trailing={countChip(counts.needsPlan)}
        />
        <ActionRow
          Icon={CheckCircle2}
          title="Ready to complete"
          description="Builds with every step done."
          onPress={() => navigate('/list?status=Building&ready=1')}
          trailing={countChip(counts.readyToComplete, 'warning')}
        />
        <ActionRow
          Icon={Sparkles}
          title="Igor drafts waiting"
          description="Proposals waiting for your review."
          onPress={() => navigate('/list?drafts=1')}
          trailing={countChip(counts.igorWaiting, 'warning')}
        />
        <ActionRow
          Icon={Archive}
          title="Review stale ideas"
          description="Stale ideas, carry-overs and passed target years."
          onPress={() => navigate('/review')}
          trailing={countChip(counts.review, 'warning')}
        />
        <ActionRow
          Icon={RouteIcon}
          title="How stages work"
          description="What each stage needs before the next one opens."
          onPress={() => navigate('/workflow')}
        />
        <ActionRow
          Icon={ShoppingCart}
          title="Acquisitions"
          description="Track prospective purchases from consideration through buy."
          onPress={() => navigate(ACQUISITIONS_HREF)}
        />
        <ActionRow
          Icon={ImageIcon}
          title="Inspirations"
          description="Coming soon."
          isDisabled
          trailing={
            <Chip size="sm" variant="flat" color="default">
              Coming soon
            </Chip>
          }
        />
      </div>
    </div>
  );
}
