// 4-step item creation wizard (#332)
// Step 1: Class → Step 2: Class Type → Step 3: Details → Step 4: Review + Save
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Button, Card, CardBody, Divider } from '@heroui/react';
import {
  Breadcrumbs, PageHeader, Typography, useToast, useAuth, useConfig,
  DeploymentIntakePrompt, type DeploymentIntakeItem,
  useActiveDeployments, decidePackModeForCreate, lookupActiveDeployments, NO_DEPLOYMENT_SELF_PACK_LOCATION,
  NO_DEPLOYMENT_SELF_PACK_NOTE,
} from '@spookydecs/ui';
import { CLASS_HIERARCHY, TYPE_ICONS, getClassIcon, PACK_MODES } from '../config/itemsConfig';
import { BasicFields, ClassSpecificFields, VendorFields, StorageFields } from '../components/ItemFormFields';
import { type ItemFormValues, DEFAULT_VALUES } from '../components/ItemFormSchema';
import { buildCreatePayload, createItem } from '../api/itemsApi';

type Step = 1 | 2 | 3 | 4;

const STEP_LABELS = ['Class', 'Type', 'Details', 'Review'] as const;

export default function CreatePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { hasMinRole, buildHeaders } = useAuth();
  const config = useConfig();
  const [step, setStep] = useState<Step>(1);
  const [saving, setSaving] = useState(false);
  // #694: items just created, offered to a live deployment before leaving the page.
  const [intakeItems, setIntakeItems] = useState<DeploymentIntakeItem[] | null>(null);
  const stepRefs = useRef<Partial<Record<Step, HTMLDivElement | null>>>({});

  const { register, watch, setValue, handleSubmit, getValues, formState: { errors } } = useForm<ItemFormValues>({
    defaultValues: DEFAULT_VALUES,
  });

  // The wizard is cumulative — every completed step stays on the page, so advancing
  // just appends a card below the fold and leaves the user mid-page (#450). Bring the
  // newly-opened step into view. Step 1 is the landing state, so it never scrolls.
  useEffect(() => {
    if (step > 1) {
      stepRefs.current[step]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [step]);

  const selectedClass     = watch('class');
  const selectedClassType = watch('class_type');
  // #694 amendment: review-step note when no deployment is active (same decision as onSave).
  const reviewSeason = watch('season');
  const reviewLookup = useActiveDeployments(reviewSeason, step === 4);
  const reviewDecision = decidePackModeForCreate({
    packMode: watch('pack_mode'),
    lookup: step === 4 && !reviewLookup.loading ? reviewLookup : null,
    hasExplicitPlacement: !!(watch('storage_tote_id') || watch('storage_location')),
  });

  if (!hasMinRole('builder')) {
    return (
      <div>
        <p className="text-danger">Insufficient permissions to create items.</p>
        <Button className="mt-4" onPress={() => navigate('/')}>Go Back</Button>
      </div>
    );
  }

  function selectClass(cls: string) {
    setValue('class', cls);
    // Reset downstream if class changed
    if (cls !== selectedClass) {
      setValue('class_type', '');
      setStep(2);
    } else {
      setStep(2);
    }
  }

  function selectClassType(type: string) {
    setValue('class_type', type);
    setStep(3);
  }

  async function onSave(data: ItemFormValues) {
    setSaving(true);
    try {
      // #694 amendment: resolve active deployments BEFORE POST /items. None active + the
      // unit-less tote mode => create as a self-packed unit in 'Other' (single-packed path,
      // #637). Lookup errors fail open (unchanged Ready flow).
      const lookup = await lookupActiveDeployments(config.API_ENDPOINT, buildHeaders(), data.season);
      const decision = decidePackModeForCreate({
        packMode: data.pack_mode,
        lookup,
        hasExplicitPlacement: !!(data.storage_tote_id || data.storage_location),
      });
      const payload = buildCreatePayload(
        decision.selfPacked
          ? { ...data, pack_mode: decision.packMode, storage_location: decision.toteLocation ?? NO_DEPLOYMENT_SELF_PACK_LOCATION }
          : data,
      );
      // createItem resolves the { preview, confirmation } wrapper — there is no top-level
      // `id` on it, so navigating to `/${item.id}` landed on `/undefined` → "item not found"
      // (#446). Route back to the items list on success instead; the new record shows there.
      const created: any = await createItem(payload);
      toast.showSuccess('Item created!');
      // #694: offer a live deployment. The prompt only stages unit-less (Large & Oversized)
      // items; tote/single-packed items get a link-out. It renders nothing (and calls onDone)
      // when no deployment is active, so the no-deployment path is unchanged.
      const id: string | undefined = created?.confirmation?.id ?? created?.preview?.id ?? created?.id;
      if (id) {
        setIntakeItems([{
          id,
          name: data.short_name,
          season: data.season,
          packed: data.pack_mode !== 'oversized' || !!data.storage_tote_id,
        }]);
      } else {
        navigate('/items');
      }
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to create item.');
    } finally {
      setSaving(false);
    }
  }

  const classTypes = selectedClass ? CLASS_HIERARCHY[selectedClass]?.types ?? [] : [];

  return (
    <div>
      <Breadcrumbs crumbs={[{ label: 'Items', to: '/' }, { label: 'Create Item' }]} />
      <PageHeader title="Create Item" />

      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-6">
        {STEP_LABELS.map((label, i) => {
          const n = (i + 1) as Step;
          const isActive    = step === n;
          const isCompleted = step > n;
          return (
            <div key={label} className="flex items-center gap-2">
              <div className={`flex items-center gap-1.5 ${isActive ? 'text-primary font-semibold' : isCompleted ? 'text-success' : 'text-foreground-400'}`}>
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border-2 ${isActive ? 'border-primary bg-primary text-white' : isCompleted ? 'border-success bg-success text-white' : 'border-default-300'}`}>
                  {isCompleted ? '✓' : n}
                </span>
                <span className="text-sm">{label}</span>
              </div>
              {i < STEP_LABELS.length - 1 && <div className="h-px w-6 bg-default-200" />}
            </div>
          );
        })}
      </div>

      <form onSubmit={handleSubmit(onSave)}>
        {/* Step 1 — Select Class */}
        {step >= 1 && (
          <Card className="mb-4">
            <CardBody>
              <Typography type="h6" className="mb-3">1. Select Item Class</Typography>
              <div className="grid grid-cols-3 gap-3">
                {Object.keys(CLASS_HIERARCHY).map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => selectClass(cls)}
                    className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-colors ${selectedClass === cls ? 'border-primary bg-primary/10' : 'border-default-200 hover:border-primary/50'}`}
                  >
                    <span className="text-3xl">{CLASS_HIERARCHY[cls].icon}</span>
                    <span className="text-sm font-medium">{cls}</span>
                  </button>
                ))}
              </div>
            </CardBody>
          </Card>
        )}

        {/* Step 2 — Select Class Type */}
        {step >= 2 && selectedClass && (
          <Card ref={(el: HTMLDivElement | null) => { stepRefs.current[2] = el; }} className="mb-4 scroll-mt-4">
            <CardBody>
              <Typography type="h6" className="mb-3">2. Select {selectedClass} Type</Typography>
              <div className="grid grid-cols-3 gap-3">
                {classTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => selectClassType(type)}
                    className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-colors ${selectedClassType === type ? 'border-primary bg-primary/10' : 'border-default-200 hover:border-primary/50'}`}
                  >
                    <span className="text-3xl">{TYPE_ICONS[type] ?? '📦'}</span>
                    <span className="text-sm font-medium text-center">{type}</span>
                  </button>
                ))}
              </div>
            </CardBody>
          </Card>
        )}

        {/* Step 3 — Details */}
        {step >= 3 && selectedClassType && (
          <Card ref={(el: HTMLDivElement | null) => { stepRefs.current[3] = el; }} className="mb-4 scroll-mt-4">
            <CardBody className="flex flex-col gap-6">
              <div>
                <Typography type="h6" className="mb-3">3. Basic Information</Typography>
                <BasicFields register={register} setValue={setValue} watch={watch} errors={errors} showStatus={false} />
              </div>
              <Divider />
              <div>
                <Typography type="h6" className="mb-3">{selectedClass} Details</Typography>
                <ClassSpecificFields
                  classType={selectedClassType}
                  register={register}
                  errors={errors}
                  setValue={setValue}
                  watch={watch}
                />
              </div>
              <Divider />
              <div>
                <Typography type="h6" className="mb-3">Vendor Information</Typography>
                <VendorFields register={register} />
              </div>
              <Divider />
              <div>
                <Typography type="h6" className="mb-3">Storage Information</Typography>
                <StorageFields register={register} setValue={setValue} watch={watch} errors={errors} />
              </div>
              <div className="flex justify-end">
                <Button color="primary" type="button" onPress={() => setStep(4)}>
                  Review →
                </Button>
              </div>
            </CardBody>
          </Card>
        )}

        {/* Step 4 — Review + Save */}
        {step >= 4 && (
          <Card ref={(el: HTMLDivElement | null) => { stepRefs.current[4] = el; }} className="mb-4 scroll-mt-4">
            <CardBody>
              <Typography type="h6" className="mb-3">4. Review & Confirm</Typography>
              <ReviewSummary values={getValues()} />
              {reviewDecision.selfPacked && (
                <p className="mt-3 text-sm text-foreground-500">{NO_DEPLOYMENT_SELF_PACK_NOTE}</p>
              )}
              <div className="flex gap-3 justify-end mt-4">
                <Button variant="flat" type="button" onPress={() => setStep(3)}>← Back</Button>
                <Button color="primary" type="submit" isLoading={saving}>
                  💾 Save Item
                </Button>
              </div>
            </CardBody>
          </Card>
        )}
      </form>

      {intakeItems && (
        <DeploymentIntakePrompt items={intakeItems} onDone={() => navigate('/items')} />
      )}
    </div>
  );
}

function ReviewSummary({ values }: { values: ItemFormValues }) {
  const rows: [string, string][] = [
    ['Class',     values.class],
    ['Type',      values.class_type],
    ['Name',      values.short_name],
    ['Season',    values.season],
    ['Status',    values.status],
  ];
  if (values.date_acquired)      rows.push(['Date Acquired',  values.date_acquired]);
  if (values.general_notes)      rows.push(['Notes',          values.general_notes]);
  if (values.height_length)      rows.push(['Height/Length',  `${values.height_length} ft`]);
  if (values.stakes)             rows.push(['Stakes',         values.stakes]);
  if (values.tethers)            rows.push(['Tethers',        values.tethers]);
  if (values.color)              rows.push(['Color',          values.color]);
  if (values.bulb_type)          rows.push(['Bulb Type',      values.bulb_type]);
  if (values.length)             rows.push(['Length',         `${values.length} ft`]);
  if (values.male_ends)          rows.push(['Male Ends',      values.male_ends]);
  if (values.female_ends)        rows.push(['Female Ends',    values.female_ends]);
  if (values.watts)              rows.push(['Watts',          values.watts]);
  if (values.amps)               rows.push(['Amps',           values.amps]);
  if (values.vendor_cost)        rows.push(['Cost',           `$${values.vendor_cost}`]);
  if (values.vendor_value)       rows.push(['Value',          `$${values.vendor_value}`]);
  if (values.vendor_manufacturer)rows.push(['Manufacturer',   values.vendor_manufacturer]);
  if (values.vendor_store)       rows.push(['Store',          values.vendor_store]);
  rows.push(['Pack Mode',        PACK_MODES.find((m) => m.value === values.pack_mode)?.label ?? 'Tote-packed']);
  if (values.storage_tote_id)    rows.push(['Tote ID',        values.storage_tote_id]);
  if (values.storage_location)   rows.push(['Location',       values.storage_location]);

  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-1">
      {rows.map(([label, val]) => (
        <div key={label} className="flex gap-2 text-sm py-1 border-b border-default-100 col-span-2 sm:col-span-1">
          <span className="text-foreground-500 min-w-[120px]">{label}:</span>
          <span className="font-medium">{val}</span>
        </div>
      ))}
    </div>
  );
}
