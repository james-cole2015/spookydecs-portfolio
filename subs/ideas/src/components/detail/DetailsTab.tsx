// Details tab (read-only): link, notes, tags, season, photos, build photos, cascade delete.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, CardBody, CardHeader, Chip, Link } from '@heroui/react';
import { Trash2 } from 'lucide-react';
import {
  PhotoGallery,
  PhotoLightbox,
  SeasonChip,
  useConfirm,
  usePhotoUpload,
  useToast,
  type LightboxPhoto,
} from '@spookydecs/ui';
import { deleteIdea, getIdeaPhotos, previewIdeaCascade } from '../../api/ideasApi';
import { ITEMS_BASE_URL } from '../../config/ideasConfig';
import type { Idea } from '../../config/lifecycle';
import { formatDate } from '../../lib/format';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-small">
      <dt className="shrink-0 text-default-500">{label}</dt>
      <dd className="min-w-0 break-words text-right text-foreground/80">{children}</dd>
    </div>
  );
}

export function DetailsTab({ idea }: { idea: Idea }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const { openWithEditor, editor } = usePhotoUpload();
  const [buildPhotos, setBuildPhotos] = useState<LightboxPhoto[]>([]);

  const showBuildPhotos = idea.status === 'Building' || idea.status === 'Built';
  const locked = idea.status === 'Built' && !!idea.item_id;
  const canUpload = idea.status !== 'Passed' && !locked;

  const loadBuildPhotos = useCallback(async () => {
    try {
      const list = await getIdeaPhotos(idea.id, 'build');
      setBuildPhotos(list.map((p) => ({ url: p.cloudfront_url, thumbUrl: p.thumb_cloudfront_url || p.cloudfront_url })));
    } catch {
      /* leave empty */
    }
  }, [idea.id]);

  useEffect(() => {
    if (showBuildPhotos) void loadBuildPhotos();
  }, [showBuildPhotos, loadBuildPhotos]);

  async function addBuildPhotos() {
    const uploaded = await openWithEditor({
      context: 'idea',
      photo_type: 'build',
      entityId: idea.id,
      season: idea.season || 'Shared',
    });
    if (uploaded.length) {
      toast.showSuccess('Build photos saved');
      await loadBuildPhotos();
    }
  }

  async function handleDelete() {
    let extra = '';
    try {
      const preview = await previewIdeaCascade(idea.id);
      const costs = preview?.costs?.length ?? preview?.cost_count;
      const photos = preview?.photos?.length ?? preview?.photo_count;
      const bits = [
        costs ? `${costs} cost record${costs !== 1 ? 's' : ''}` : '',
        photos ? `${photos} photo${photos !== 1 ? 's' : ''}` : '',
      ].filter(Boolean);
      if (bits.length) extra = ` This will also remove ${bits.join(' and ')}.`;
    } catch {
      /* preview is best-effort */
    }
    const ok = await confirm({
      title: 'Delete Idea',
      body: `Are you sure you want to delete "${idea.title}"?${extra} This cannot be undone.`,
      confirmLabel: 'Delete',
      isDestructive: true,
    });
    if (!ok) return;
    try {
      await deleteIdea(idea.id);
      toast.showSuccess('Idea deleted');
      navigate('/list');
    } catch (err) {
      toast.showError('Failed to delete: ' + (err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      <Card shadow="sm">
        <CardHeader>
          <h3 className="text-medium font-semibold text-foreground">Details</h3>
        </CardHeader>
        <CardBody className="pt-0">
          <dl className="divide-y divide-divider">
            <Row label="Season">
              <SeasonChip value={idea.season} />
            </Row>
            <Row label="Link">
              {idea.link ? (
                <Link href={idea.link} isExternal size="sm" className="break-all">
                  {idea.link}
                </Link>
              ) : (
                '—'
              )}
            </Row>
            <Row label="Tags">
              {(idea.tags ?? []).length ? (
                <span className="flex flex-wrap justify-end gap-1">
                  {(idea.tags ?? []).map((t) => (
                    <Chip key={t} size="sm" variant="flat">
                      {t}
                    </Chip>
                  ))}
                </span>
              ) : (
                '—'
              )}
            </Row>
            <Row label="Estimated cost">{idea.estimated_cost != null ? `$${idea.estimated_cost}` : '—'}</Row>
            <Row label="Units planned">{idea.remaining_units ?? '—'}</Row>
            {idea.status !== 'Idea' && idea.status !== 'Planning' && (
              <>
                <Row label="Build start">{formatDate(idea.build_start) || '—'}</Row>
                <Row label="Build complete">{formatDate(idea.build_complete) || '—'}</Row>
              </>
            )}
            {idea.item_id && (
              <Row label="Item">
                <Link href={`${ITEMS_BASE_URL}/items/${idea.item_id}`} isExternal size="sm">
                  {idea.item_id}
                </Link>
              </Row>
            )}
            {(idea.createdAt || idea.updatedAt) && (
              <Row label="Created / updated">
                {formatDate(idea.createdAt?.slice(0, 10)) || '—'} / {formatDate(idea.updatedAt?.slice(0, 10)) || '—'}
              </Row>
            )}
          </dl>
        </CardBody>
      </Card>

      <Card shadow="sm">
        <CardHeader>
          <h3 className="text-medium font-semibold text-foreground">Notes</h3>
        </CardHeader>
        <CardBody className="pt-0">
          <p className={`whitespace-pre-wrap text-small ${idea.notes ? 'text-foreground/80' : 'text-default-400'}`}>
            {idea.notes || 'No notes.'}
          </p>
        </CardBody>
      </Card>

      <Card shadow="sm">
        <CardHeader>
          <h3 className="text-medium font-semibold text-foreground">Photos</h3>
        </CardHeader>
        <CardBody className="pt-0">
          <PhotoGallery
            context="idea"
            entityId={idea.id}
            season={(idea.season || 'shared').toLowerCase()}
            photoType="inspiration"
            noSetPrimary={!canUpload}
            enableUpload={canUpload}
          />
        </CardBody>
      </Card>

      {showBuildPhotos && (
        <Card shadow="sm">
          <CardHeader className="flex items-center justify-between gap-2">
            <h3 className="text-medium font-semibold text-foreground">Build photos</h3>
            {idea.status === 'Building' && (
              <Button size="sm" variant="flat" onPress={addBuildPhotos}>
                + Add Build Photo
              </Button>
            )}
          </CardHeader>
          <CardBody className="pt-0">
            {buildPhotos.length === 0 ? (
              <p className="text-small text-default-400">No build photos yet.</p>
            ) : (
              <PhotoLightbox
                photos={buildPhotos}
                className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2"
                thumbnailClassName="aspect-square h-full w-full rounded-medium object-cover"
              />
            )}
          </CardBody>
        </Card>
      )}

      {!locked && (
        <div>
          <Button
            size="sm"
            color="danger"
            variant="flat"
            startContent={<Trash2 size={15} />}
            onPress={handleDelete}
            data-testid="delete-idea"
          >
            Delete
          </Button>
        </div>
      )}
      {editor}
    </div>
  );
}
