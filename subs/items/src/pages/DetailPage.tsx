// Item detail page — 1:1 port of item-detail.js (#332)
// Redesign (#743): summary card + status-aware WhereLine, sticky SectionNav,
// shared SectionCards. Sections: Overview → (Retirement) → Storage → Deployment →
//           Finance → Maintenance → Photos → Related Links
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button, Card, CardBody, Chip,
  Modal, ModalContent, ModalHeader, ModalBody, ModalFooter,
  Dropdown, DropdownTrigger, DropdownMenu, DropdownItem,
} from '@heroui/react';
import {
  Breadcrumbs, PhotoGallery, useToast, useAuth, Typography,
  SpookyImage, photoUrls, SectionCard, SectionNav, WhereLine, StatusChip, SeasonChip,
  type SectionRow, type SectionNavItem,
} from '@spookydecs/ui';
import { fetchItemById, cascadePreview, cascadeDelete } from '../api/itemsApi';
import { getMaintenanceRecords, getMaintenancePageUrl, fetchOverdueSummary } from '../api/maintenanceApi';
import {
  type Item, type MaintenanceRecord, type CascadePreview,
  type GenerationHistoryEntry, type OverdueSummaryResponse,
} from '../api/types';
import {
  CLASS_ICONS, STATUS_CHIP_COLORS, itemPath, labelFor, RETIRE_REASONS, DISPOSAL_METHODS,
  getOverdueSummary,
} from '../config/itemsConfig';
import RetireItemModal from '../components/RetireItemModal';
import { MoreVertical, Pencil, Trash2, ExternalLink, Archive, Package, AlertTriangle, Clock } from 'lucide-react';
import { usePhotoUpload } from '@spookydecs/ui';

interface RelatedUrls {
  storage: string;
  finance: string;
  maintenance: string;
  images: string;
  ideas: string;
}

function formatRecordDate(record: MaintenanceRecord): string {
  const raw = record.date_performed || record.date_scheduled || record.created_at;
  if (!raw) return 'No date';
  return formatScheduledBucket(raw);
}

