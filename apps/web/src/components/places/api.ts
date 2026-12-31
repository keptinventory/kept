/**
 * The place operations of D160 and the moves of D45 as fetchers and hooks, for the browse
 * screens (task 25). The shared fetchers live in api/inventory/queries.ts; the few it lacks are
 * here, beside the screens that use them, so parallel web tasks never edit the same file.
 *
 * Every write invalidates places, things and home: a move or a trash changes counts, paths and
 * the Unplaced number on Home at once, and the lists are cheap to refetch.
 */
import { siblingOrder } from '@kept/shared';
import {
  type QueryClient,
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api, ifMatch, written } from '@/api/client';
import { inventoryPaths as p } from '@/api/inventory/paths';
import {
  type ContentsParams,
  inventoryApi,
  inventoryKeys as k,
  nextCursor,
  ownQueries,
} from '@/api/inventory/queries';
import type {
  BoxNode,
  ConvertChildrenBody,
  ConvertChildrenResult,
  ConvertToContainerBody,
  ConvertToContainerResult,
  EmptyIntoBody,
  LabelResult,
  MergePlaceBody,
  MoveResult,
  PlaceNode,
  PlaceView,
  ReorderBody,
  ReorderResult,
  ThingListParams,
  ThingRow,
} from '@/api/inventory/types';
import { keys, useAllLocations } from '@/api/queries';
import type { LocationKind, Role } from '@/api/types';
import { useDebounced } from '@/lib/use-debounced';

export const placeApi = {
  /**
   * Merge `id` into `targetId` (owners and admins). The server checks both versions: If-Match is
   * the target's (read fresh here, since the picker only has its id), `sourceRowVersion` the
   * version of the place the person is looking at (T25 decision 5).
   */
  mergeInto: async (id: string, targetId: string, sourceRowVersion: number) => {
    const target = await inventoryApi.place(targetId);
    const body: MergePlaceBody = { targetId, sourceRowVersion };
    return api.post<PlaceView>(p.placeMergeInto(id), body, ifMatch(target.rowVersion));
  },
  convertToContainer: (id: string, rowVersion: number, body: ConvertToContainerBody = {}) =>
    api.post<ConvertToContainerResult>(p.placeConvertToContainer(id), body, ifMatch(rowVersion)),
  /** Places inside `id` as boxes, one row each; `auditEvents` are what one Undo reverses. */
  convertChildren: (id: string, body: ConvertChildrenBody) =>
    written.post<ConvertChildrenResult>(p.placeConvertChildren(id), body),
  /** One of its places a step up or down, or onto another's position, while `id` is in Custom
   * order. */
  reorder: (id: string, body: ReorderBody) => api.post<ReorderResult>(p.placeReorder(id), body),
  /** #694: a floor at the top of the location a step up or down, or onto another floor's. */
  reorderFloors: (locationId: string, body: ReorderBody) =>
    api.post<ReorderResult>(p.floorReorder(locationId), body),
  label: (id: string) => api.post<LabelResult>(p.placeLabel(id)),
  /**
   * #435: the photos named go first, in that order, the others after them as they were; the
   * first is the place's cover ("Make cover" names one). With `expected`, the order the caller saw
   * (the first 50), a 409 when the order no longer starts with it. As a thing's (#503).
   */
  photoOrder: (id: string, order: readonly string[], expected?: readonly string[]) =>
    api.put<{ order: string[] }>(p.placePhotoOrder(id), expected ? { order, expected } : { order }),
  emptyInto: (thingId: string, body: EmptyIntoBody) =>
    api.post<MoveResult>(p.thingEmptyInto(thingId), body),
};

/**
 * After any place or move write: everything that shows places, things or their counts.
 * `gone` is a place the write ended (merged, trashed, turned into a box): its own queries go stale
 * without a refetch (`ownQueries`), so the page can move on at once.
 */
