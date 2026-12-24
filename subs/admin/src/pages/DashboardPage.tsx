/**
 * Dashboard — the admin landing page (#730 refreshed layout): Iris command bar
 * full-width on top, the three-column Action Center, then Tools and the grouped
 * System Map. Components own their own data loading.
 */
import { PageHeader } from '@spookydecs/ui';
import { ActionCenter } from '../components/ActionCenter';
import { IrisPanel } from '../components/IrisPanel';
import { SystemMap } from '../components/SystemMap';

export default function DashboardPage() {
  return (
    <div>
      <PageHeader
        title="SpookyDecs Admin"
        subtitle="Operational overview across every subdomain."
      />
      <div className="mb-4">
        <IrisPanel />
      </div>
      <ActionCenter />
      <SystemMap />
    </div>
  );
}
