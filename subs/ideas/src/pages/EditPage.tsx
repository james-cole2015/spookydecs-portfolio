// Edit page (#926, UC5): basics, description, steps, materials, Ready-to-build, ProposalsSlot.
// Save is the explicit allow-list PUT through putIdea (draft.buildPatch); server-managed and derived
// fields are never sent. Building ideas re-fetch/merge workbench-owned step fields at save and send
// expected_updated_at; a 409 STALE_WRITE is handled per UC5.3.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '@heroui/react';
import { Breadcrumbs, EmptyState, ErrorState, LoadingState, useConfirm, useToast } from '@spookydecs/ui';
import { ApiError, getIdea, putIdea } from '../api/ideasApi';
import { readUpdatedAt, reasonText, type Idea } from '../config/lifecycle';
import BasicsCard from '../components/edit/BasicsCard';
import DescriptionCard from '../components/edit/DescriptionCard';
import StepsEditor from '../components/edit/StepsEditor';
import MaterialsEditor from '../components/edit/MaterialsEditor';
import ReadyToBuildCard from '../components/edit/ReadyToBuildCard';
import ProposalsSlot from '../components/edit/ProposalsSlot';
import {
  buildPatch,
  canAutoReapply,
  dropStepRefs,
  isDirty,
  mergeBuildingSteps,
  overlayMine,
  seedDraft,
  type EditDraft,
} from '../components/edit/draft';

type CardKey = 'basics' | 'description' | 'steps' | 'materials';

/** Best-effort routing of a handler validation message to the card it is about (inline, per field area). */
function cardFor(message: string): CardKey | undefined {
  const m = message.toLowerCase();
  if (/description/.test(m)) return 'description';
  if (/step|build_instructions|depends_on/.test(m)) return 'steps';
  if (/material|needed_for/.test(m)) return 'materials';
  if (/title|season|target|link|tag|cost|units|notes/.test(m)) return 'basics';
  return undefined;
}

