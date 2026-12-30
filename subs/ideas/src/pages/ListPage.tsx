// Ideas list (#767): stage tabs + FilterBar; desktop table / phone cards; state lives in the URL (UC3).
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Switch, Tab, Tabs } from '@heroui/react';
import { Plus } from 'lucide-react';
import { Breadcrumbs, EmptyState, ErrorState, FilterBar, LoadingState, PageHeader } from '@spookydecs/ui';
import { listIdeas } from '../api/ideasApi';
import type { Idea } from '../config/lifecycle';
import { IdeaTable } from '../components/IdeaTable';
import { IdeaMobileCard } from '../components/IdeaMobileCard';
import {
  SEASON_FILTER_OPTIONS,
  SORT_FILTER_OPTIONS,
  STAGE_TABS,
  applyListFilters,
  isDefaultParam,
  parseListParams,
  type StageTab,
} from '../lib/listFilters';

const FILTER_SHOW = ['season', 'sort'];
const FILTER_OPTIONS = { season: SEASON_FILTER_OPTIONS, sort: SORT_FILTER_OPTIONS };
const FILTER_LABELS = { season: 'Season', sort: 'Sort' };

export default function ListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [error, setError] = useState('');

  const p = useMemo(() => parseListParams(params), [params]);

  useEffect(() => {
    setIdeas(null);
    setError('');
    listIdeas()
      .then((list) => setIdeas(list as unknown as Idea[]))
      .catch((err) => setError((err as Error).message));
  }, []);

  function patch(next: Record<string, string>) {
    const merged = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (isDefaultParam(k, v)) merged.delete(k);
      else merged.set(k, v);
    }
    setParams(merged, { replace: true });
  }

  const { rows, staleHidden, staleTotal } = useMemo(
    () => (ideas ? applyListFilters(ideas, p) : { rows: [], staleHidden: 0, staleTotal: 0 }),
    [ideas, p],
  );
  const open = (id: string) => navigate(`/${id}`);
  const subtitle = ideas ? `${rows.length} of ${ideas.length} ideas` : undefined;

  return (
    <div>
      <Breadcrumbs crumbs={[{ label: 'Ideas', to: '/' }, { label: 'Browse' }]} />
      <PageHeader
        title="Ideas"
        subtitle={subtitle}
        actions={
          <Button color="primary" startContent={<Plus size={18} />} onPress={() => navigate('/create')}>
            Add idea
          </Button>
        }
      />

      <Tabs
        aria-label="Stage"
        selectedKey={p.stage}
        onSelectionChange={(key) => patch({ status: String(key as StageTab) })}
        variant="underlined"
        classNames={{ base: 'w-full', tabList: 'max-w-full overflow-x-auto' }}
      >
        {STAGE_TABS.map((t) => (
          <Tab key={t.key} title={t.label} data-testid={`stage-tab-${t.key}`} />
        ))}
      </Tabs>

      <div className="mt-4">
        <FilterBar
          filters={{ season: p.season, sort: p.sort, search: p.search }}
          show={FILTER_SHOW}
          options={FILTER_OPTIONS}
          labels={FILTER_LABELS}
          onChange={patch}
          searchPlaceholder="Search title, tags…"
          searchDebounceMs={300}
          resultCount={rows.length}
          resultNoun="idea"
          actions={
            staleTotal > 0 || p.showStale ? (
              <Switch
                size="sm"
                isSelected={p.showStale}
                onValueChange={(on) => patch({ stale: on ? 'show' : '' })}
                data-testid="stale-toggle"
              >
                {p.showStale ? 'Showing stale' : `Show stale (${staleHidden})`}
              </Switch>
            ) : undefined
          }
        />
      </div>

      <div className="mt-6">
        {error ? (
          <ErrorState message={error} onRetry={() => window.location.reload()} />
        ) : ideas === null ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState title="No ideas found" message="Try adjusting your filters or add a new idea." />
        ) : (
          <>
            <div className="hidden md:block">
              <IdeaTable ideas={rows} onOpen={open} />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:hidden">
              {rows.map((idea) => (
                <IdeaMobileCard key={idea.id} idea={idea} onOpen={open} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