function formatScheduledBucket(value: string): string {
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export default function DetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const { hasMinRole } = useAuth();
  const photoUpload = usePhotoUpload();

  const [item, setItem]               = useState<Item | null>(null);
  const [maintenance, setMaint]       = useState<MaintenanceRecord[]>([]);
  const [maintUrl, setMaintUrl]       = useState<string | null>(null);
  const [overdueSummary, setOverdueSummary] = useState<OverdueSummaryResponse | null>(null);
  const [relatedUrls, setRelatedUrls] = useState<RelatedUrls>({ storage: '', finance: '', maintenance: '', images: '', ideas: '' });
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState<string | null>(null);
  const [cascade, setCascade]         = useState<CascadePreview | null>(null);
  const [showCascade, setShowCascade] = useState(false);
  const [deleting, setDeleting]       = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [showRetire, setShowRetire]   = useState(false);

  const canWrite = hasMinRole('builder');
  const canAdmin = hasMinRole('admin');

  async function loadItem() {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [fetched, maintRecords, mUrl, summary] = await Promise.all([
        fetchItemById(id, true),
        getMaintenanceRecords(id, 100).catch(() => []),
        getMaintenancePageUrl(id).catch(() => null),
        fetchOverdueSummary(),
      ]);
      setOverdueSummary(summary);
      setItem(fetched);
      setMaint(maintRecords);
      setMaintUrl(mUrl);

      // Load cross-sub URLs from config
      try {
        const config = await (window as any).SpookyConfig.get() as any;
        setRelatedUrls({
          storage:     config.STR_ADM_URL      || '',
          finance:     config.FINANCE_URL       || '',
          maintenance: config.MAINT_URL         || '',
          images:      config.IMAGES_URL        || '',
          ideas:       config.IDEAS_URL         || '',
        });
      } catch { /* config not critical */ }
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load item.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadItem(); }, [id]);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 300);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (loading) return <div className="p-8 text-center text-foreground-500">Loading…</div>;
  if (error || !item) return (
    <div className="p-8 text-center">
      <p className="text-danger mb-4">{error ?? 'Item not found.'}</p>
      <Button onPress={() => navigate('/items')}>Back to Items</Button>
    </div>
  );

  // ── Derived maintenance state ──────────────────────────────────────────────
  const completedRecords = maintenance
    .filter(r => r.status === 'completed')
    .sort((a, b) => {
      const da = new Date(a.date_performed || a.created_at || '').getTime();
      const db = new Date(b.date_performed || b.created_at || '').getTime();
      return db - da;
    })
    .slice(0, 5);

  const activeRepairs = maintenance.filter(
    r => r.record_type === 'repair' && r.status !== 'completed' && r.status !== 'cancelled'
  );
  const repairData   = item.maintenance?.repair_data ?? {};
  const overdue      = getOverdueSummary(item, overdueSummary);
  const overdueRows  = overdue?.entries.slice(0, 3) ?? [];
  const overdueMore  = overdue ? overdue.count - overdueRows.length : 0;
  const blockerRecord = repairData.operational_blocker_record_id
    ? maintenance.find(r => r.id === repairData.operational_blocker_record_id) ?? null
    : null;
  const featuredRepair   = blockerRecord ?? activeRepairs[0] ?? null;
  const remainingRepairs = activeRepairs.length - (featuredRepair ? 1 : 0);

  const activeInspections = maintenance.filter(
    r => r.record_type === 'inspection' && r.status !== 'completed' && r.status !== 'cancelled'
  );
  const featuredInspection   = activeInspections[0] ?? null;
  // next_inspection_date on the item is never written; derive from open scheduled records.
  const nextInspectionBucket = activeInspections.find(r => r.date_scheduled)?.date_scheduled;
  const remainingInspections = activeInspections.length - (featuredInspection ? 1 : 0);

  const activeRecurring = maintenance.filter(
    r => r.record_type === 'maintenance' && r.status !== 'completed' && r.status !== 'cancelled'
  );
  const featuredRecurring   = activeRecurring[0] ?? null;
  const remainingRecurring  = activeRecurring.length - (featuredRecurring ? 1 : 0);

  const now = Date.now();
  const upcomingMaintenance: GenerationHistoryEntry[] = (item.maintenance?.generation_history ?? [])
    .filter(e => new Date(e.due_date).getTime() > now)
    .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
    .slice(0, 2);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const storage  = item.storage_data   ?? {};
  const vendor   = item.vendor_metadata ?? {};
  const deploy   = item.deployment_data ?? {};
  const inspData = item.maintenance?.inspection_data ?? {};
  const maintData = item.maintenance?.maintenance_data ?? {};
  const toteId   = storage.tote_id;

  async function handleUploadPhoto() {
    const uploaded = await photoUpload.openWithEditor({
      context: 'item',
      entityId: item!.id,
      season: item!.season?.toLowerCase() ?? 'shared',
    });
    if (uploaded.length > 0) {
      toast.showSuccess(`${uploaded.length} photo(s) uploaded.`);
      loadItem();
    }
  }

  async function openCascade() {
    try {
      const preview = await cascadePreview(item!.id);
      setCascade(preview);
      setShowCascade(true);
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to load cascade preview.');
    }
  }

  async function executeCascade() {
    setDeleting(true);
    try {
      await cascadeDelete(item!.id);
      toast.showSuccess('Item deleted.');
      navigate('/items');
    } catch (e: any) {
      toast.showError(e?.message ?? 'Delete failed.');
    } finally {
      setDeleting(false);
      setShowCascade(false);
    }
  }

  const hasCost  = vendor.cost  && String(vendor.cost)  !== '0';
  const hasValue = vendor.value && String(vendor.value) !== '0';

  const relatedLinks = [
    {
      key: 'storage',
      label: 'Storage',
      descriptor: 'Totes, locations & packing status',
      href: toteId && relatedUrls.storage ? `${relatedUrls.storage}/storage/${toteId}` : null,
      disabled: !toteId,
      tooltip: !toteId ? 'No Tote Assigned' : null,
    },
    {
      key: 'finance',
      label: 'Finance',
      descriptor: 'Cost, value & vendor records',
      href: relatedUrls.finance ? `${relatedUrls.finance}/${item.id}` : null,
      disabled: !relatedUrls.finance,
      tooltip: null,
    },
    {
      key: 'maintenance',
      label: 'Maintenance',
      descriptor: 'Service history & schedules',
      href: maintUrl ?? null,
      disabled: !maintUrl,
      tooltip: null,
    },
    {
      key: 'photos',
      label: 'Photos',
      descriptor: 'Primary & secondary images',
      href: relatedUrls.images ? `${relatedUrls.images}/images/entities/${item.id}` : null,
      disabled: !relatedUrls.images,
      tooltip: null,
    },
    {
      key: 'idea',
      label: 'Origin Idea',
      descriptor: 'The idea this item was built from',
      href: item.source_idea_id && relatedUrls.ideas ? `${relatedUrls.ideas}/workbench/${item.source_idea_id}` : null,
      disabled: !item.source_idea_id,
      tooltip: !item.source_idea_id ? 'Not built from an idea' : null,
    },
  ];

  const navItems: SectionNavItem[] = [
    { id: 'overview',      label: 'Overview' },
    ...(item.status === 'Retired' ? [{ id: 'retirement', label: 'Retirement' }] : []),
    { id: 'storage',       label: 'Storage' },
    { id: 'deployment',    label: 'Deployment' },
    { id: 'finance',       label: 'Finance' },
    { id: 'maintenance',   label: 'Maintenance' },
    { id: 'photos',        label: 'Photos' },
    { id: 'related-links', label: 'Related Links' },
  ];

  // Status-aware "where is it now" line. Renders nothing without deployment/storage data.
  const ClassIcon = CLASS_ICONS[item.class] ?? Package;
  let where: { text: string; tone: 'primary' | 'default' } | null = null;
  if (item.status === 'Deployed' && deploy.last_deployment_id) {
    const since = deploy.last_deployed_at ? ` since ${new Date(String(deploy.last_deployed_at)).toLocaleDateString()}` : '';
    where = { text: `Deployed in ${deploy.last_deployment_id}${since}`, tone: 'primary' };
  } else if (item.status === 'Packed' && toteId) {
    where = { text: `Packed in ${toteId}${storage.location ? ` · ${storage.location}` : ''}`, tone: 'default' };
  }

  const overviewRows: SectionRow[] = ([
    item.height_length ? { label: 'Dimensions', value: `${item.height_length} ft` } : null,
    item.stakes        ? { label: 'Stakes', value: String(item.stakes) } : null,
    item.tethers       ? { label: 'Tethers', value: String(item.tethers) } : null,
    item.color         ? { label: 'Color', value: item.color } : null,
    item.bulb_type     ? { label: 'Bulb Type', value: item.bulb_type } : null,
    item.length        ? { label: 'Length', value: `${item.length} ft` } : null,
    item.male_ends     ? { label: 'Male Ends', value: String(item.male_ends) } : null,
    item.female_ends   ? { label: 'Female Ends', value: String(item.female_ends) } : null,
    item.watts         ? { label: 'Watts', value: item.watts } : null,
    item.amps          ? { label: 'Amps', value: item.amps } : null,
    { label: 'Power Required', value: item.power_inlet ? 'Yes' : 'No' },
  ] as (SectionRow | null)[]).filter((r): r is SectionRow => r !== null);

  const retirementRows: SectionRow[] = [
    { label: 'Reason', value: labelFor(RETIRE_REASONS, item.retirement_reason) },
    { label: 'Disposal', value: labelFor(DISPOSAL_METHODS, item.retirement_disposal_method) },
    { label: 'Retired', value: item.retired_at ? new Date(item.retired_at).toLocaleString() : '—' },
    { label: 'Retired by', value: item.retired_by || '—' },
    ...(item.retirement_notes ? [{ label: 'Notes', value: item.retirement_notes }] : []),
  ];

  const storageRows: SectionRow[] = [
    // Packing display driven off canonical status (#280) — Packed = in a tote
    { label: 'Status', value: item.status === 'Packed' ? 'Packed' : 'Not Packed' },
    ...(toteId ? [{ label: 'Tote', value: toteId }] : []),
    ...(storage.location ? [{ label: 'Location', value: storage.location }] : []),
  ];

  const previousDeploys = (deploy.previous_deployments as string[] | undefined) ?? [];
  const deploymentRows: SectionRow[] = [
    {
      label: deploy.deployed ? 'Deployment' : 'Last deployment',
      value: deploy.last_deployment_id ? <span className="font-mono text-small">{String(deploy.last_deployment_id)}</span> : '—',
    },
    ...(deploy.deployed && deploy.last_deployed_at
      ? [{ label: 'Deployed', value: new Date(String(deploy.last_deployed_at)).toLocaleDateString() }]
      : []),
    // History row shows unless the item has never been deployed.
    ...(deploy.last_deployment_id || previousDeploys.length
      ? [{ label: 'Deployment history', value: previousDeploys.length ? <span className="font-mono text-small">{previousDeploys.join(', ')}</span> : '—' }]
      : []),
  ];

  const financeRows: SectionRow[] = [
    { label: 'Cost', value: hasCost ? `$${vendor.cost}` : '—' },
    { label: 'Current Value', value: hasValue ? `$${vendor.value}` : '—' },
    { label: 'Manufacturer', value: String(vendor.manufacturer || '—') },
    { label: 'Vendor', value: String(vendor.vendor_store || '—') },
  ];

  return (
    <div className="pb-24">
      <Breadcrumbs crumbs={[{ label: 'Items', to: '/' }, { label: 'All Items', to: '/items' }, { label: item.short_name }]} />

      {/* ── Summary card ───────────────────────────────────────────────────── */}
      <Card shadow="md" className="mb-4 bg-content1">
        <CardBody className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-5 p-5 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
          {item.images?.cloudfront_url ? (
            <SpookyImage
              {...photoUrls(item.images)}
              alt={item.short_name}
              ratio="1/1"
              fit="cover"
              eager
              className="h-28 w-28 flex-shrink-0 rounded-xl"
            />
          ) : (
            <div className="grid h-28 w-28 flex-shrink-0 place-items-center rounded-xl bg-default-100 text-default-500">
              <ClassIcon size={44} aria-hidden="true" />
            </div>
          )}

          <div className="min-w-0">
            <Typography type="h4" className="text-foreground">{item.short_name}</Typography>
            <Typography type="body-xs" as="div" className="mt-0.5 truncate font-mono text-default-500">{item.id}</Typography>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <StatusChip value={item.status} colorMap={STATUS_CHIP_COLORS} />
              <SeasonChip value={item.season} />
              <Chip size="sm" variant="bordered">{item.class}{item.class_type ? ` · ${item.class_type}` : ''}</Chip>
              {item.operational_status === false
                ? <Chip size="sm" variant="flat" color="danger">Non-Operational</Chip>
                : <Chip size="sm" variant="flat" color="success">Operational</Chip>}
              {repairData.needs_repair && <Chip size="sm" variant="flat" color="warning">Needs Repair</Chip>}
              {overdue && <Chip size="sm" variant="flat" color="danger">Overdue</Chip>}
            </div>
            {(where || activeRepairs.length > 0 || overdue) && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {where && <WhereLine tone={where.tone}>{where.text}</WhereLine>}
                {overdue && (
                  <button
                    type="button"
                    onClick={() => scrollTo('maintenance')}
                    className="inline-flex items-center gap-1.5 rounded-medium bg-danger/15 px-2.5 py-1 text-small font-medium text-danger-700 hover:bg-danger/25 dark:text-danger"
                  >
                    <Clock size={14} aria-hidden="true" />
                    {overdue.count === 1
                      ? '1 overdue record'
                      : `${overdue.count} overdue records`}
                    {overdue.oldestBucket ? ` · ${overdue.count === 1 ? '' : 'oldest '}${overdue.oldestBucket}` : ''}
                  </button>
                )}
                {activeRepairs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => scrollTo('maintenance')}
                    className="inline-flex items-center gap-1.5 rounded-medium bg-warning/15 px-2.5 py-1 text-small font-medium text-warning-700 hover:bg-warning/25 dark:text-warning"
                  >
                    <AlertTriangle size={14} aria-hidden="true" />
                    {activeRepairs.length} open repair{activeRepairs.length !== 1 ? 's' : ''}
                  </button>
                )}
              </div>
            )}
            {item.date_acquired && (
              <p className="mt-2 text-xs text-foreground-400">Acquired: {item.date_acquired}</p>
            )}
          </div>

          <div className="col-span-full flex items-center gap-2 sm:col-span-1">
            {canWrite && (
              <Button size="sm" color="primary" startContent={<Pencil size={14} />} onPress={() => navigate(itemPath(item.id, '/edit'))}>
                Edit
              </Button>
            )}
            {(canWrite || canAdmin) && (
              <Dropdown>
                <DropdownTrigger>
                  <Button isIconOnly variant="flat" size="sm" aria-label="Item actions" data-testid="item-actions-menu"><MoreVertical size={16} /></Button>
                </DropdownTrigger>
                <DropdownMenu>
                  {canWrite ? (
                    <DropdownItem key="edit" startContent={<Pencil size={14} />} onPress={() => navigate(itemPath(item.id, '/edit'))}>
                      Edit Item
                    </DropdownItem>
                  ) : null}
                  {canWrite ? (
                    <DropdownItem key="upload" startContent={<ExternalLink size={14} />} onPress={handleUploadPhoto}>
                      Upload Photo
                    </DropdownItem>
                  ) : null}
                  {canAdmin && item.status !== 'Retired' ? (
                    <DropdownItem key="retire" startContent={<Archive size={14} />} color="danger" className="text-danger" onPress={() => setShowRetire(true)}>
                      Retire Item
                    </DropdownItem>
                  ) : null}
                  {canAdmin ? (
                    <DropdownItem key="delete" startContent={<Trash2 size={14} />} color="danger" className="text-danger" onPress={openCascade}>
                      Delete (Cascade)
                    </DropdownItem>
                  ) : null}
                </DropdownMenu>
              </Dropdown>
            )}
          </div>
        </CardBody>
      </Card>

      {/* ── Section nav ────────────────────────────────────────────────────── */}
      <div className="mb-4">
        <SectionNav items={navItems} />
      </div>

      {/* Two-column grid like the approved mockup: Overview wide, then Storage|Deployment, Finance|Maintenance */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <SectionCard id="overview" title="Overview" rows={overviewRows} columns={2}>
            {item.general_notes && (
              <div className="mt-3 pt-3 border-t border-divider">
                <Typography type="body-xs" className="text-foreground-400 mb-1">Notes</Typography>
                <Typography type="body-sm">{item.general_notes}</Typography>
              </div>
            )}
          </SectionCard>
        </div>

        {/* Retirement (#706) */}
        {item.status === 'Retired' && (
          <div className="lg:col-span-2">
            <SectionCard id="retirement" title="Retirement" rows={retirementRows} columns={2} />
          </div>
        )}

        <SectionCard id="storage" title="Storage" rows={storageRows} />

        <SectionCard
          id="deployment"
          title="Deployment"
          actions={deploy.deployed
            ? <Chip size="sm" variant="flat" color="primary">Deployed</Chip>
            : <Chip size="sm" variant="flat">Not deployed</Chip>}
          rows={deploymentRows}
        />

        <SectionCard id="finance" title="Finance" rows={financeRows} />

      {/* ── Maintenance ────────────────────────────────────────────────────── */}
        <SectionCard
          id="maintenance"
          title="Maintenance"
          actions={maintUrl ? (
            <Button size="sm" variant="flat" endContent={<ExternalLink size={12} />}
              onPress={() => window.open(maintUrl, '_blank')}>
              View All
            </Button>
          ) : undefined}
        >
          {/* Overdue Work (#843/#875): rows come from the maintenance summary and link to the record page. */}
          {overdue && (
            <Subsection title="Overdue Work">
              {overdueRows.map(e => (
                <div key={e.record_id} className="rounded-lg border border-default-200 p-3 mb-2 text-sm">
                  <div className="flex items-center justify-between gap-2 text-xs text-foreground-400 mb-1">
                    <span className="capitalize">{e.record_type ?? 'record'}{e.criticality ? ` · ${e.criticality}` : ''}</span>
                    {typeof e.days_overdue === 'number' && <span>{e.days_overdue} days overdue</span>}
                  </div>
                  <p className="font-medium">{e.bucket ?? 'Unknown bucket'}{e.bucket_end ? <span className="text-xs text-foreground-400 font-normal"> ended {e.bucket_end}</span> : null}</p>
                  {maintUrl ? (
                    <a href={`${maintUrl}/${encodeURIComponent(e.record_id)}`} target="_blank" rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline">
                      {e.title || e.record_id}
                    </a>
                  ) : (
                    <p className="text-xs text-foreground-500">{e.title || e.record_id}</p>
                  )}
                </div>
              ))}
              {overdueMore > 0 && maintUrl && (
                <a href={maintUrl} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-primary hover:underline">
                  See {overdueMore} more {overdueMore === 1 ? 'record' : 'records'} →
                </a>
              )}
            </Subsection>
          )}

          {/* Repair Records */}
          <Subsection title="Repair Records">
            <div className="flex gap-2 mb-2">
              {item.operational_status !== false
                ? <Chip size="sm" color="success" variant="flat">Operational</Chip>
                : <Chip size="sm" color="danger"  variant="flat">Non-Operational</Chip>}
              {repairData.needs_repair && <Chip size="sm" color="warning" variant="flat">Needs Repair</Chip>}
              {overdue && <Chip size="sm" color="danger" variant="flat">Overdue</Chip>}
            </div>
            {featuredRepair ? (
              <>
                <MaintenanceItem record={featuredRepair} />
                {remainingRepairs > 0 && maintUrl && (
                  <a href={maintUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-primary hover:underline">
                    See {remainingRepairs} more {remainingRepairs === 1 ? 'record' : 'records'} →
                  </a>
                )}
              </>
            ) : (
              <p className="text-sm text-foreground-400">No active repair records</p>
            )}
          </Subsection>

          {/* Inspection Records */}
          <Subsection title="Inspection Records">
            {nextInspectionBucket && (
              <Field label="Next Inspection" value={formatScheduledBucket(nextInspectionBucket)} />
            )}
            {inspData.last_synced_at && (
              <Field label="Last Synced" value={new Date(inspData.last_synced_at).toLocaleDateString()} />
            )}
            {inspData.applied_templates?.length ? (
              <div className="flex gap-1 flex-wrap mt-1 mb-2">
                {inspData.applied_templates.map(t => (
                  <Chip key={t} size="sm" variant="flat">{t}</Chip>
                ))}
              </div>
            ) : null}
            {featuredInspection ? (
              <>
                <MaintenanceItem record={featuredInspection} />
                {remainingInspections > 0 && maintUrl && (
                  <a href={maintUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-primary hover:underline">
                    See {remainingInspections} more {remainingInspections === 1 ? 'record' : 'records'} →
                  </a>
                )}
              </>
            ) : null}
            {!nextInspectionBucket && !inspData.last_synced_at && !inspData.applied_templates?.length && !featuredInspection && (
              <p className="text-sm text-foreground-400">No inspection data</p>
            )}
          </Subsection>

          {/* Recurring Maintenance */}
          <Subsection title="Recurring Maintenance">
            {maintData.next_maintenance_date && (
              <Field label="Next Due" value={new Date(maintData.next_maintenance_date).toLocaleDateString()} />
            )}
            {maintData.last_synced_at && (
              <Field label="Last Synced" value={new Date(maintData.last_synced_at).toLocaleDateString()} />
            )}
            {maintData.applied_templates?.length ? (
              <div className="flex gap-1 flex-wrap mt-1 mb-2">
                {maintData.applied_templates.map(t => (
                  <Chip key={t} size="sm" variant="flat">{t}</Chip>
                ))}
              </div>
            ) : null}
            {upcomingMaintenance.map(e => (
              <div key={e.record_id} className="rounded-lg border border-default-200 p-3 mb-2 text-sm">
                <p className="font-medium">Due: {new Date(e.due_date).toLocaleDateString()}</p>
                <p className="text-foreground-400 text-xs">Template: {e.template_id}</p>
                <p className="text-foreground-400 text-xs">Record: {e.record_id}</p>
              </div>
            ))}
            {featuredRecurring ? (
              <>
                <MaintenanceItem record={featuredRecurring} />
                {remainingRecurring > 0 && maintUrl && (
                  <a href={maintUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-primary hover:underline">
                    See {remainingRecurring} more {remainingRecurring === 1 ? 'record' : 'records'} →
                  </a>
                )}
              </>
            ) : null}
            {!maintData.next_maintenance_date && !maintData.last_synced_at && !maintData.applied_templates?.length && upcomingMaintenance.length === 0 && !featuredRecurring && (
              <p className="text-sm text-foreground-400">No recurring maintenance scheduled</p>
            )}
          </Subsection>

          {/* Recently Completed */}
          {completedRecords.length > 0 && (
            <Subsection title="Recently Completed">
              {completedRecords.map(r => <MaintenanceItem key={r.id} record={r} />)}
            </Subsection>
          )}
        </SectionCard>

      {/* ── Photos ─────────────────────────────────────────────────────────── */}
        <div className="lg:col-span-2">
        <SectionCard
          id="photos"
          title="Photos"
          actions={canWrite ? (
            <Button size="sm" variant="flat" onPress={handleUploadPhoto}>+ Upload</Button>
          ) : undefined}
        >
          <PhotoGallery
            context="item"
            entityId={item.id}
            season={item.season?.toLowerCase() ?? 'shared'}
            enableUpload={canWrite}
          />
        </SectionCard>
        </div>

      {/* ── Related Links ──────────────────────────────────────────────────── */}
        <div className="lg:col-span-2">
        <SectionCard id="related-links" title="Related Links">
          <div className="flex flex-col divide-y divide-default-100">
            {relatedLinks.map(link => (
              link.disabled ? (
                <div key={link.key} className="flex items-center justify-between py-3 opacity-40">
                  <div>
                    <Typography type="body-sm" className="font-medium">{link.label}</Typography>
                    <Typography type="body-xs" className="text-foreground-400">{link.tooltip ?? link.descriptor}</Typography>
                  </div>
                  <ExternalLink size={14} className="text-foreground-300" />
                </div>
              ) : (
                <a
                  key={link.key}
                  href={link.href!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between py-3 hover:text-primary transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium">{link.label}</p>
                    <p className="text-xs text-foreground-400">{link.descriptor}</p>
                  </div>
                  <ExternalLink size={14} />
                </a>
              )
            ))}
          </div>
        </SectionCard>
        </div>
      </div>

      {/* ── Cascade delete modal ───────────────────────────────────────────── */}
      <Modal isOpen={showCascade} onClose={() => setShowCascade(false)} placement="center">
        <ModalContent>
          <ModalHeader>Delete Item — Cascade Preview</ModalHeader>
          <ModalBody>
            <p className="mb-3">Deleting <strong>{item.short_name}</strong> will also remove:</p>
            {cascade && (
              <ul className="list-disc ml-5 text-sm">
                {cascade.maintenance_count != null && <li>{cascade.maintenance_count} maintenance record(s)</li>}
                {cascade.cost_count        != null && <li>{cascade.cost_count} cost record(s)</li>}
                {cascade.photo_count       != null && <li>{cascade.photo_count} photo(s)</li>}
              </ul>
            )}
            <p className="mt-3 text-danger text-sm font-medium">This cannot be undone.</p>
          </ModalBody>
          <ModalFooter>
            <Button variant="flat" onPress={() => setShowCascade(false)} isDisabled={deleting}>Cancel</Button>
            <Button color="danger" onPress={executeCascade} isLoading={deleting}>Delete Everything</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <RetireItemModal item={item} isOpen={showRetire} onClose={() => setShowRetire(false)} onRetired={loadItem} />

      {/* ── FAB edit ──────────────────────────────────────────────────────── */}
      {canWrite && (
        <div className="fixed bottom-6 right-6">
          <Button color="primary" size="lg" isIconOnly radius="full"
            onPress={() => navigate(itemPath(item.id, '/edit'))} className="shadow-lg">
            <Pencil size={20} />
          </Button>
        </div>
      )}

      {/* Pre-upload photo editor (shared) */}
      {photoUpload.editor}

      {/* ── Back to top ───────────────────────────────────────────────────── */}
      {showBackToTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className={`fixed bottom-6 ${canWrite ? 'right-20' : 'right-6'} w-10 h-10 rounded-full bg-default-200 hover:bg-default-300 flex items-center justify-center shadow-lg transition-colors`}
          aria-label="Back to top"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5M12 5L5 12M12 5L19 12" />
          </svg>
        </button>
      )}
    </div>
  );
}

// ── Shared sub-components ────────────────────────────────────────────────────

function Subsection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <p className="text-xs text-foreground-400 font-medium uppercase tracking-wide mb-2">{title}</p>
      {children}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-sm py-1">
      <span className="text-foreground-500 min-w-[130px]">{label}:</span>
      <span>{value}</span>
    </div>
  );
}

function MaintenanceItem({ record }: { record: MaintenanceRecord }) {
  return (
    <div className="rounded-lg border border-default-200 p-3 mb-2 text-sm">
      <div className="flex justify-between text-xs text-foreground-400 mb-1">
        <span>{formatRecordDate(record)}</span>
        {record.record_type && <span className="capitalize">{record.record_type}</span>}
      </div>
      {record.title       && <p className="font-medium">{record.title}</p>}
      {record.description && <p className="text-foreground-500 text-xs mt-1">{record.description}</p>}
    </div>
  );
}
