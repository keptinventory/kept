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
 * The photos while they are shown large: each stays on the link it was first shown with, since the
 * server signs new ones every time the Inbox is read, which would download the same photo again.
 * A link lasts five minutes, and a draft can be reached later than that: one that doesn't load is
 * asked for again, once until it loads. The others were signed with it, so they change with it.
 *
 * A card's thumbnail has nothing to ask again with, so it always takes the newest link.
 */
function useSteadyLinks(photos: InboxPhoto[], isLarge: boolean) {
  const qc = useQueryClient();
  const held = useRef(new Map<string, InboxPhoto>());
  /** By photo, the link that no longer works. */
  const failed = useRef(new Map<string, string>());
  /** Asked for again, and not loaded since. */
  const asked = useRef(new Set<string>());
  if (!isLarge) asked.current.clear();
  const views = photos.map((photo) => {
    const before = isLarge ? held.current.get(photo.fileId) : undefined;
    const src = before && photoSrc({ file: before });
    // One that had no preview yet takes what there is now.
    const isGood = src && src !== failed.current.get(photo.fileId) && before.displayUrl;
    if (!isGood) held.current.set(photo.fileId, photo);
    return { file: isGood ? before : photo };
  });
  const drop = (n: number) => {
    const id = photos[n]?.fileId;
    const src = views[n] && photoSrc(views[n]);
    if (id && src) failed.current.set(id, src);
  };
  return {
    views,
    onLoaded: (n: number) => {
      const id = photos[n]?.fileId;
      if (id) asked.current.delete(id);
    },
    onFailed: (n: number) => {
      const id = photos[n]?.fileId;
      if (!id) return;
      if (asked.current.has(id)) return drop(n);
      asked.current.add(id);
      for (const i of views.keys()) drop(i);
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
  const { views, onLoaded, onFailed } = useSteadyLinks(photos, pane || open);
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
      // field, letters are the Inbox's own keys. A field elsewhere, the search box, doesn't.
      onMouseDown={(e) => {
        const card = e.currentTarget.closest('article');
        if (card?.contains(document.activeElement)) e.preventDefault();
      }}
      onClick={() => {
        setIndex(at);
        setOpen(true);
      }}
      className={cn(
        'cursor-zoom-in rounded-[10px] outline-none focus-visible:outline-2 focus-visible:outline-info',
        pane
          ? 'relative h-[clamp(10rem,36vh,20rem)] w-full overflow-hidden border border-line bg-sunken'
          : 'shrink-0',
      )}
    >
      {pane ? (
        <>
          <img
            src={src}
            alt=""
            onLoad={() => onLoaded(at)}
            onError={() => onFailed(at)}
            className="size-full object-contain"
          />
          {photos.length > 1 ? (
            <span
              aria-hidden="true"
              className="absolute end-2 bottom-2 rounded-full bg-black/55 px-2 py-0.5 text-[12px] text-white tabular-nums"
            >
              {fmt.num(at + 1)} / {fmt.num(photos.length)}
            </span>
          ) : null}
        </>
      ) : (
        <Thumb photo={photos[at]} />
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
        onLoaded={onLoaded}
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
