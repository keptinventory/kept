/**
 * A place's cover photo (#435): rooms, furniture and compartments get one, as a thing has. It is
 * the place's first photo that has a thumbnail (the server says which, `coverId`: a room photo
 * still under review never is), and it shows at the top of the place's page, on its tile in its
 * parent's grid and in the location's, in search, on the map's card and in a scan's answer.
 *
 * - Add a cover photo / Change the cover opens the cover's sheet: Take a photo (the camera),
 *   Choose a photo (the gallery), or one of the place's own photos. A new photo is attached as a
 *   photo and put first; one of its photos is put first (PUT …/photo-order, D396).
 * - Edit photos is the thing's sheet (things/photo-edit.tsx, loaded on demand): the order, Make
 *   cover, Remove.
 * - Tapping the cover opens the photos full screen, on the cover.
 * - `?cover=add` on the address opens the sheet (the MCP's attach_link for a place's photo, #435).
 *
 * #432: furniture made from a template with a picture shows that picture, marked From the
 * template, where `cover` is null below (the server sends `templatePicture` only then); a real
 * photo always wins.
 */
import { can, type Role } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { lazy, Suspense, useEffect, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import type { AttachmentView, PlaceView } from '@/api/inventory/types';
import { useMe } from '@/api/queries';
import { CameraIcon, GalleryIcon } from '@/components/icons';
import { Notice, useErrorText } from '@/components/page';
import { mayChangeAttachment } from '@/components/paperwork/rename-sheet';
import { photoSrc } from '@/components/things/photos';
import { UploadProgress, useUploader } from '@/components/things/upload';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import { isolate } from '@/lib/bidi';
import { useFormat } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { placeApi, useInvalidateBrowse } from './api';
import { Sheet } from './sheet';
import { TemplatePicture } from './template-picture';

const PhotoViewer = lazy(() => import('@/components/things/photo-viewer'));

function Unavailable({ onClose }: { onClose: () => void }) {
  const { t } = useLingui();
  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`Photos`}>
      <Notice title={t`Needs a connection`} />
    </Sheet>
  );
}

/** "Edit photos" for a place, loaded on demand with the thing's (vite.config.ts). */
const PlacePhotoEdit = lazy(() =>
  import('@/components/things/photo-edit')
    .then((m) => ({ default: m.PlacePhotoEditSheet }))
    .catch(() => ({ default: Unavailable })),
);

/** The place's photos, in their order (the server's: by sort). */
export const placePhotos = (place: PlaceView): AttachmentView[] =>
  place.attachments.filter((a) => a.role === 'photo');

/** The place's cover photo, or null: the one the server named, among its attachments. */
export const placeCover = (place: PlaceView): AttachmentView | null =>
  (place.coverId && place.attachments.find((a) => a.id === place.coverId)) || null;

