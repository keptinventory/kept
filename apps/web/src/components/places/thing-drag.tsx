/**
 * Dragging things onto a place (D45, #545): a thing's row in a list is the source; a place or a
 * box is the target, as a place row in the list or as a row of the place tree, beside the page or
 * inside it (tree.tsx). With Select on, dragging a ticked row takes every ticked thing.
 *
 * A drop is the move picker's move: POST /things/move, so the same permissions, one audit event
 * per thing and the same Undo toast. The picker stays the way without dragging (WCAG 2.5.7):
 * Select, tick, Move, for the keyboard, a screen reader and a phone alike (D414).
 *
 * The browser's own drag and drop, as the list's place rows had (D414): React Aria's drag hooks
 * would add about 110 KB to the precache. Whether a touch screen starts a drag (on a long press,
 * say) is the browser's call and hasn't been checked on a phone or a tablet; Select is the way there.
 *
 * While a drag is on, the browser shows a target the data's types, not the data, so the dragged
 * things are kept here too: a target refuses what it can't take before the drop (no highlight,
 * the no-drop cursor): a box onto itself, things onto where they already are, another location's
 * places (the picker says who would lose sight of them first), a location you can't edit, or a
 * drag from another tab. One thing dropped on a rack opens its position sheet (#373), to give it
 * a unit; Cancel leaves it in the rack, not placed yet.
 */
import { can } from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type DragEvent, useState } from 'react';
import { inventoryApi, inventoryKeys } from '@/api/inventory/queries';
import type { BoxNode, MoveTarget, PlaceNode } from '@/api/inventory/types';
import { useAllLocations } from '@/api/queries';
import { useOfferUndo } from '@/components/history/undo';
import { useErrorText } from '@/components/page';
import { toast } from '@/components/ui/toast';
import { rememberPlace, useInvalidateBrowse } from './api';
import { usePlaceName } from './labels';
import { GearSheet } from './rack-lazy';

/** The drag's own type: a drop target looks for it, and drops anything else. */
export const THING_DRAG = 'application/x-kept-thing';

/** A dragged thing: `at` is the place or box it is directly in now. */
export type DraggedThing = { id: string; name: string; at: string | null };

export type ThingDrag = {
  things: DraggedThing[];
  locationId: string;
  /** After the move (the list ends its selection). */
  onMoved?: () => void;
  /** Under the pointer while several are dragged ("3 things"), instead of the one row. */
  ghost?: string;
};

export type DropTarget =
  | { kind: 'place'; place: PlaceNode; locationId: string }
  | { kind: 'box'; box: BoxNode; locationId: string };

/** The drag in progress in this tab, from its start to its end. */
let current: ThingDrag | null = null;

const targetId = (target: DropTarget) =>
  target.kind === 'place' ? target.place.id : target.box.id;

/**
 * The things this target would move, or none when it refuses the drag: no drag from this tab,
 * another location, a location the person can't edit, a box onto itself, or everything already
 * there.
 */
export function thingsToMove(
  drag: ThingDrag | null,
  target: DropTarget,
  canEdit: boolean,
): DraggedThing[] {
  if (!drag || !canEdit || drag.locationId !== target.locationId) return [];
  const id = targetId(target);
  if (drag.things.some((x) => x.id === id)) return [];
  return drag.things.filter((x) => x.at !== id);
}

/**
 * Makes a row the start of a drag. `start` builds the drag when one begins, not on every render:
 * with Select on, a ticked row's drag is every ticked thing.
 */
export function thingDragProps(start: () => ThingDrag) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      const drag = start();
      e.dataTransfer.setData(THING_DRAG, drag.things.map((x) => x.id).join(','));
      e.dataTransfer.effectAllowed = 'move';
      current = drag;
      if (drag.ghost && e.dataTransfer.setDragImage) {
        const ghost = document.createElement('div');
        ghost.textContent = drag.ghost;
        ghost.className =
          'fixed -top-96 start-0 rounded-lg bg-ink px-3 py-1.5 text-small font-semibold text-paper';
        document.body.append(ghost);
        e.dataTransfer.setDragImage(ghost, 0, 0);
        // The browser takes its picture now; the element isn't needed after this frame.
        setTimeout(() => ghost.remove());
      }
    },
    onDragEnd: () => {
      current = null;
    },
  };
}

