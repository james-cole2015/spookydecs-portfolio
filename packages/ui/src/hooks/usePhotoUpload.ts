/**
 * usePhotoUpload — the shared React upload primitive for SpookyDecs React subs.
 *
 * Third member of the shared photo trio alongside `PhotoGallery` (display) and
 * `PhotoLightbox` (full-screen view). Replaces the per-sub `src/lib/photoUpload.ts`
 * glue (e.g. storage's `openPhotoUploadModal`) so subs stop re-writing the same
 * wrapper around the CDN `<photo-upload-modal>` / `<photo-upload-service>`.
 *
 * The transport stays a **CDN concern** — `photo-upload-service.js` remains loaded via
 * <script> in each consumer's index.html and still does presign → S3 PUT → confirm.
 * This hook only standardizes the React glue; it does not reimplement the pipeline.
 *
 * The picking UI, by contrast, is now fully React. `open()` — which mounted the CDN
 * `<photo-upload-modal>` — was **removed in #548** once the last two call sites
 * (finance CostDetailPage, storage CreateWizardPage) moved to `openWithEditor`.
 * That modal owned its own file input and ran `validateFile()` internally, so files
 * never passed through `normalizeUploadFiles` and HEIC uploads failed there (#533).
 *
 * Two entry points cover the two real call shapes:
 *   - `uploadFiles(files,opts)` → drives the headless service directly (no UI),
 *                               resolves with the uploaded photos or throws on
 *                               failure. Mirrors the ideas cost-log receipt upload.
 *   - `openWithEditor(opts)`  → shared `FileDropModal` (drag-drop + browse, honors
 *                               `maxPhotos`) → HEIC normalization → shared
 *                               `ImageEditorModal` (crop/rotate/brightness, #482) →
 *                               the same headless `uploadFiles`. Mount the returned
 *                               `editor` element once in the tree.
 *
 * Both translate a single `entityId` to the per-context id field the CDN components
 * expect (`item_ids` array/`idea_id`/…). Non-standard contexts (e.g. `receipt`, which has
 * no id of its own and rides on `idea_id`) can override via `idField` or pass
 * additional `metadata`.
 */
import { createElement, Fragment, useCallback, useMemo, type ReactElement } from 'react';
import { useImageEditor } from './useImageEditor';
import { useFilePicker } from './useFilePicker';
import { useToast } from './useToast';
import { normalizeUploadFiles } from '../lib/normalizeUpload';
import { assertUploadIds } from '../lib/uploadIdGuard';

/** A photo record as returned by the CDN upload pipeline (`/confirm`). */
export interface UploadedPhoto {
  photo_id: string;
  cloudfront_url?: string;
  thumb_cloudfront_url?: string;
  is_primary?: boolean;
  [key: string]: unknown;
}

/**
 * Standard entity contexts → the id field the CDN components key on (snake_case).
 * The `item` context is special: the CDN presign/confirm bodies key items on a
 * plural **array** (`item_ids`), not a singular id like the other contexts — a
 * single `entityId` is wrapped into a one-element array in `buildMetadata`.
 */
const CONTEXT_ID_KEY: Record<string, string> = {
  item: 'item_ids',
  storage: 'storage_id',
  idea: 'idea_id',
  deployment: 'deployment_id',
  maintenance: 'record_id',
};

/** Resolve the id field name for a context, honoring an explicit override. */
function resolveIdKey(context: string, idField?: string): string | undefined {
  return idField ?? CONTEXT_ID_KEY[context];
}

export interface PhotoUploadOptions {
  /** Upload context — drives the id field, defaults photo type, and the CDN endpoint. */
  context: string;
  /** Photo-type tag. Defaults to `context`. */
  photo_type?: string;
  /** Season bucket. Defaults to `'shared'`. */
  season?: string;
  /** The entity's id; mapped to the context's id field (e.g. `storage_id`). */
  entityId?: string;
  /**
   * Override the id field name for non-standard contexts (e.g. a `receipt` upload
   * that rides on `idea_id`). Falls back to the CONTEXT_ID_KEY mapping.
   */
  idField?: string;
  /** Optional category tag (e.g. `'inspiration'` for idea catalog photos). */
  category?: string;
  /** Calendar year bucket. Defaults to the current year. */
  year?: number;
  /** Extra metadata merged into the upload (passthrough for edge-case contexts). */
  metadata?: Record<string, unknown>;
  /**
   * Mark uploads public (gallery context) — emitted as `is_public` in the upload
   * metadata, which the CDN service forwards to `/presign` and `/confirm`. Default false.
   * Available on every entry point (modal, headless, and editor) so the headless/editor
   * paths honor public too (#482 makes this live; #481 forwards it in the CDN modal).
   */
  isPublic?: boolean;
  /**
   * Max photos the picker will accept. Omit for unlimited. Honored by
   * `openWithEditor` (passed to the shared `FileDropModal`); ignored by
   * `uploadFiles`, whose caller supplies the files directly.
   */
  maxPhotos?: number;
  /**
   * Let the `openWithEditor` picker also take PDFs (receipt contexts). They are
   * rasterized to JPEG by `normalizeUploadFiles` before the editor/upload (#856).
   * Default false — photo pickers stay image-only.
   */
  acceptPdf?: boolean;
}