export default function EditPage() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const wantsPlan = params.get('plan') === '1';
  const navigate = useNavigate();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();

  const [idea, setIdea] = useState<Idea | null>(null);
  const [base, setBase] = useState<EditDraft | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [token, setToken] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<Partial<Record<CardKey, string>>>({});
  const [reasons, setReasons] = useState<string[]>([]);
  const [refusedUnmet, setRefusedUnmet] = useState<string[] | undefined>();
  const [todos, setTodos] = useState<string[]>([]);
  const [conflict, setConflict] = useState<Idea | null>(null);
  const savingRef = useRef(false);

  const dirty = !!(base && draft && isDirty(base, draft));

  /** Adopt a server record as the new baseline (and version token). */
  const adopt = useCallback((next: Idea) => {
    const d = seedDraft(next);
    setIdea(next);
    setBase(d);
    setDraft(d);
    setToken(readUpdatedAt(next as { updatedAt?: string; updated_at?: string }));
    setConflict(null);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!id) return;
      try {
        setLoading(true);
        const found = await getIdea(id);
        if (!alive) return;
        if (!found) setLoadError('Idea not found');
        else adopt(found as unknown as Idea);
      } catch (e) {
        if (alive) setLoadError((e as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, adopt]);

  // Dirty guard for tab close / reload (in-app navigation is guarded on Cancel and the breadcrumb).
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const clearErrors = () => {
    setBanner(null);
    setCardErrors({});
    setReasons([]);
    setRefusedUnmet(undefined);
    setTodos([]);
  };

  const handleApiError = (err: unknown) => {
    if (!(err instanceof ApiError)) {
      setBanner((err as Error).message || 'Save failed');
      return;
    }
    if (err.code === 'SCRATCHPAD_TOO_LONG') {
      setBanner(reasonText({ code: 'SCRATCHPAD_TOO_LONG' }));
      return;
    }
    if (err.reasons.length > 0 && (err.code === 'GATE_FAILED' || err.code === 'DESCRIPTION_NOT_ROBUST' || err.reasons.some((r) => r.code !== err.code))) {
      setReasons(err.reasons.map(reasonText));
      const unmet = err.reasons.flatMap((r) => r.unmet ?? []).concat(err.details?.unmet ?? []);
      if (unmet.length) setRefusedUnmet([...new Set(unmet)]);
      return;
    }
    const card = cardFor(err.message);
    if (err.status === 400 && card) setCardErrors({ [card]: err.message });
    else setBanner(err.message);
  };

  /** One save attempt. `retried` guards the single automatic retry after a clean 409 merge. */
  const doSave = async (cur: Idea, curDraft: EditDraft, curBase: EditDraft, curToken: string | undefined, retried: boolean): Promise<boolean> => {
    let steps = curDraft.steps;
    if (cur.status === 'Building') {
      const fresh = await getIdea(cur.id);
      steps = mergeBuildingSteps(steps, (fresh as unknown as Idea | null)?.build_instructions);
    }
    const d: EditDraft = { ...curDraft, steps };
    try {
      const { data, warnings } = await putIdea({ id: cur.id, title: d.title, season: d.season }, buildPatch(d, cur), {
        expectedUpdatedAt: curToken,
      });
      let saved: Idea = data;
      if (saved.plan_ready === undefined && saved.plan_gaps === undefined) {
        const again = (await getIdea(cur.id)) as unknown as Idea | null;
        if (again) saved = again;
      }
      adopt(saved);
      for (const w of warnings) {
        toast.showWarning(w.code === 'TARGET_YEAR_MISMATCH' ? 'The target year does not match the season window.' : String(w.code));
      }
      toast.showSuccess('Saved');

      if (wantsPlan && saved.status === 'Idea') {
        try {
          const res = await putIdea({ id: saved.id, title: saved.title, season: saved.season }, { status: 'Planning' }, {
            expectedUpdatedAt: readUpdatedAt(saved as { updatedAt?: string; updated_at?: string }),
          });
          adopt(res.data);
          toast.showSuccess('Moved to Planning');
        } catch (e) {
          if (e instanceof ApiError) {
            setTodos(e.reasons.map(reasonText));
            const unmet = e.reasons.flatMap((r) => r.unmet ?? []).concat(e.details?.unmet ?? []);
            if (unmet.length) setRefusedUnmet([...new Set(unmet)]);
            if (e.reasons.length === 0) setBanner(e.message);
          } else setBanner((e as Error).message);
        }
      }
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === 'STALE_WRITE') {
        toast.showWarning('This idea changed elsewhere');
        const fresh = (await getIdea(cur.id)) as unknown as Idea | null;
        if (!fresh) {
          setBanner('This idea changed elsewhere and could not be reloaded.');
          return false;
        }
        const freshDraft = seedDraft(fresh);
        const freshToken = readUpdatedAt(fresh as { updatedAt?: string; updated_at?: string });
        if (!retried && canAutoReapply(curBase, curDraft, freshDraft)) {
          const merged = overlayMine(curBase, curDraft, freshDraft);
          setIdea(fresh);
          setBase(freshDraft);
          setDraft(merged);
          setToken(freshToken);
          return doSave(fresh, merged, freshDraft, freshToken, true);
        }
        setConflict(fresh);
        return false;
      }
      handleApiError(err);
      return false;
    }
  };

  const save = async (): Promise<boolean> => {
    if (!idea || !draft || !base || savingRef.current) return false;
    if (draft.title.trim() === '') {
      setCardErrors({ basics: 'A title is required' });
      return false;
    }
    clearErrors();
    savingRef.current = true;
    setSaving(true);
    try {
      return await doSave(idea, draft, base, token, false);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const onSaveFirst = async () => (dirty ? save() : true);

  const leave = async () => {
    if (dirty) {
      const ok = await confirm({ title: 'Discard changes?', body: 'You have unsaved changes on this idea.', confirmLabel: 'Discard' });
      if (!ok) return;
    }
    navigate(`/${id}`);
  };

  const patchDraft = (p: Partial<EditDraft>) => setDraft((d) => (d ? { ...d, ...p } : d));

  if (loading) return <LoadingState />;
  if (loadError || !idea || !draft || !base) return <ErrorState message={loadError || 'Idea not found'} />;
  if (idea.status === 'Passed') {
    return (
      <EmptyState
        icon="🪦"
        title="This idea was passed"
        message="Restore it from the detail page before editing."
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl pb-24">
      <Breadcrumbs crumbs={[{ label: 'Ideas', to: '/list' }, { label: idea.title, to: `/${idea.id}` }, { label: 'Edit' }]} />
      <h1 className="mb-4 text-2xl font-semibold">Edit idea</h1>

      {banner && (
        <div role="alert" className="mb-4 rounded-medium border border-danger-200 bg-danger-50 p-3 text-small text-danger" data-testid="edit-error">
          {banner}
        </div>
      )}
      {reasons.length > 0 && (
        <div role="alert" className="mb-4 rounded-medium border border-warning-200 p-3 text-small" data-testid="edit-reasons">
          <p className="font-semibold">That could not be saved</p>
          <ul className="mt-1 list-disc pl-5">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {conflict && (
        <div role="alert" className="mb-4 rounded-medium border border-warning-200 p-3 text-small" data-testid="edit-conflict">
          <p className="font-semibold">This idea changed elsewhere</p>
          <p className="mt-1">Your edits are kept. Reload their version, or keep yours and save over it.</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" className="h-11 sm:h-8" onPress={() => adopt(conflict)}>
              Reload their version
            </Button>
            <Button
              size="sm"
              color="primary"
              className="h-11 sm:h-8"
              onPress={() => {
                setIdea(conflict);
                setBase(seedDraft(conflict));
                setToken(readUpdatedAt(conflict as { updatedAt?: string; updated_at?: string }));
                setConflict(null);
              }}
            >
              Keep mine
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <BasicsCard draft={draft} onChange={patchDraft} recordTargetYear={idea.target_year} error={cardErrors.basics} />
        <DescriptionCard draft={draft} onChange={patchDraft} idea={idea} refusedUnmet={refusedUnmet} error={cardErrors.description} />
        <StepsEditor
          steps={draft.steps}
          error={cardErrors.steps}
          onChange={(steps) => patchDraft({ steps })}
          onRemove={(stepId) => patchDraft(dropStepRefs(draft, stepId))}
        />
        <MaterialsEditor
          materials={draft.materials}
          materialsNone={draft.materials_none}
          steps={draft.steps}
          error={cardErrors.materials}
          onChange={(p) => patchDraft(p)}
        />
        <ReadyToBuildCard idea={idea} dirty={dirty} todos={todos} />
        <ProposalsSlot idea={idea} dirty={dirty} onSaveFirst={onSaveFirst} onChanged={adopt} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-divider bg-background/95 px-4 py-2 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
          <span className="text-small text-default-500" data-testid="dirty-state">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </span>
          <div className="flex gap-2">
            <Button variant="flat" className="h-11" onPress={leave} data-testid="edit-cancel">
              Cancel
            </Button>
            <Button color="primary" className="h-11" isLoading={saving} isDisabled={!dirty || saving} onPress={() => void save()} data-testid="edit-save">
              Save
            </Button>
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}