export function PlaceCover({
  place,
  role,
  startOpen = false,
  onStarted,
}: {
  place: PlaceView;
  role: Role;
  /** Open the cover's sheet at once (`?cover=add`). */
  startOpen?: boolean;
  /** The sheet opened (or can't, for a viewer): the address drops `cover`. */
  onStarted?: () => void;
}) {
  const { t } = useLingui();
  const { locale } = usePrefs();
  const me = useMe().data?.user.displayName ?? '';
  const invalidate = useInvalidateBrowse();
  const [open, setOpen] = useState<'cover' | 'edit' | 'view' | null>(null);
  const [index, setIndex] = useState(0);
  const photos = placePhotos(place);
  const cover = placeCover(place);
  const mayAdd = can(role, 'attachments.add');
  const mayEdit =
    photos.length > 0 &&
    (can(role, 'things.edit') || photos.some((ph) => mayChangeAttachment(ph, role, me)));
  const reload = async () => {
    await invalidate();
  };

  useEffect(() => {
    if (!startOpen) return;
    if (mayAdd) setOpen('cover');
    onStarted?.();
  }, [startOpen, mayAdd, onStarted]);

  if (place.isUnplaced) return null;
  if (!cover && !mayAdd && !place.templatePicture) return null;
  const src = cover ? photoSrc(cover) : null;
  const name = place.name;
  return (
    <div className="grid gap-2">
      {cover && src ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setIndex(Math.max(0, photos.indexOf(cover)));
            setOpen('view');
          }}
          className="aspect-[4/3] max-h-64 w-full max-w-md cursor-zoom-in overflow-hidden rounded-[10px] bg-sunken outline-none focus-visible:outline-2 focus-visible:outline-info"
        >
          <img
            src={src}
            alt={t`The cover of ${isolate(name)}`}
            className="size-full object-cover"
          />
        </button>
      ) : place.templatePicture ? (
        <TemplatePicture picture={place.templatePicture} />
      ) : null}
      {mayAdd || mayEdit ? (
        <div className="flex flex-wrap items-start gap-2">
          {mayAdd ? (
            <Button size="small" variant="secondary" onPress={() => setOpen('cover')}>
              <CameraIcon className="size-4" />
              {cover ? <Trans>Change the cover</Trans> : <Trans>Add a cover photo</Trans>}
            </Button>
          ) : null}
          {mayEdit ? (
            <Button size="small" variant="secondary" onPress={() => setOpen('edit')}>
              <Trans>Edit photos</Trans>
            </Button>
          ) : null}
        </div>
      ) : null}
      <CoverSheet
        place={place}
        isOpen={open === 'cover'}
        canOrder={can(role, 'things.edit')}
        onClose={() => setOpen(null)}
        reload={reload}
      />
      {open === 'edit' ? (
        <Suspense fallback={null}>
          <PlacePhotoEdit
            place={place}
            role={role}
            me={me}
            reload={reload}
            onClose={() => setOpen(null)}
          />
        </Suspense>
      ) : null}
      {open === 'view' && photos.length ? (
        <Suspense fallback={null}>
          <PhotoViewer
            photos={photos}
            index={Math.min(index, photos.length - 1)}
            go={(delta) => setIndex((n) => Math.max(0, Math.min(photos.length - 1, n + delta)))}
            rtl={locale === 'ar'}
            onClose={() => setOpen(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

/**
 * The cover's sheet: the camera, the gallery, or one of the place's photos. A new photo is
 * attached as a photo first (a member may add one), then made the cover; making one the cover
 * is the place's order (`things.edit`).
 */
function CoverSheet({
  place,
  isOpen,
  canOrder,
  onClose,
  reload,
}: {
  place: PlaceView;
  isOpen: boolean;
  canOrder: boolean;
  onClose: () => void;
  reload: () => Promise<void>;
}) {
  const { t } = useLingui();
  const fmt = useFormat();
  const errorText = useErrorText();
  const { progress, run } = useUploader();
  const [busy, setBusy] = useState(false);
  // A room photo still under review can't be the cover until its Room card is closed.
  const photos = placePhotos(place).filter((ph) => ph.file?.thumbUrl && !ph.inReview);
  const coverId = place.coverId ?? null;
  const name = place.name;

  const makeCover = async (id: string) => {
    await placeApi.photoOrder(place.id, [id]);
  };
  const choose = async (id: string, close: () => void) => {
    setBusy(true);
    try {
      await makeCover(id);
      await reload();
      toast({ title: t`That photo is now the cover.`, tone: 'ok' });
      close();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const upload = async (files: FileList | null, close: () => void) => {
    const file = files?.[0];
    if (!file) return;
    let made = false;
    let covered = true;
    await run([file], {
      locationId: place.locationId,
      subject: { placeId: place.id },
      attachAs: 'photo',
      onUploaded: async (a) => {
        made = true;
        // A photo with no preview (a HEIC) can't be the cover yet; it waits among the photos.
        if (!canOrder || !a.file?.thumbUrl) return;
        // The photo is attached by now: a failed reorder is not a failed upload.
        try {
          await makeCover(a.id);
        } catch (e) {
          covered = false;
          toast({
            title: t`The photo was added, but it couldn't be made the cover.`,
            description: errorText(e),
            tone: 'danger',
          });
        }
      },
    });
    if (!made) return;
    await reload();
    // Left open when the cover failed, so one of the photos can be chosen again.
    if (covered) close();
  };

  return (
    <Sheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} title={t`Cover photo`}>
      {({ close }) => (
        <div className="grid gap-4">
          <p className="m-0 text-small text-ink-2">
            <Trans>
              The cover shows at the top of <bdi>{name}</bdi>, on its tile, in search and on the
              map.
            </Trans>
          </p>
          <div className="flex flex-wrap gap-2">
            <FileTrigger
              acceptedFileTypes={['image/*']}
              defaultCamera="environment"
              onSelect={(list) => void upload(list, close)}
            >
              <Button variant="secondary" isPending={progress !== null} isDisabled={busy}>
                <CameraIcon className="size-4" />
                <Trans>Take a photo</Trans>
              </Button>
            </FileTrigger>
            <FileTrigger
              acceptedFileTypes={['image/*']}
              onSelect={(list) => void upload(list, close)}
            >
              <Button variant="secondary" isPending={progress !== null} isDisabled={busy}>
                <GalleryIcon className="size-4" />
                <Trans>Choose a photo</Trans>
              </Button>
            </FileTrigger>
          </div>
          {progress !== null ? <UploadProgress progress={progress} /> : null}
          {canOrder && photos.length > (coverId ? 1 : 0) ? (
            <section aria-label={t`From its photos`} className="grid gap-2">
              <h3 className="m-0 font-semibold text-ink text-small">
                <Trans>From its photos</Trans>
              </h3>
              <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-4">
                {photos.map((ph, i) => {
                  const n = fmt.num(i + 1);
                  const current = ph.id === coverId;
                  return (
                    <li key={ph.id}>
                      <button
                        type="button"
                        disabled={current || busy}
                        aria-pressed={current}
                        aria-label={
                          current ? t`Photo ${n}, the cover` : t`Make photo ${n} the cover`
                        }
                        onClick={() => void choose(ph.id, close)}
                        className="aspect-square w-full overflow-hidden rounded-lg bg-sunken outline-none focus-visible:outline-2 focus-visible:outline-info aria-pressed:outline-2 aria-pressed:outline-info disabled:cursor-default"
                      >
                        <img
                          src={ph.file?.thumbUrl ?? ''}
                          alt=""
                          className="size-full object-cover"
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onPress={close}>
              <Trans>Cancel</Trans>
            </Button>
          </DialogFooter>
        </div>
      )}
    </Sheet>
  );
}