/** Minimal structural type for the CDN `<photo-upload-service>` custom element. */
interface PhotoUploadServiceElement extends HTMLElement {
  upload(
    files: File[] | FileList,
    metadata: Record<string, unknown>,
  ): Promise<{ success: boolean; photo_ids: string[]; photos: UploadedPhoto[] }>;
}

export interface UsePhotoUpload {
  /**
   * Drive the headless CDN `<photo-upload-service>` directly (no UI) and resolve
   * with the uploaded photos. Rejects if the service reports failure.
   */
  uploadFiles: (
    files: File[] | FileList,
    opts: PhotoUploadOptions,
  ) => Promise<UploadedPhoto[]>;
  /**
   * Open the shared dropzone (drag-and-drop / browse), run the chosen images through
   * the shared pre-upload editor (`ImageEditorModal`), then upload the edited files via
   * `uploadFiles`. Drop-in return shape identical to `open()`; resolves `[]` if nothing
   * is picked. Mount `editor` once in the component tree for the modals to render.
   */
  openWithEditor: (opts: PhotoUploadOptions) => Promise<UploadedPhoto[]>;
  /** The dropzone + editor elements to mount once (paired with `openWithEditor`). */
  editor: ReactElement;
}

export function usePhotoUpload(): UsePhotoUpload {
  const { editFiles, editor: editorModal } = useImageEditor();
  const { pickFiles, picker } = useFilePicker();
  const toast = useToast();

  /** Build the metadata object every entry point shares. */
  const buildMetadata = useCallback((opts: PhotoUploadOptions): Record<string, unknown> => {
    const idKey = resolveIdKey(opts.context, opts.idField);
    const meta = {
      context: opts.context,
      photo_type: opts.photo_type ?? opts.context,
      season: opts.season || 'shared',
      year: opts.year ?? new Date().getFullYear(),
      ...(opts.category ? { category: opts.category } : {}),
      ...(opts.isPublic ? { is_public: true } : {}),
      // `item_ids` is a plural array in the CDN contract; every other context is a
      // singular id. Wrap the single entityId into an array only for the array key.
      ...(idKey && opts.entityId
        ? { [idKey]: idKey === 'item_ids' ? [opts.entityId] : opts.entityId }
        : {}),
      ...(opts.metadata ?? {}),
    };
    // An id in the wrong field uploads cleanly but stores the photo under the wrong
    // entity (#682), so reject it before anything is sent.
    assertUploadIds(meta);
    return meta;
  }, []);

  const uploadFiles = useCallback(
    async (files: File[] | FileList, opts: PhotoUploadOptions): Promise<UploadedPhoto[]> => {
      if (!files || (files as File[]).length === 0) return [];
      // HEIC → JPEG before the CDN service's MIME allowlist sees it (#533). No-op
      // for the editor path, whose files are already re-encoded JPEGs.
      const normalized = await normalizeUploadFiles(files, { onNotice: toast.showWarning });
      const service = document.createElement('photo-upload-service') as PhotoUploadServiceElement;
      try {
        const result = await service.upload(normalized, buildMetadata(opts));
        if (!result?.success) throw new Error('Photo upload service returned failure');
        return result.photos ?? [];
      } finally {
        service.remove();
      }
    },
    [buildMetadata, toast],
  );

  const openWithEditor = useCallback(
    async (opts: PhotoUploadOptions): Promise<UploadedPhoto[]> => {
      // Validate the ids before the picker/editor, not after the user has cropped photos.
      buildMetadata(opts);
      const picked = await pickFiles(opts.maxPhotos, opts.acceptPdf);
      if (picked.length === 0) return [];
      // Convert before editing — the browser can't decode HEIC to canvas, so the
      // crop/rotate editor needs a JPEG to work with.
      const normalized = await normalizeUploadFiles(picked, { onNotice: toast.showWarning });
      const edited = await editFiles(normalized);
      return uploadFiles(edited, opts);
    },
    [buildMetadata, pickFiles, editFiles, uploadFiles, toast],
  );

  // One element mounts both the dropzone and the per-file editor modal.
  const editor = useMemo(
    () => createElement(Fragment, null, picker, editorModal),
    [picker, editorModal],
  );

  return useMemo(
    () => ({ uploadFiles, openWithEditor, editor }),
    [uploadFiles, openWithEditor, editor],
  );
}
