/**
 * Dashboard — the admin landing page (#730, "Neutral + refined" mockup): title row with
 * the validation health indicator, Iris command bar + suggestion pills, the Inspector /
 * Workbench stat panels, Tools, then the grouped System Map. Stat fetches run once in useDashboardStats and are shared by the panels and the System Map.
 */
import { ActionCenter } from '../components/ActionCenter';
import { IrisPanel } from '../components/IrisPanel';
import { SystemMap } from '../components/SystemMap';
import { useDashboardStats } from '../hooks/useDashboardStats';
import { overallStatus } from '../config/validationRegistry';

/** Health line from the Run Validation roll-up; hidden when there is no last-run data. */
function ValidationHealth() {
  const { passing, total, latest } = overallStatus();
  if (!total || !latest) return null;
  const ok = passing === total;
  const when = (() => {
    const d = new Date(`${latest}T00:00:00`);
    if (Number.isNaN(d.getTime())) return latest;
    const days = Math.round((Date.now() - d.getTime()) / 86_400_000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  })();
  return (
    <span className="inline-flex items-center gap-2 text-small text-default-600">
      <span aria-hidden="true" className={`h-2 w-2 flex-none rounded-full ${ok ? 'bg-success' : 'bg-warning'}`} />
      {ok ? 'All checks passing' : `${passing}/${total} passing`} · last run {when}
    </span>
  );
}

export default function DashboardPage() {
  const dash = useDashboardStats();
  return (
    <div className="mx-auto flex min-w-0 max-w-[1140px] flex-col gap-5 pt-1 sm:gap-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground sm:text-2xl">Admin</h1>
          <p className="mt-0.5 text-small text-default-500">Operational overview across every subdomain.</p>
        </div>
        <ValidationHealth />
      </div>
      <IrisPanel />
      <ActionCenter dash={dash} />
      <SystemMap dash={dash} />
    </div>
  );
}
