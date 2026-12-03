/**
 * Previous and next on a thing's page (#550): the things in the same place or container, in the
 * order that place's list shows them by default (A to Z by name, then by id: the server's own
 * order for `GET /places/:id/contents` and `GET /things?containerId=`). `[` and `]` step too,
 * unless a field, a menu or a dialog has the keys.
 *
 *   const steps = useThingSteps(thing);   // null: alone, too many, or still loading
 *   steps?.next   // the next thing's address, or null at the last one
 */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { inventoryApi } from '@/api/inventory/queries';
import type { ThingView } from '@/api/inventory/types';
import { isOwnedElsewhere } from '@/components/inbox/keymap';
import { addressOf } from '@/lib/address';

/** A sibling, as much as a link to it needs. */
export type Step = { id: string; address: string };

export type ThingSteps = {
  /** 1-based, for "2 of 12". */
  position: number;
  total: number;
  previous: Step | null;
  next: Step | null;
};

/** A page of 200 (the server's most) at a time; a list longer than MOST gets no buttons. */
const PAGE = 200;
const MOST = 5000;

/** Where `id` sits among `rows`, and its neighbours; null when it isn't there. */
export function stepsAround(rows: readonly Step[], id: string): ThingSteps | null {
  const at = rows.findIndex((r) => r.id === id);
  if (at < 0) return null;
  return {
    position: at + 1,
    total: rows.length,
    previous: rows[at - 1] ?? null,
    next: rows[at + 1] ?? null,
  };
}

/**
 * The step a key press asks for: `[` previous, `]` next; null for anything else. On German, French,
 * Italian and Spanish keyboards `[` and `]` are typed with Option (altKey) or AltGr (ctrlKey and
 * altKey together), so those still count; Cmd, or Ctrl on its own, leaves the key to the browser.
 */
export function stepKeyOf(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'target'>,
): 'previous' | 'next' | null {
  const altGr = e.ctrlKey && e.altKey;
  if (e.metaKey || (e.ctrlKey && !altGr) || isOwnedElsewhere(e.target)) return null;
  return e.key === '[' ? 'previous' : e.key === ']' ? 'next' : null;
}

type Parent = { kind: 'place' | 'container'; id: string };

async function siblings(parent: Parent): Promise<Step[]> {
  const rows: Step[] = [];
  let cursor: string | undefined;
  do {
    const more = cursor ? { cursor } : {};
    const page =
      parent.kind === 'place'
        ? (await inventoryApi.placeContents(parent.id, { limit: PAGE, ...more })).things
        : await inventoryApi.things({ containerId: parent.id, limit: PAGE, ...more });
    for (const r of page.items) rows.push({ id: r.id, address: addressOf(r) });
    cursor = page.next_cursor ?? undefined;
  } while (cursor && rows.length < MOST);
  // Cut short, the count and the last Next would be wrong: show no buttons rather than wrong ones.
  return cursor ? [] : rows;
}

/** The thing's place in its place's or container's list, once loaded. */
export function useThingSteps(thing: ThingView): ThingSteps | null {
  const at = thing.path.at(-1);
  const parent: Parent | null = at ? { kind: at.kind, id: at.id } : null;
  const query = useQuery({
    // Under `things`, so every thing write (a move, a rename, the Trash) reads it again.
    queryKey: ['things', 'steps', parent?.kind ?? '', parent?.id ?? ''],
    queryFn: () => siblings(parent as Parent),
    enabled: !!parent,
  });
  if (!query.data) return null;
  const steps = stepsAround(query.data, thing.id);
  return steps && steps.total > 1 ? steps : null;
}

/** Calls `go` for `[` and `]` pressed on the page, while `enabled`. */
export function useStepKeys(go: (to: 'previous' | 'next') => void, enabled: boolean): void {
  const ref = useRef(go);
  ref.current = go;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const to = stepKeyOf(e);
      if (!to) return;
      e.preventDefault();
      ref.current(to);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
