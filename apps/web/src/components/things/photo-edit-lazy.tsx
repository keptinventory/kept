/**
 * "Edit photos" (#503), loaded on demand: its chunk (vite.config.ts ON_DEMAND_ENTRIES:
 * ./photo-edit.tsx) is out of the precache, fetched the first time it opens, then kept by the
 * service worker. Every change it makes needs a connection anyway; offline before that, the sheet
 * says so (as places/sub-places-lazy.tsx does).
 */
import { useLingui } from '@lingui/react/macro';
import { lazy, Suspense } from 'react';
import { Notice } from '@/components/page';
import type { PhotoEditProps } from './photo-edit';
import { Sheet } from './sheet';

function Unavailable({ onClose }: PhotoEditProps) {
  const { t } = useLingui();
  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`Photos`}>
      <Notice title={t`Needs a connection`} />
    </Sheet>
  );
}

const Lazy = lazy(() =>
  import('./photo-edit')
    .then((m) => ({ default: m.PhotoEditSheet }))
    .catch(() => ({ default: Unavailable })),
);

/** "Edit photos", mounted while open. */
export function PhotoEditSheet({ isOpen, ...props }: PhotoEditProps & { isOpen: boolean }) {
  if (!isOpen) return null;
  return (
    <Suspense fallback={null}>
      <Lazy {...props} />
    </Suspense>
  );
}
