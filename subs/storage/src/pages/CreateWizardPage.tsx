import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, Button, Tabs, Tab } from '@heroui/react';
import type { ReactNode } from 'react';
import { Package, FileBox, Boxes, Camera, ArrowLeft, ArrowRight, Save, Check } from 'lucide-react';
import { storageAPI, photosAPI } from '../api/storageApi';
import STORAGE_CONFIG from '../config/storageConfig';
import { Breadcrumbs, PageHeader, Typography, useAuth } from '@spookydecs/ui';
import { StorageForm, validateForm, type FormData } from '../components/StorageForm';
import { Stepper } from '../components/Stepper';
import { useToast, usePhotoUpload } from '@spookydecs/ui';

type ClassType = 'Tote' | 'Self';

export default function CreateWizardPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { hasMinRole } = useAuth();
  const { openWithEditor, editor: photoEditor } = usePhotoUpload();

  const [step, setStep] = useState(1);
  const [type, setType] = useState<ClassType | null>(null);
  const [isSupplyTote, setIsSupplyTote] = useState(false);
  const [data, setData] = useState<FormData>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!hasMinRole('builder')) {
    return (
      <div>
        <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Create' }]} />
        <PageHeader title="Create Storage" />
        <p className="text-danger">You do not have permission to create storage units.</p>
      </div>
    );
  }

  function selectType(t: ClassType) {
    setType(t);
    setIsSupplyTote(false);
    setData({});
    setErrors({});
    setStep(2);
  }

  function goReview() {
    if (!type) return;
    const errs = validateForm(type, data);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.showError('Please fix the errors before continuing');
      return;
    }
    setStep(3);
  }

  function idPreview(): string {
    if (!type || !data.season) return 'STOR-XXXX-XXX-001';
    return `STOR-${STORAGE_CONFIG.CLASS_TYPE_CODES[type]}-${STORAGE_CONFIG.SEASON_CODES[data.season]}-001`;
  }

  async function submit() {
    if (!type) return;
    setSubmitting(true);
    try {
      const payload = {
        season: data.season,
        location: data.location,
        name: data.short_name,
        general_notes: data.general_notes || '',
        ...(type === 'Tote' ? { size: data.size, is_supply_tote: isSupplyTote } : { item_id: data.item_id }),
      };
      const unit = type === 'Tote' ? await storageAPI.createTote(payload) : await storageAPI.createSelf(payload);
      if (!unit) throw new Error('Create returned no unit');

      if (photoIds.length > 0) {
        try {
          const photo = await photosAPI.getById(photoIds[0]);
          if (photo) {
            await storageAPI.update(unit.id, {
              images: {
                photo_id: photoIds[0],
                photo_url: photo.cloudfront_url,
                thumb_cloudfront_url: photo.thumb_cloudfront_url,
              },
            });
          }
        } catch {
          toast.showError('Storage created but photo linking failed. You can add a photo later.');
        }
      }

      toast.showSuccess(`${type} created successfully!`);
      navigate(`/storage/${unit.id}`);
    } catch (e: any) {
      toast.showError(e?.message ?? 'Failed to create storage unit');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpload() {
    // No entityId yet — the unit is created in `submit()`, which then links
    // photoIds[0] as the primary photo. Season stays lowercase: that's the
    // photo-service bucket key, not a display chip.
    try {
      const photos = await openWithEditor({
        context: 'storage',
        photo_type: 'storage',
        season: (data.season ?? '').toLowerCase(),
        maxPhotos: 5,
      });
      if (photos.length === 0) return;
      setPhotoIds(photos.map((p) => p.photo_id));
      toast.showSuccess('Photo uploaded');
    } catch (err: any) {
      // The headless path rejects on failure (the CDN modal used to swallow it).
      console.error('Photo upload failed:', err);
      toast.showError(err?.message ?? 'Photo upload failed');
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Breadcrumbs crumbs={[{ label: 'Storage', to: '/' }, { label: 'Totes', to: '/storage' }, { label: 'Create' }]} />
      <PageHeader
        title="Create Storage"
        subtitle="Add a unit to the inventory."
        actions={<Button variant="light" onPress={() => navigate('/storage')}>Cancel</Button>}
      />

      <Stepper steps={['Type', 'Details', 'Review']} current={step} />

      {step === 1 && (
        <Card shadow="md" className="bg-content1">
          <CardBody className="gap-4 p-5">
            <PanelHead title="What are you storing in?" sub="This sets how items are packed and labeled." />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TypeCard
                testId="create-type-tote"
                icon={<Package size={19} />}
                title="Tote"
                description="A shared container that holds many items."
                selected={type === 'Tote'}
                onPress={() => selectType('Tote')}
              />
              <TypeCard
                testId="create-type-self"
                icon={<FileBox size={19} />}
                title="Self-Contained"
                description="An item stored in its original box."
                selected={type === 'Self'}
                onPress={() => selectType('Self')}
              />
            </div>
          </CardBody>
        </Card>
      )}

      {step === 2 && type && (
        <Card shadow="md" className="bg-content1">
          <CardBody className="gap-4 p-5">
            <PanelHead
              title={`${type === 'Tote' ? 'Tote' : 'Self-Contained Unit'} details`}
              sub="The ID is generated from season and type."
            />
            {type === 'Tote' && (
              <Tabs
                size="sm"
                aria-label="Tote contents"
                selectedKey={isSupplyTote ? 'supplies' : 'items'}
                onSelectionChange={(k) => setIsSupplyTote(k === 'supplies')}
                className="self-start"
              >
                <Tab key="items" title={<span className="flex items-center gap-1.5"><Package size={14} />Items</span>} />
                <Tab key="supplies" title={<span className="flex items-center gap-1.5"><Boxes size={14} />Supplies</span>} />
              </Tabs>
            )}
            <StorageForm classType={type} data={data} errors={errors} onChange={setData} />
            <div className="flex items-center justify-between border-t border-divider pt-4">
              <Button variant="light" startContent={<ArrowLeft size={18} />} onPress={() => setStep(1)}>Back</Button>
              <Button color="primary" endContent={<ArrowRight size={18} />} onPress={goReview} data-testid="create-review-submit">Review</Button>
            </div>
          </CardBody>
        </Card>
      )}

      {step === 3 && type && (
        <Card shadow="md" className="bg-content1">
          <CardBody className="gap-4 p-5">
            <PanelHead title="Review" sub="Check the details, then create the unit." />
            <div className="flex items-center gap-3">
              <Button variant="flat" startContent={<Camera size={18} />} onPress={handleUpload}>{photoIds.length ? 'Change photo' : 'Upload photo'}</Button>
              {photoIds.length > 0 && (
                <span className="flex items-center gap-1 text-small text-success"><Check size={16} aria-hidden="true" />Photo uploaded</span>
              )}
            </div>
            <dl className="grid grid-cols-1 gap-x-7 sm:grid-cols-2">
              <Review label="Generated ID" value={idPreview()} mono />
              <Review label="Type" value={type} />
              {type === 'Tote' && <Review label="Tote Contents" value={isSupplyTote ? 'Supplies' : 'Items'} />}
              <Review label="Season" value={data.season} />
              <Review label="Location" value={data.location} />
              <Review label="Short Name" value={data.short_name} />
              {data.size && <Review label="Size" value={data.size} />}
              {data.item_id && <Review label="Item" value={data.item_id} mono />}
              {data.general_notes && <Review label="Notes" value={data.general_notes} full />}
            </dl>
            <div className="flex items-center justify-between border-t border-divider pt-4">
              <Button variant="light" startContent={<ArrowLeft size={18} />} onPress={() => setStep(2)}>Back</Button>
              <Button color="primary" startContent={<Save size={18} />} onPress={submit} isLoading={submitting} data-testid="create-submit">Create Storage Unit</Button>
            </div>
          </CardBody>
        </Card>
      )}

      {photoEditor}
    </div>
  );
}

function PanelHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <Typography type="h6" className="text-foreground">{title}</Typography>
      <Typography type="body-sm" className="text-default-500">{sub}</Typography>
    </div>
  );
}