/**
 * A location's places and boxes as drop targets: `props(target)` goes on a row, `over` is the row
 * under the drag (to highlight), and `sheet` is the rack position sheet after a drop on a rack.
 */
export function useThingDrop(locationId: string) {
  const { t } = useLingui();
  const qc = useQueryClient();
  const nameOf = usePlaceName();
  const errorText = useErrorText();
  const invalidate = useInvalidateBrowse();
  const offerUndo = useOfferUndo();
  const role = useAllLocations().data?.find((l) => l.id === locationId)?.role;
  const canEdit = !!role && can(role, 'things.edit');
  const [over, setOver] = useState<string | null>(null);
  const [rack, setRack] = useState<{ rackId: string; thingId: string } | null>(null);

  const move = useMutation({
    mutationFn: ({
      things,
      target,
    }: {
      things: DraggedThing[];
      target: DropTarget;
      drag: ThingDrag;
    }) => {
      const to: MoveTarget =
        target.kind === 'place' ? { placeId: target.place.id } : { containerId: target.box.id };
      return inventoryApi.move({ thingIds: things.map((x) => x.id), to });
    },
    onSuccess: async ({ auditEvents }, { things, target, drag }) => {
      if (target.kind === 'place') rememberPlace(target.place.id);
      await invalidate();
      const where =
        target.kind === 'place' ? nameOf(target.place) : (target.box.name ?? t`Untitled`);
      const only = things.length === 1 ? things[0] : undefined;
      if (only) {
        const what = only.name;
        const to = where;
        offerUndo({ title: t`Moved ${what} to ${to}` }, auditEvents);
      } else {
        // A bulk move records one event per thing; Undo reverses them all (D150).
        offerUndo(
          {
            title: plural(things.length, {
              one: `Moved # thing to ${where}`,
              other: `Moved # things to ${where}`,
            }),
          },
          auditEvents,
        );
      }
      drag.onMoved?.();
      // #373: gear in a rack wants a unit. Only for one thing: a sheet each would be the dialog
      // per thing dragging saves; the rack's page lists the rest as not placed yet.
      if (only && target.kind === 'place') {
        const id = target.place.id;
        const view = await qc
          .fetchQuery({
            queryKey: inventoryKeys.places.detail(id),
            queryFn: () => inventoryApi.place(id),
          })
          .catch(() => null);
        if (view?.rack) setRack({ rackId: id, thingId: only.id });
      }
    },
    onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
  });

  const props = (target: DropTarget) => {
    const id = targetId(target);
    const takes = (e: DragEvent) =>
      e.dataTransfer.types.includes(THING_DRAG) &&
      thingsToMove(current, target, canEdit).length > 0;
    const onDragOver = (e: DragEvent) => {
      // Not preventing the default is the refusal: the browser shows the no-drop cursor.
      if (!takes(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setOver(id);
    };
    return {
      'data-drop-target': over === id ? '' : undefined,
      onDragEnter: onDragOver,
      onDragOver,
      onDragLeave: (e: DragEvent) => {
        // Into one of its own children is still over it.
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setOver((cur) => (cur === id ? null : cur));
      },
      onDrop: (e: DragEvent) => {
        setOver(null);
        const drag = current;
        const things = thingsToMove(drag, target, canEdit);
        if (!drag || !things.length || !e.dataTransfer.types.includes(THING_DRAG)) return;
        e.preventDefault();
        current = null;
        move.mutate({ things, target, drag });
      },
    };
  };

  const sheet = rack ? (
    <GearSheet rackId={rack.rackId} thingId={rack.thingId} onClose={() => setRack(null)} />
  ) : null;

  return { props, over, isPending: move.isPending, sheet };
}

/** A drop target's highlight while things are dragged over it. */
export const DROP_TARGET =
  'data-[drop-target]:bg-sunken data-[drop-target]:outline-2 data-[drop-target]:-outline-offset-2 data-[drop-target]:outline-info';
