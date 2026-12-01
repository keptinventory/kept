/**
 * Drop photos and files onto a thing's page to add them (#504, from discussion #183). While files
 * are dragged over the page it shows where they go; dropped anywhere on it, photos go to the
 * thing's photos (as Add a photo) and every other file to its Paperwork as a Document that keeps
 * its own name (as Add a file). It is the same upload as those buttons (./upload useUploader), so
 * the same limits, refusals and messages apply.
 *
 * Only for whoever can add attachments here: a viewer's page takes no drop, and the browser's own
 * handling (open the file) is left alone for them. A drag that carries no files (selected text,
 * a thing dragged onto a place) is ignored, and so is one that started on the page (a photo
 * dragged off the carousel can carry Files in Chrome). While a sheet or dialog is open a drop is
 * the sheet's, never the thing's: no target shows, and a drop it doesn't take adds nothing (a
 * receipt dropped on the purchase sheet must not land in Paperwork), though the browser still
 * doesn't open the file. Keyboard and screen-reader users keep the buttons;
 * the overlay is decoration for a pointer drag.
 */
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useEffect, useRef, useState } from 'react';
import { useInvalidateThing } from '@/api/inventory/thing-api';
import { CameraIcon } from '@/components/icons';
import { toast } from '@/components/ui/toast';
import { useThingCtx } from './context';
import { isHeic, UploadProgress, useUploader } from './upload';

/** Whether a drag carries files from the desktop or another app. */
export const carriesFiles = (e: Pick<DragEvent, 'dataTransfer'>): boolean =>
  Array.from(e.dataTransfer?.types ?? []).includes('Files');

/** A sheet or dialog is open over the page. */
const modalOpen = () => document.querySelector('[role="dialog"],[role="alertdialog"]') !== null;

const HEIC_NAME = /\.(heic|heif)$/i;

/**
 * Photos to the photos, everything else to Paperwork: the split Add a photo's picker makes. Chrome
 * on Windows and Linux gives a HEIC or HEIF no type; one named so is a photo, typed by its name
 * so the upload goes as a photo too.
 */
export function splitDropped(files: readonly File[]): { photos: File[]; others: File[] } {
  const photos: File[] = [];
  const others: File[] = [];
  for (const f of files) {
    const heicByName = !f.type && HEIC_NAME.test(f.name);
    if (heicByName) {
      const type = f.name.toLowerCase().endsWith('.heif') ? 'image/heif' : 'image/heic';
      photos.push(new File([f], f.name, { type, lastModified: f.lastModified }));
    } else if (f.type.startsWith('image/') || isHeic(f.type)) photos.push(f);
    else others.push(f);
  }
  return { photos, others };
}

export function ThingDropZone() {
  const { thing, refresh } = useThingCtx();
  const { t } = useLingui();
  const invalidate = useInvalidateThing();
  const { progress, run } = useUploader();
  const [dragging, setDragging] = useState(false);

  const add = async (files: File[]) => {
    const { photos, others } = splitDropped(files);
    const target = { locationId: thing.locationId, subject: { thingId: thing.id } };
    const addedPhotos = photos.length
      ? await run(photos, { ...target, attachAs: 'photo', onUploaded: () => void refresh() })
      : 0;
    const addedFiles = others.length
      ? await run(others, {
          ...target,
          attachAs: 'document',
          nameFromFile: true,
          onUploaded: () => void invalidate(thing.id),
        })
      : 0;
    const photoLine = plural(addedPhotos, { one: '# photo added', other: '# photos added' });
    const fileLine = plural(addedFiles, {
      one: '# file added to Paperwork',
      other: '# files added to Paperwork',
    });
    if (addedPhotos && addedFiles) toast({ title: photoLine, description: fileLine, tone: 'ok' });
    else if (addedPhotos || addedFiles)
      toast({ title: addedPhotos ? photoLine : fileLine, tone: 'ok' });
  };
  // The window's listeners stay put; the latest `add` (this render's thing) is read at drop time.
  const addRef = useRef(add);
  addRef.current = add;

  useEffect(() => {
    // dragenter and dragleave fire for every element crossed: count them, so the target stays
    // up while the pointer moves between children and goes when it leaves the window.
    let depth = 0;
    // A drag that began on this page (a photo, a thumbnail): never an upload.
    let internal = false;
    const start = () => {
      internal = true;
    };
    const end = () => {
      internal = false;
    };
    const enter = (e: DragEvent) => {
      if (internal || !carriesFiles(e)) return;
      e.preventDefault();
      depth += 1;
      setDragging(!modalOpen());
    };
    const over = (e: DragEvent) => {
      // Already taken by a drop target of its own (a sheet's), which set its own effect.
      if (internal || !carriesFiles(e) || e.defaultPrevented) return;
      // Without this the browser opens the file instead of the app.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = modalOpen() ? 'none' : 'copy';
    };
    const leave = (e: DragEvent) => {
      if (internal || !carriesFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (internal) {
        // The drag is over; its dragend may never reach the window if its source left the page.
        internal = false;
        return;
      }
      if (!carriesFiles(e)) return;
      depth = 0;
      setDragging(false);
      // Something on the page took this drop for itself.
      if (e.defaultPrevented) return;
      e.preventDefault();
      // Over a sheet the drop is the sheet's, not the thing's.
      if (modalOpen()) return;
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) void addRef.current(files);
    };
    window.addEventListener('dragstart', start);
    window.addEventListener('dragend', end);
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragstart', start);
      window.removeEventListener('dragend', end);
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const name = thing.name ?? t`Untitled`;
  return (
    <>
      {dragging ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-paper/80 p-4"
        >
          <div className="grid max-w-md justify-items-center gap-2 rounded-[14px] border-2 border-amber border-dashed bg-surface px-6 py-8 text-center">
            <CameraIcon className="size-8 text-ink-2" />
            <p className="font-semibold text-ink">
              <Trans>
                Drop to add to <bdi>{name}</bdi>
              </Trans>
            </p>
            <p className="text-small text-ink-2">
              <Trans>Photos go to its photos, other files to Paperwork.</Trans>
            </p>
          </div>
        </div>
      ) : null}
      {progress !== null ? (
        <div className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-sm rounded-[10px] border border-line bg-surface p-3 shadow-lg md:bottom-6">
          <UploadProgress progress={progress} />
        </div>
      ) : null}
    </>
  );
}
