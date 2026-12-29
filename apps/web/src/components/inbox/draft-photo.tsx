/**
 * A draft's photo on its Inbox card, so what's in it can be told while naming it. In the review
 * pane beside the list it's large and whole, at a height that doesn't change from one draft to the
 * next, so the fields under it stay put; on a card in the list (a phone) it stays the thumbnail.
 * Either opens the photos full screen (things/photo-viewer, #295). Without a preview (a HEIC,
 * still uploading) it's the plain placeholder.
 */
import { useLingui } from '@lingui/react/macro';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, type ReactNode, Suspense, useRef, useState } from 'react';
import { captureKeys } from '@/api/capture/queries';
import type { InboxPhoto } from '@/api/capture/types';
import { photoSrc } from '@/components/things/photos';
import { useFormat } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/utils';
import { Thumb } from './shell';

const PhotoViewer = lazy(() => import('@/components/things/photo-viewer'));

/**
 * The photos, each on the link it was first shown with. The server signs new ones every time the
 * Inbox is read, which would download the same photo again. A link lasts five minutes, and a draft
 * can be reached later than that: one that doesn't load is asked for again, once.
 */
function useSteadyLinks(photos: InboxPhoto[]) {
  const qc = useQueryClient();
  const held = useRef(new Map<string, InboxPhoto>());
  const failed = useRef(new Map<string, string>());
  const views = photos.map((photo) => {
    const before = held.current.get(photo.fileId);
    const src = before && photoSrc({ file: before });
    // One that had no preview yet takes what there is now.
    const isGood = src && src !== failed.current.get(photo.fileId) && before.displayUrl;
    if (!isGood) held.current.set(photo.fileId, photo);
    return { file: isGood ? before : photo };
  });
  return {
    views,
    onLoaded: (n: number) => {
      const id = photos[n]?.fileId;
      if (id) failed.current.delete(id);
    },
    onFailed: (n: number) => {
      const id = photos[n]?.fileId;
      const src = views[n] && photoSrc(views[n]);
      if (!id || !src || failed.current.has(id)) return;
      failed.current.set(id, src);
      void qc.invalidateQueries({ queryKey: captureKeys.inbox.all });
    },
  };
}

export function useDraftPhotos(
  photos: InboxPhoto[],
  pane: boolean,
): { large: ReactNode; small: ReactNode } {
  const { t } = useLingui();
  const fmt = useFormat();
  const { locale } = usePrefs();
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const { views, onLoaded, onFailed } = useSteadyLinks(photos);
  // The first one with a preview: a HEIC before it may have none yet.
  const at = views.findIndex((v) => photoSrc(v));
  const shownPhoto = views[at];
  const src = shownPhoto ? photoSrc(shownPhoto) : null;
  if (!shownPhoto || !src) return { large: null, small: <Thumb photo={photos[0]} /> };

  const label = t`Photo ${fmt.num(at + 1)} of ${fmt.num(photos.length)}`;
  const button = (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={label}
      // The name being typed keeps the focus, and has it again when the photo closes: outside a
      // field, letters are the Inbox's own keys.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        setIndex(at);
        setOpen(true);
      }}
      className={cn(
        'cursor-zoom-in rounded-[10px] outline-none focus-visible:outline-2 focus-visible:outline-info',
        pane
          ? 'h-[clamp(10rem,36vh,20rem)] w-full overflow-hidden border border-line bg-sunken'
          : 'shrink-0',
      )}
    >
      {pane ? (
        <img
          src={src}
          alt=""
          onLoad={() => onLoaded(at)}
          onError={() => onFailed(at)}
          className="size-full object-contain"
        />
      ) : (
        <Thumb photo={shownPhoto.file} />
      )}
    </button>
  );
  const viewer = open ? (
    <Suspense fallback={null}>
      <PhotoViewer
        photos={views}
        // One can be removed elsewhere while this is open.
        index={Math.min(index, photos.length - 1)}
        go={(delta) => setIndex((n) => Math.max(0, Math.min(photos.length - 1, n + delta)))}
        rtl={locale === 'ar'}
        onClose={() => setOpen(false)}
        onFailed={onFailed}
      />
    </Suspense>
  ) : null;
  const shown = (
    <>
      {button}
      {viewer}
    </>
  );
  return pane ? { large: shown, small: null } : { large: null, small: shown };
}
