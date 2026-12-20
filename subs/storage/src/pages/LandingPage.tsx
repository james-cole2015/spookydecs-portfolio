// Storage splash (#745): shared HeroBanner with a stat row and attention pill, then
// ActionRows grouped Manage / Pack / Print. Counts use the same pack-state predicates as
// the Statistics page so the numbers match.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chip } from '@heroui/react';
import { Package, Plus, Box, Search, Ruler, Printer, AlertTriangle, ArrowRight } from 'lucide-react';
import { HeroBanner, ActionRow, ErrorState, Typography, type StatItem } from '@spookydecs/ui';
import { storageAPI, itemsAPI } from '../api/storageApi';
import { isUnpacked } from '../lib/packState';

interface Counts {
  units: number;
  stored: number;
  packedNotStored: number;
  unpackedItems: number;
}

function GroupLabel({ children }: { children: string }) {
  return (
    <Typography type="body-xs" as="h3" className="mb-2 mt-2 font-semibold uppercase tracking-wider text-default-500">
      {children}
    </Typography>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    Promise.all([storageAPI.getAll({}), itemsAPI.getAll({})])
      .then(([units, items]) => {
        setCounts({
          units: units.length,
          stored: units.filter((u) => u.status === 'Stored').length,
          packedNotStored: units.filter((u) => u.status === 'Packed').length,
          unpackedItems: items.filter(isUnpacked).length,
        });
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load storage data.'));
  };

  useEffect(load, []);

  if (error) return <ErrorState message={error} onRetry={load} />;

  const v = (n?: number) => (counts ? n ?? 0 : '—');
  const stats: StatItem[] = [
    { label: 'Storage units', value: v(counts?.units) },
    { label: 'Stored', value: v(counts?.stored) },
    { label: 'Packed, not stored', value: v(counts?.packedNotStored) },
    {
      label: 'Unpacked items',
      value: v(counts?.unpackedItems),
      tone: counts ? (counts.unpackedItems > 0 ? 'warning' : 'success') : undefined,
    },
  ];
  const unpacked = counts?.unpackedItems ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <HeroBanner
        title="Storage"
        description="Manage storage units, pack items and track inventory across all seasons."
        stats={stats}
        centered
        footer={
          <button
            type="button"
            onClick={() => navigate('/statistics')}
            className="inline-flex items-center gap-1 text-small font-medium text-white hover:underline"
          >
            View statistics <ArrowRight size={14} aria-hidden="true" />
          </button>
        }
      >
        {unpacked > 0 && (
          <button
            type="button"
            onClick={() => navigate('/storage/unpacked')}
            className="inline-flex items-center gap-1.5 rounded-medium bg-warning/20 px-3 py-1 text-small font-medium text-warning-200 hover:bg-warning/30"
          >
            <AlertTriangle size={14} aria-hidden="true" />
            {unpacked} item{unpacked !== 1 ? 's' : ''} still unpacked
          </button>
        )}
      </HeroBanner>

      <div>
        <GroupLabel>Manage</GroupLabel>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ActionRow Icon={Package} title="Totes" description="Browse and manage all storage units by season, location and status." onPress={() => navigate('/storage')} />
          <ActionRow Icon={Plus} title="Create Storage" description="Add a storage unit with photos and location details." onPress={() => navigate('/new')} />
        </div>
      </div>

      <div>
        <GroupLabel>Pack</GroupLabel>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ActionRow Icon={Box} title="Packing Wizard" description="Assign items to totes, single boxes or oversized locations." onPress={() => navigate('/storage/pack')} />
          <ActionRow
            Icon={Search}
            title="Unpacked Items"
            description="Check what is not in storage yet, by season."
            onPress={() => navigate('/storage/unpacked')}
            trailing={unpacked > 0 ? <Chip size="sm" variant="flat" color="warning">{unpacked}</Chip> : undefined}
          />
          <ActionRow Icon={Ruler} title="Large & Oversized" description="Items stored directly by location, not in totes." onPress={() => navigate('/storage/non-packable')} />
        </div>
      </div>

      <div>
        <GroupLabel>Print</GroupLabel>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ActionRow Icon={Printer} title="Print Labels" description="Build and print tote and lid labels on Avery sheets." onPress={() => navigate('/storage/labels')} />
        </div>
      </div>
    </div>
  );
}
