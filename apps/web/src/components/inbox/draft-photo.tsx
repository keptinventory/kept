/**
 * A draft's photo on its Inbox card, so what's in it can be told while naming it. In the review
 * pane beside the list it's large and whole, at a height that doesn't change from one draft to the
 * next, so the fields under it stay put; on a card in the list (a phone) it stays the thumbnail.
 * Either opens the photos full screen (things/photo-viewer, #295). Without a preview (a HEIC,
 * still uploading) it's the plain placeholder.
 */
import { useLingui } from '@lingui/react/macro';
import { lazy, type ReactNode, Suspense, useState } from 'react';
import type { InboxPhoto } from '@/api/capture/types';
import { photoSrc } from '@/components/things/photos';
import { useFormat } from '@/lib/format';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/utils';
import { Thumb } from './shell';

const PhotoViewer = lazy(() => import('@/components/things/photo-viewer'));

export function useDraftPhotos(
  photos: InboxPhoto[],
  pane: boolean,
): { large: ReactNode; small: ReactNode } {
  const { t } = useLingui();
  const fmt = useFormat();
  const { locale } = usePrefs();
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const first = photos[0];
  const views = photos.map((file) => ({ file }));
  const src = views[0] ? photoSrc(views[0]) : null;
  if (!src) return { large: null, small: <Thumb photo={first} /> };

  const label = t`Photo ${fmt.num(1)} of ${fmt.num(photos.length)}`;
  const button = (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={label}
      onClick={() => {
        setIndex(0);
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
        <img src={src} alt="" className="size-full object-contain" />
      ) : (
        <Thumb photo={first} />
      )}
    </button>
  );
  const viewer = open ? (
    <Suspense fallback={null}>
      <PhotoViewer
        photos={views}
        index={index}
        go={(delta) => setIndex((n) => Math.max(0, Math.min(photos.length - 1, n + delta)))}
        rtl={locale === 'ar'}
        onClose={() => setOpen(false)}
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
