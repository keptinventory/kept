/**
 * "Edit photos" (#503), from the header's photo: the thing's photos in their order, the first
 * marked Cover, the one lists and the top of the page show. A thing with more than 50 has its
 * first 50 here, as on its page; the rest keep their order after them (Paperwork lists them
 * all). Loaded on demand (./photo-edit-lazy.tsx; vite.config.ts ON_DEMAND_ENTRIES): every change
 * needs a connection. A place's photos (#435, places/cover.tsx) use the same sheet: its cover is
 * the one its parent's grid, search, the map and the top of its page show.
 *
 * - Make cover puts a photo first (PUT …/photo-order with that one photo; the others keep their
 *   order after it). Cover marks the first photo with a thumbnail, the one lists show; a photo
 *   without one (a HEIC with no preview yet, a link-only import) offers no Make cover.
 * - A move or a drag sends the order it was made from; when that has changed since, the server
 *   answers 409 and the sheet reloads the thing (D393).
 * - Move earlier and Move later step a photo one place, so the order is set with the keyboard, a
 *   screen reader or a tap, never only by dragging; focus stays on the photo that moved, and a
 *   polite status says where it went (as a place's Custom order does, places/sub-places.tsx).
 * - Dragging a photo onto another puts it in that one's place (the native drag the place
 *   contents use; a pointer enhancement, the buttons are the accessible path).
 * - Remove asks first, in the app's own dialog, and takes the photo off the thing; the file stays
 *   until it is purged. The focus then goes to the Remove of the photo in its place, else the one
 *   before it, else Done. A member removes their own photos, owners and admins anyone's, as on
 *   Paperwork; the order is the thing's, so anyone who edits the thing sets it.
 *
 * Personal tokens can do none of this (the routes are closed to them): the app does it.
 */

import { can, type Role } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation } from '@tanstack/react-query';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import { thingApi, useInvalidateThing } from '@/api/inventory/thing-api';
import type { AttachmentView, PlaceView } from '@/api/inventory/types';
import { ChevronDownIcon, GalleryIcon, TrashIcon } from '@/components/icons';
import { Pill, useErrorText } from '@/components/page';
import { mayChangeAttachment } from '@/components/paperwork/rename-sheet';
import { placeApi } from '@/components/places/api';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast';
import { isolate } from '@/lib/bidi';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useThingCtx } from './context';
import { photoSrc } from './photos';
import { Sheet } from './sheet';

export type PhotoEditProps = { onClose: () => void };

/** What the sheet edits: a thing's photos (#503) or a place's (#435). */
export type PhotoOrderTarget = {
  /** Its name, isolated where a sentence holds it. */
  name: string;
  photos: AttachmentView[];
  /** Which photo is the cover, when the server says (a place's skips a room photo still under
   * review); else the first with a thumbnail. */
  coverId?: string | null | undefined;
  /** Whoever edits it sets the order (`things.edit`). */
  canOrder: boolean;
  /** A member removes their own photos, owners and admins anyone's. */
  mayRemove: (ph: AttachmentView) => boolean;
  saveOrder: (order: string[], seen?: string[]) => Promise<{ order: string[] }>;
  /** Refetches it and everything that shows its cover. */
  reload: () => Promise<void>;
};

type Direction = 'earlier' | 'later';

const DRAG_TYPE = 'application/x-kept-photo';

