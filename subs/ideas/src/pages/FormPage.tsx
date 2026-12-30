// New idea creation form (#770): a title, an explicitly chosen season (no default) and an
// optional photo, then straight to the edit page (/:id/edit, #926) for everything else.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Card, CardBody } from '@heroui/react';
import { ArrowLeft, X } from 'lucide-react';
import { useToast, usePhotoUpload, SpookyImage } from '@spookydecs/ui';
import { createIdea } from '../api/ideasApi';

// `Shared` stays valid on records but is not offered when creating (D4).
const CREATE_SEASONS = ['Halloween', 'Christmas'] as const;
type CreateSeason = (typeof CREATE_SEASONS)[number];

export default function FormPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { uploadFiles } = usePhotoUpload();

  const [title, setTitle] = useState('');
  const [season, setSeason] = useState<CreateSeason | ''>('');
  const [files, setFiles] = useState<File[]>([]);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const titleMissing = !title.trim();
  const seasonMissing = !season;
  const canCreate = !titleMissing && !seasonMissing;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAttempted(true);
    setError('');
    if (!canCreate) return;
    setSaving(true);
    try {
      // `status` is omitted on purpose: the server defaults a new idea to `Idea` (C1).
      const result = await createIdea({ title: title.trim(), season });
      const createdId = result.id;
      if (files.length && createdId) {
        try {
          await uploadFiles(files, {
            context: 'idea',
            photo_type: 'catalog',
            category: 'inspiration',
            entityId: createdId,
            season,
          });
        } catch (uploadErr) {
          toast.showWarning('Idea created (photo upload failed: ' + (uploadErr as Error).message + ')');
          navigate(`/${createdId}/edit`);
          return;
        }
      }
      toast.showSuccess('Idea created');
      navigate(`/${createdId}/edit`);
    } catch (err) {
      // ApiError carries the handler's 400 message; show it inline next to the form.
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-6">
      <Button
        variant="light"
        size="sm"
        startContent={<ArrowLeft size={16} />}
        onPress={() => navigate('/list')}
        className="mb-4"
      >
        Ideas
      </Button>
      <h1 className="mb-1 text-2xl font-semibold text-foreground">New Idea</h1>
      <p className="mb-6 text-small text-default-500">
        Start with a name and a season. You will fill in the plan on the next page.
      </p>

      <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
        <Card>
          <CardBody className="gap-5">
            <Input
              isRequired
              label="Title"
              maxLength={150}
              value={title}
              onValueChange={setTitle}
              isInvalid={attempted && titleMissing}
              errorMessage={attempted && titleMissing ? 'Title is required.' : undefined}
              classNames={{ input: 'text-base' }}
            />

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-small font-medium text-foreground">Season</legend>
              <div role="radiogroup" aria-label="Season" className="grid grid-cols-2 gap-3">
                {CREATE_SEASONS.map((s) => {
                  const on = season === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setSeason(s)}
                      className={`rounded-large border-2 px-4 py-4 text-medium font-medium transition-colors ${
                        on
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-default-200 bg-content1 text-default-600 hover:border-default-400'
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
              {attempted && seasonMissing && <p className="text-tiny text-danger">Choose a season.</p>}
            </fieldset>

            <div className="flex flex-col gap-2">
              <span className="text-small font-medium text-foreground">Photo (optional)</span>
              <ImagePicker files={files} setFiles={setFiles} />
            </div>

            {error && (
              <p role="alert" className="text-small text-danger">
                {error}
              </p>
            )}
          </CardBody>
        </Card>

        <div className="flex justify-end gap-3">
          <Button variant="flat" onPress={() => navigate('/list')}>
            Cancel
          </Button>
          <Button color="primary" type="submit" isLoading={saving} isDisabled={!canCreate}>
            Create Idea
          </Button>
        </div>
      </form>
    </div>
  );
}

function ImagePicker({ files, setFiles }: { files: File[]; setFiles: (v: File[]) => void }) {
  return (
    <div className="flex flex-col gap-3">
      {files.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
          {files.map((f, i) => (
            <Thumb key={i} src={URL.createObjectURL(f)} onRemove={() => setFiles(files.filter((_, j) => j !== i))} />
          ))}
        </div>
      )}
      <input
        type="file"
        multiple
        accept="image/*"
        onChange={(e) => {
          const picked = Array.from(e.target.files || []);
          setFiles([...files, ...picked]);
          e.target.value = '';
        }}
        className="text-small text-default-500 file:mr-3 file:rounded-medium file:border-0 file:bg-default-100 file:px-3 file:py-1.5 file:text-small file:text-foreground"
      />
    </div>
  );
}

function Thumb({ src, onRemove }: { src: string; onRemove: () => void }) {
  return (
    <div className="group relative aspect-square overflow-hidden rounded-medium">
      <SpookyImage src={src} alt="preview" ratio="auto" fit="cover" className="h-full w-full" />
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove image"
        className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
      >
        <X size={14} />
      </button>
    </div>
  );
}
