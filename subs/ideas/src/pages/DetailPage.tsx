// Idea detail page (#768): read and work. Loader + layout only; every child is presentational
// and receives `idea`, mutations call back `onChanged(next)`. Nothing here is inline-editable
// (authoring is /:id/edit, D19/D24) and there is no work logging (D25). The server owns every
// gate and derived flag: the page only displays them.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Tab, Tabs } from '@heroui/react';
import { Breadcrumbs, EmptyState, ErrorState, LoadingState, useToast } from '@spookydecs/ui';
import { getIdeaV2, listIdeasV2 } from '../api/ideasApi';
import { pendingCount, type Idea } from '../config/lifecycle';
import type { Idea as LegacyIdea } from '../config/ideasConfig';
import { BuildCompleteWizard } from '../components/BuildCompleteWizard';
import { Banners } from '../components/detail/Banners';
import { DescriptionBlock } from '../components/detail/DescriptionBlock';
import { DetailsTab } from '../components/detail/DetailsTab';
import { IgorTab } from '../components/detail/IgorTab';
import { PlanTab } from '../components/detail/PlanTab';
import { ReadyChecklist } from '../components/detail/ReadyChecklist';
import { StepsCheckPanel } from '../components/gates/StepsCheckPanel';
import { StageStepper } from '../components/detail/StageStepper';
import { BENCH_MAX, SummaryHeader } from '../components/detail/SummaryHeader';
import { WorkLogTab } from '../components/detail/WorkLogTab';

export default function DetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [idea, setIdea] = useState<Idea | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [benchCount, setBenchCount] = useState<number | undefined>(undefined);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [tab, setTab] = useState('plan');
  const handledComplete = useRef<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError('');
    setNotFound(false);
    setBenchCount(undefined);
    getIdeaV2(id!)
      .then((fetched) => {
        if (!fetched) {
          setNotFound(true);
          return;
        }
        setIdea(fetched);
        if (fetched.status === 'Building' || fetched.status === 'Planning') {
          // UI-7: one listIdeas() call; replaced when Griswold #787 exposes the shared count. Planning ideas use it
          // for the checklist's bench-slot row (#943); a failure just leaves that row at "checked when you start".
          listIdeasV2()
            .then((all) => setBenchCount(all.filter((i) => i.status === 'Building').length))
            .catch(() => {
              /* caption is optional */
            });
        }
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [id]);

  function stripCompleteParam() {
    const next = new URLSearchParams(searchParams);
    next.delete('complete');
    setSearchParams(next, { replace: true });
  }

  // UC7: /:id?complete=1 opens the wizard for any Building idea; other stages get a toast.
  useEffect(() => {
    if (!idea || searchParams.get('complete') !== '1') return;
    if (handledComplete.current === idea.id) return;
    handledComplete.current = idea.id;
    if (idea.status === 'Building') {
      setWizardOpen(true);
    } else {
      toast.showInfo('Only a build in progress can be completed');
      stripCompleteParam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea, searchParams]);

  if (loading) return <LoadingState />;
  if (error)
    return (
      <div className="mx-auto max-w-5xl px-4 py-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      </div>
    );
  if (notFound || !idea)
    return (
      <div className="mx-auto max-w-5xl px-4 py-6">
        <EmptyState icon="💡" title="Idea Not Found" message={`No idea with ID ${id} could be found.`} />
        <div className="mt-4 flex justify-center">
          <Button color="primary" onPress={() => navigate('/list')}>
            Back to Ideas
          </Button>
        </div>
      </div>
    );

  const pending = pendingCount(idea);
  const openWizard = () => setWizardOpen(true);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6">
      <Breadcrumbs crumbs={[{ label: 'Ideas', to: '/list' }, { label: idea.title }]} />

      <SummaryHeader idea={idea} benchCount={benchCount} onChanged={setIdea} onCompleteBuild={openWizard} />
      <StageStepper idea={idea} />
      <Banners idea={idea} onCompleteBuild={openWizard} />
      <DescriptionBlock idea={idea} onChanged={setIdea} />
      <ReadyChecklist idea={idea} ctx={{ buildingCount: benchCount, maxSlots: BENCH_MAX }} onChanged={setIdea} />
      <StepsCheckPanel idea={idea} onChanged={setIdea} />

      <Tabs
        aria-label="Idea sections"
        selectedKey={tab}
        onSelectionChange={(k) => setTab(String(k))}
        variant="underlined"
        classNames={{ tabList: 'overflow-x-auto' }}
      >
        <Tab key="plan" title="Plan" />
        <Tab key="worklog" title="Work log" />
        <Tab key="igor" title={pending > 0 ? `Igor (${pending})` : 'Igor'} />
        <Tab key="details" title="Details" />
      </Tabs>
      <div data-testid={`tab-panel-${tab}`}>
        {tab === 'plan' && <PlanTab idea={idea} />}
        {tab === 'worklog' && <WorkLogTab idea={idea} />}
        {tab === 'igor' && <IgorTab idea={idea} />}
        {tab === 'details' && <DetailsTab idea={idea} />}
      </div>

      <BuildCompleteWizard
        idea={idea as unknown as LegacyIdea}
        isOpen={wizardOpen}
        onClose={() => {
          setWizardOpen(false);
          if (searchParams.get('complete')) stripCompleteParam();
          // A completed build changes status; refetch so the page does not stay on Building.
          getIdeaV2(idea.id)
            .then((fresh) => {
              if (fresh) setIdea(fresh);
            })
            .catch(() => {
              /* keep the current copy; a reload will catch up */
            });
        }}
      />
    </div>
  );
}