/** `ids` with `id` taken out and put where `target` was. */
export function moveTo(ids: readonly string[], id: string, target: string): string[] {
  const at = ids.indexOf(target);
  if (at < 0 || id === target) return [...ids];
  const rest = ids.filter((x) => x !== id);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** Whether a photo can be the cover: a file with a thumbnail, as lists show it. */
const canCover = (ph: AttachmentView): boolean => !!ph.file?.thumbUrl && !ph.inReview;

/** A thing's photos: "Edit photos" on its page (#503). */
export function PhotoEditSheet({ onClose }: PhotoEditProps) {
  const { thing, can, role, me, refresh } = useThingCtx();
  const { t } = useLingui();
  const invalidate = useInvalidateThing();
  return (
    <PhotoOrderSheet
      onClose={onClose}
      target={{
        // A thing with no name is Untitled in the sheet and the question.
        name: thing.name ?? t`Untitled`,
        photos: thing.photos,
        canOrder: can('things.edit'),
        mayRemove: (ph) => mayChangeAttachment(ph, role, me),
        saveOrder: (order, seen) => thingApi.photoOrder(thing.id, order, seen),
        reload: async () => {
          await Promise.all([invalidate(thing.id), refresh()]);
        },
      }}
    />
  );
}

export type PlacePhotoEditProps = PhotoEditProps & {
  place: PlaceView;
  role: Role;
  /** The caller's display name: their own photos they may remove. */
  me: string;
  reload: () => Promise<void>;
};

/** How many photos the sheet shows: a thing's page has its first 50 (things/view.ts). */
const PAGE_PHOTOS = 50;

/** A place's photos (#435): the same sheet, the order and cover the place's. */
export function PlacePhotoEditSheet({ place, role, me, reload, onClose }: PlacePhotoEditProps) {
  return (
    <PhotoOrderSheet
      onClose={onClose}
      target={{
        name: place.name,
        // The first 50, as a thing's page has them; the rest keep their order after them.
        photos: place.attachments.filter((a) => a.role === 'photo').slice(0, PAGE_PHOTOS),
        coverId: place.coverId ?? null,
        canOrder: can(role, 'things.edit'),
        mayRemove: (ph) => mayChangeAttachment(ph, role, me),
        saveOrder: (order, seen) => placeApi.photoOrder(place.id, order, seen),
        reload,
      }}
    />
  );
}

/** The photos of `target` in order, the cover marked: Make cover, the moves, a drag, Remove. */
export function PhotoOrderSheet({
  target,
  onClose,
}: PhotoEditProps & { target: PhotoOrderTarget }) {
  const { t } = useLingui();
  const fmt = useFormat();
  const errorText = useErrorText();
  const confirm = useConfirm();
  // The order the server answered last; until then (and after a refusal), the target's.
  const [order, setOrder] = useState<string[] | null>(null);
  const [said, setSaid] = useState('');
  const [dropOn, setDropOn] = useState<string | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement | null>());
  const refocus = useRef<string | null>(null);
  const removeButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const done = useRef<HTMLButtonElement | null>(null);
  // A photo just removed, and where it was: once it has left the list, the focus goes to the
  // Remove of the photo now in its place, else the one before it, else Done.
  const afterRemove = useRef<{ id: string; at: number } | null>(null);
  const { canOrder, reload } = target;
  const name = target.name;

  const byId = new Map(target.photos.map((ph) => [ph.id, ph]));
  const photos: AttachmentView[] = order
    ? [
        ...order.flatMap((id) => {
          const ph = byId.get(id);
          return ph ? [ph] : [];
        }),
        ...target.photos.filter((ph) => !order.includes(ph.id)),
      ]
    : target.photos;
  const ids = photos.map((ph) => ph.id);

  useEffect(() => {
    const gone = afterRemove.current;
    if (!gone || ids.includes(gone.id)) return;
    afterRemove.current = null;
    const near = [ids[gone.at], ids[gone.at - 1]].flatMap((id) =>
      id && removeButtons.current.get(id) ? [removeButtons.current.get(id)] : [],
    );
    (near[0] ?? done.current)?.focus();
  });
  // The cover is the first photo with a thumbnail: lists and the cover cache skip one without
  // (a HEIC with no preview yet, a link-only imported photo; things/view.ts firstThumb, 0147).
  // A place's server also skips a room photo still under review, so it says which.
  const coverId = target.coverId !== undefined ? target.coverId : photos.find(canCover)?.id;

  const save = useMutation({
    mutationFn: (v: { order: string[]; focus: string; cover?: boolean; seen?: string[] }) =>
      target.saveOrder(v.order, v.seen),
    onSuccess: async ({ order: next }, v) => {
      setOrder(next);
      const at = next.indexOf(v.focus);
      setSaid(
        v.cover
          ? t`That photo is now the cover.`
          : t`Photo moved to ${fmt.num(at + 1)} of ${fmt.num(next.length)}`,
      );
      // Focus stays on the photo that moved: the same button, or the other one at an edge.
      refocus.current = v.focus;
      await reload();
    },
    onError: async (e) => {
      setOrder(null);
      toast({ title: errorText(e), tone: 'danger' });
      await reload();
    },
  });

  const lastMove = useRef<Direction>('later');
  useEffect(() => {
    const id = refocus.current;
    if (!id) return;
    refocus.current = null;
    const at = ids.indexOf(id);
    const want =
      lastMove.current === 'earlier'
        ? at === 0
          ? 'later'
          : 'earlier'
        : at === ids.length - 1
          ? 'earlier'
          : 'later';
    buttons.current.get(`${id}:${want}`)?.focus();
  });

  // The last photo removed: nothing is left to edit.
  const none = target.photos.length === 0;
  useEffect(() => {
    if (none) onClose();
  }, [none, onClose]);

  const step = (id: string, direction: Direction) => {
    if (save.isPending) return;
    const at = ids.indexOf(id);
    const to = direction === 'earlier' ? at - 1 : at + 1;
    const target = ids[to];
    if (target === undefined) return;
    lastMove.current = direction;
    save.mutate({ order: moveTo(ids, id, target), focus: id, seen: ids });
  };

  const makeCover = (id: string) => {
    if (save.isPending) return;
    lastMove.current = 'earlier';
    save.mutate({ order: [id], focus: id, cover: true });
  };

  const remove = async (photo: AttachmentView) => {
    const ok = await confirm({
      title: t`Remove this photo?`,
      body: t`It comes off ${isolate(name)}. The file itself stays until it's purged.`,
      confirmLabel: t`Remove`,
      destructive: true,
    });
    if (!ok) return;
    try {
      await thingApi.deleteAttachment(photo.id);
      afterRemove.current = { id: photo.id, at: ids.indexOf(photo.id) };
      setOrder((cur) => cur?.filter((id) => id !== photo.id) ?? null);
      toast({ title: t`Photo removed`, tone: 'ok' });
      await reload();
    } catch (e) {
      toast({ title: t`Couldn't remove it`, description: errorText(e), tone: 'danger' });
    }
  };

  const dragProps = (id: string) =>
    canOrder
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.setData(DRAG_TYPE, id);
            e.dataTransfer.effectAllowed = 'move';
          },
          onDragOver: (e: DragEvent) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDropOn(id);
          },
          onDragLeave: () => setDropOn((cur) => (cur === id ? null : cur)),
          onDrop: (e: DragEvent) => {
            const moved = e.dataTransfer.getData(DRAG_TYPE);
            setDropOn(null);
            if (!moved) return;
            e.preventDefault();
            if (moved === id || save.isPending) return;
            lastMove.current = ids.indexOf(moved) > ids.indexOf(id) ? 'earlier' : 'later';
            save.mutate({ order: moveTo(ids, moved, id), focus: moved, seen: ids });
          },
          onDragEnd: () => setDropOn(null),
        }
      : {};

  return (
    <Sheet isOpen onOpenChange={(o) => !o && onClose()} title={t`Photos of ${isolate(name)}`}>
      {({ close }) => (
        <div className="grid gap-4">
          <p className="m-0 text-small text-ink-2">
            {canOrder ? (
              <Trans>
                The first photo is the cover, shown in lists and at the top of the page. Drag a
                photo, or use its buttons, to change the order.
              </Trans>
            ) : (
              <Trans>
                The first photo is the cover, shown in lists and at the top of the page.
              </Trans>
            )}
          </p>
          <p role="status" aria-live="polite" className="sr-only">
            {said}
          </p>
          <ol
            aria-label={t`Photos of ${isolate(name)}`}
            className="m-0 grid max-h-[55dvh] list-none content-start overflow-y-auto rounded-[10px] border border-line p-0"
          >
            {photos.map((ph, i) => {
              const n = fmt.num(i + 1);
              const src = ph.file?.thumbUrl ?? photoSrc(ph);
              return (
                // Drag is a pointer enhancement; Make cover, Move earlier and Move later are the
                // accessible path.
                <li
                  key={ph.id}
                  {...dragProps(ph.id)}
                  className={cn(
                    'flex min-h-[72px] items-center gap-2 border-line border-b px-3 py-2 last:border-b-0',
                    canOrder && 'cursor-grab',
                    dropOn === ph.id && 'bg-sunken outline-2 -outline-offset-2 outline-info',
                  )}
                >
                  {src ? (
                    <img
                      src={src}
                      alt=""
                      draggable={false}
                      className="size-14 shrink-0 rounded-lg bg-sunken object-cover"
                    />
                  ) : (
                    <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-sunken text-ink-3">
                      <GalleryIcon aria-hidden="true" />
                    </span>
                  )}
                  <span className="grid min-w-0 flex-1 justify-items-start gap-1">
                    <span className="font-semibold text-ink">
                      <Trans>Photo {n}</Trans>
                    </span>
                    {ph.id === coverId ? (
                      <Pill tone="info">
                        <Trans>Cover</Trans>
                      </Pill>
                    ) : canOrder && canCover(ph) ? (
                      <Button
                        size="small"
                        variant="secondary"
                        // The name starts with what the button says (WCAG 2.5.3), then which photo.
                        aria-label={t`Make cover, photo ${n}`}
                        onPress={() => makeCover(ph.id)}
                      >
                        <Trans>Make cover</Trans>
                      </Button>
                    ) : null}
                  </span>
                  {canOrder && photos.length > 1 ? (
                    // Stacked on a phone, so the name and Make cover keep the room to wrap
                    // ("Mettre en couverture") beside three buttons at 375 px.
                    <span className="flex shrink-0 flex-col sm:flex-row">
                      {(['earlier', 'later'] as const).map((direction) => (
                        <Button
                          key={direction}
                          ref={(el) => {
                            buttons.current.set(`${ph.id}:${direction}`, el);
                          }}
                          size="icon"
                          variant="ghost"
                          aria-label={
                            direction === 'earlier'
                              ? t`Move photo ${n} earlier`
                              : t`Move photo ${n} later`
                          }
                          // Never disabled while a move is on its way: a disabled button loses
                          // the focus, and the keyboard would start again from the top.
                          isDisabled={direction === 'earlier' ? i === 0 : i === photos.length - 1}
                          onPress={() => step(ph.id, direction)}
                        >
                          <ChevronDownIcon
                            className={cn(direction === 'earlier' && 'rotate-180')}
                          />
                        </Button>
                      ))}
                    </span>
                  ) : null}
                  {target.mayRemove(ph) ? (
                    <Button
                      ref={(el) => {
                        removeButtons.current.set(ph.id, el);
                      }}
                      size="icon"
                      variant="ghost"
                      aria-label={t`Remove photo ${fmt.num(i + 1)}`}
                      onPress={() => void remove(ph)}
                    >
                      <TrashIcon />
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <DialogFooter>
            <Button ref={done} onPress={close}>
              <Trans>Done</Trans>
            </Button>
          </DialogFooter>
        </div>
      )}
    </Sheet>
  );
}