function TypeCard({
  icon,
  title,
  description,
  selected,
  onPress,
  testId,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  selected: boolean;
  onPress: () => void;
  testId?: string;
}) {
  return (
    <Card
      isPressable
      isHoverable
      shadow="none"
      onPress={onPress}
      data-testid={testId}
      className={`border-medium bg-content1 ${selected ? 'border-primary bg-primary/10' : 'border-default-200'}`}
    >
      <CardBody className="gap-1.5 p-4 text-left">
        <span
          className={`grid h-9 w-9 place-items-center rounded-medium ${selected ? 'bg-primary text-primary-foreground' : 'bg-default-100 text-default-500'}`}
        >
          {icon}
        </span>
        <Typography type="body-sm" as="div" className="font-semibold text-foreground">{title}</Typography>
        <Typography type="body-sm" as="div" className="text-default-500">{description}</Typography>
      </CardBody>
    </Card>
  );
}

function Review({ label, value, mono, full }: { label: string; value?: string; mono?: boolean; full?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 border-b border-divider py-2 text-small ${full ? 'sm:col-span-2' : ''}`}>
      <dt className="text-default-500">{label}</dt>
      <dd className={`text-right text-foreground ${mono ? 'font-mono text-small' : ''}`}>{value || '—'}</dd>
    </div>
  );
}