export function invalidateBrowse(
  qc: QueryClient,
  { gone }: { gone?: string } = {},
): Promise<unknown> {
  const own = gone ? ownQueries(gone) : () => false;
  return Promise.all([
    qc.invalidateQueries({ queryKey: k.places.all, predicate: (q) => !own(q) }),
    qc.invalidateQueries({ queryKey: k.things.all, predicate: (q) => !own(q) }),
    ...(gone ? [qc.invalidateQueries({ predicate: own, refetchType: 'none' })] : []),
    qc.invalidateQueries({ queryKey: k.home }),
    qc.invalidateQueries({ queryKey: keys.locations }),
    // How many things each type and tag has, read again where it shows next (#865).
    qc.invalidateQueries({ queryKey: k.types.all, refetchType: 'none' }),
    qc.invalidateQueries({ queryKey: k.registry.all('tags'), refetchType: 'none' }),
  ]);
}

export function useInvalidateBrowse() {
  const qc = useQueryClient();
  return (opts?: { gone?: string }) => invalidateBrowse(qc, opts);
}

/**
 * A place's contents (`usePlaceContents` with an on/off switch, so a list that shows either a
 * place or a container can call both hooks unconditionally). Same query keys.
 */
export const useContentsQuery = (id: string, params: ContentsParams, enabled: boolean) =>
  useInfiniteQuery({
    queryKey: k.places.contents(id, params),
    queryFn: ({ pageParam }) =>
      inventoryApi.placeContents(id, { ...params, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.things.next_cursor ?? undefined,
    enabled,
  });

/** `useThings` with an on/off switch. Same query keys. */
export const useThingsQuery = (params: ThingListParams, enabled: boolean) =>
  useInfiniteQuery({
    queryKey: k.things.list(params),
    queryFn: ({ pageParam }) =>
      inventoryApi.things({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursor,
    enabled,
  });

/** One location's place tree (flat; `parentId` makes the tree). */
export const usePlaceTree = (locationId: string) =>
  useQuery({
    queryKey: k.places.tree(locationId),
    queryFn: () => inventoryApi.places(locationId),
    enabled: !!locationId,
  });

export type LocationTree = {
  location: { id: string; name: string; kind: LocationKind; role: Role };
  places: PlaceNode[];
  boxes: BoxNode[];
};

/**
 * The place trees of every location the caller can see (the move picker's search, D45). One
 * request per location; a household has a handful.
 */
export function useAllPlaceTrees(also: readonly string[] = []): {
  trees: LocationTree[];
  isPending: boolean;
} {
  const locations = useAllLocations();
  // A hidden Personal only when the caller names it (a thing already in it, moving).
  const list = (locations.data ?? []).filter((l) => !l.hidden || also.includes(l.id));
  const results = useQueries({
    queries: list.map((l) => ({
      queryKey: k.places.tree(l.id),
      queryFn: () => inventoryApi.places(l.id),
    })),
  });
  return {
    isPending: locations.isPending || results.some((r) => r.isPending),
    trees: list.flatMap((l, i) => {
      const data = results[i]?.data;
      return data
        ? [
            {
              location: { id: l.id, name: l.name, kind: l.kind, role: l.role },
              places: data.places,
              boxes: data.boxes ?? [],
            },
          ]
        : [];
    }),
  };
}

/** Containers a picker reads at most in a location: 10 pages of 200. Any past them are found by
 * name on the server (`useBoxSearch`). */
export const MAX_CONTAINER_PAGES = 10;

/**
 * Every container of these locations, boxes inside other boxes included, by location id. The place
 * tree's `boxes` stop at 50 a place and leave out nested ones, so a picker reads these instead. A
 * location still loading, or whose read failed, is missing from the map. `cut` names the locations
 * with more than MAX_CONTAINER_PAGES holds.
 */
export function useAllContainers(
  locationIds: readonly string[],
  enabled: boolean,
): { byLocation: ReadonlyMap<string, ThingRow[]>; cut: readonly string[]; isPending: boolean } {
  const ids = enabled ? locationIds : [];
  const results = useQueries({
    queries: ids.map((locationId) => ({
      queryKey: [...k.things.all, 'containers', locationId],
      queryFn: async () => {
        const rows: ThingRow[] = [];
        let cursor: string | undefined;
        for (let page = 0; page < MAX_CONTAINER_PAGES; page++) {
          const got = await inventoryApi.things({
            locationId,
            container: 1,
            limit: 200,
            ...(cursor ? { cursor } : {}),
          });
          rows.push(...got.items);
          cursor = nextCursor(got);
          if (!cursor) break;
        }
        return { rows, cut: !!cursor };
      },
    })),
  });
  return {
    isPending: results.some((r) => r.isPending),
    cut: ids.filter((_, i) => results[i]?.data?.cut),
    byLocation: new Map(
      ids.flatMap((id, i) => {
        const rows = results[i]?.data?.rows;
        return rows ? [[id, rows] as const] : [];
      }),
    ),
  };
}

const NO_ROWS: ThingRow[] = [];

/**
 * The boxes matching what is typed, asked of the server, for the locations a picker couldn't read
 * whole (`cut`). Asks nothing when there are none, or nothing is typed.
 */
export function useBoxSearch(
  cut: readonly string[],
  text: string,
): { rows: ThingRow[]; isPending: boolean; error: unknown } {
  const typed = text.trim().slice(0, 200);
  const q = useDebounced(typed, 200);
  const found = useQuery({
    queryKey: [...k.things.all, 'containers', 'search', [...cut], q],
    queryFn: () => inventoryApi.things({ locationId: [...cut], container: 1, q, limit: 200 }),
    enabled: cut.length > 0 && q !== '',
  });
  if (!cut.length || !typed) return { rows: NO_ROWS, isPending: false, error: null };
  return {
    rows: found.data?.items ?? NO_ROWS,
    isPending: q !== typed || found.isPending,
    error: found.error,
  };
}

/** Children by parent id, sorted the way the server sorts (floors in their order, then A to Z;
 * a parent in Custom order by its own order). */
export function childrenOf<P extends PlaceNode>(places: P[]): Map<string | null, P[]> {
  const out = new Map<string | null, P[]>();
  const orderOf = new Map(places.map((pl) => [pl.id, pl.childOrder]));
  for (const pl of places) {
    const list = out.get(pl.parentId) ?? [];
    list.push(pl);
    out.set(pl.parentId, list);
  }
  for (const [parent, list] of out) list.sort(siblingOrder(parent ? orderOf.get(parent) : 'name'));
  return out;
}

/** `id` and every place under it (a place can't move into its own subtree). */
export function subtreeOf(places: PlaceNode[], id: string): Set<string> {
  const kids = childrenOf(places);
  const out = new Set<string>([id]);
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop() as string;
    for (const c of kids.get(cur) ?? [])
      if (!out.has(c.id)) {
        out.add(c.id);
        stack.push(c.id);
      }
  }
  return out;
}

/** The names from the root down to `id`, for a picker row ("Office › Desk drawer"). `nameOf` is
 * `usePlaceName`'s, so the Unplaced area is in the reader's language. */
export function pathNames(
  places: PlaceNode[],
  id: string,
  nameOf: (place: PlaceNode) => string,
): string[] {
  const byId = new Map(places.map((pl) => [pl.id, pl]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (let cur = byId.get(id); cur && !seen.has(cur.id); cur = byId.get(cur.parentId ?? '')) {
    seen.add(cur.id);
    out.unshift(nameOf(cur));
  }
  return out;
}

// ----- recent places (the picker's first group, D45) ---------------------------------------

const RECENT_KEY = 'kept.recentPlaces';
const RECENT_MAX = 5;

/** Place ids this viewer last moved things into, newest first. A per-device convenience. */
export function recentPlaceIds(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberPlace(id: string): void {
  try {
    const next = [id, ...recentPlaceIds().filter((x) => x !== id)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // No storage: the picker simply has no recent group.
  }
}
