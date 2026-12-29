import {
  can,
  compartmentOf,
  FLOOR_PLAN_STATUSES,
  gridOf,
  MAP_ROOM_KINDS,
  MAP_SURFACES,
  PLACE_LAYOUT_KINDS,
  parseCell,
  parseRack,
  parseRackPosition,
  RACK_FACES,
  RACK_MOUNTS,
  RACK_NUMBERINGS,
  readSize,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import type { Tx } from '../db/scope.js';
import { notFound } from '../http/errors.js';
import { locationModuleSet } from '../http/modules.js';
import { labelPrintedSql, shownCodeSql } from '../labels/printed-sql.js';
import { requireMembership } from '../locations/access.js';
import { placeOrderSql, thingNameSql } from '../places/order.js';
import { BoxSchema } from '../places/sizes.js';
import { layoutOf as furnitureLayout } from '../templates/furniture-view.js';
import { typeKeySql } from '../types/graph.js';

// GET /api/v1/locations/:id/map (1.x, D237): everything the location map draws and its card and
// list show, in one read under the caller's row-level security.
//
// - Levels are the location's top-level places of the built-in `floor` kind, in the tree's order
//   (the first is the ground). Rooms on no floor share one level of their own (`id: null`), the
//   first, which is the only one when the location has no floors.
// - Rooms are the places directly on a floor or at the top of the tree (not floors, not the
//   Unplaced area), whatever their kind: a location that has no "room" places still draws.
// - Nodes stand in rooms: every place directly in a room, every container directly in a room,
//   and anything someone put on the map (a row in map_nodes) whose room is known.
// - Things: every live thing in use that is in a room, with the nearest node or room above it
//   (`parentId`), up to THING_CAP (the rest are counted in `more`).
// - Attention: low stock (Consumables on), lent out (Lending on) and due soon (the agenda's
//   overdue, due and expiring items, each paused with its module by the view itself).
// A room or node with no layout row comes back with `layout: null`; the web lays it out.
// - Compartments (#238, 1.14.4): a node that is furniture made from a place template carries its
//   grid as it stands and its compartments (where each sits, its number and short ID), so the map
//   draws them in its shape and a compartment can be picked; a thing in one names it
//   (`compartmentId`).

export const THING_CAP = 5000;
const ATTENTION_CAP = 1000;

const RoomLayout = z.object({
  x: z.number().int(),
  z: z.number().int(),
  w: z.number().int(),
  d: z.number().int(),
  kind: z.enum(MAP_ROOM_KINDS),
  surface: z.enum(MAP_SURFACES),
});

const NodeLayout = z.object({
  x: z.number().int(),
  z: z.number().int(),
  rot: z.number().int(),
  model: z.string().nullable(),
  hostId: z.uuid().nullable(),
  /** A thing on a wall (#138): how high its middle hangs, in centimetres; null when it stands. */
  height: z.number().int().nullable(),
  /** Kept put it here by itself (a room photo's accepted thing): the next arrange shows it to
   * nudge, and saving that arrange makes it the person's. */
  placedByKept: z.boolean(),
});

export const MapViewSchema = z.object({
  locationId: z.uuid(),
  canArrange: z.boolean(),
  /** When the layout was last arranged (the arrange session's stamp), or null. A PUT sends it
   * back, so two people arranging at once can't overwrite each other unseen. */
  version: z.string().nullable(),
  /** 1.14.3 (D266): floor plans being read or waiting for review, newest first (members and up;
   * row-level security hides them from everyone else). */
  openPlans: z.array(z.object({ id: z.uuid(), status: z.enum(FLOOR_PLAN_STATUSES) })),
  levels: z.array(z.object({ id: z.uuid().nullable(), name: z.string().nullable() })),
  rooms: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      shortCode: z.string().nullable(),
      labelPrinted: z.boolean(),
      levelId: z.uuid().nullable(),
      kindKey: z.string(),
      layout: RoomLayout.nullable(),
    }),
  ),
  nodes: z.array(
    z.object({
      id: z.uuid(),
      subject: z.enum(['place', 'thing']),
      name: z.string(),
      shortCode: z.string().nullable(),
      labelPrinted: z.boolean(),
      roomId: z.uuid(),
      parentId: z.uuid(),
      kindKey: z.string().nullable(),
      typeKey: z.string().nullable(),
      isContainer: z.boolean(),
      quantity: z.number(),
      layout: NodeLayout.nullable(),
      /** Furniture's grid as it stands and its layout's kind (#238), or null. */
      grid: z
        .object({
          columns: z.number().int(),
          rows: z.number().int(),
          kind: z.enum(PLACE_LAYOUT_KINDS),
        })
        .nullable(),
      compartments: z.array(
        z.object({
          id: z.uuid(),
          name: z.string(),
          shortCode: z.string().nullable(),
          labelPrinted: z.boolean(),
          n: z.number().int(),
          row: z.number().int(),
          col: z.number().int(),
          rows: z.number().int(),
          cols: z.number().int(),
        }),
      ),
      /** A rack (#373): its units and numbering, and the gear mounted in it (where each is, from
       * the bottom), so the map draws each piece at its unit and a tap picks it; null otherwise. */
      rack: z
        .object({
          units: z.number().int(),
          numbering: z.enum(RACK_NUMBERINGS),
          mount: z.enum(RACK_MOUNTS),
          gear: z.array(
            z.object({
              id: z.uuid(),
              name: z.string(),
              u: z.number(),
              units: z.number(),
              face: z.enum(RACK_FACES),
              full: z.boolean(),
            }),
          ),
        })
        .nullable(),
      /** A thing's real outside (#484), whole millimetres, so the map draws it at its size; null
       * for a place and a thing with none. */
      size: BoxSchema.nullable(),
    }),
  ),
  things: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      shortCode: z.string().nullable(),
      labelPrinted: z.boolean(),
      quantity: z.number(),
      parentId: z.uuid(),
      /** Its built-in type, its own or its nearest built-in parent's (D249: its shape). */
      typeKey: z.string().nullable(),
      /** A custom type's own name ("Television"); null for built-in types. */
      typeName: z.string().nullable(),
      isContainer: z.boolean(),
      /** The furniture's compartment it is in (#238), when its node is furniture. */
      compartmentId: z.uuid().nullable(),
    }),
  ),
  /** Things in rooms past THING_CAP, not in `things`. */
  more: z.number().int(),
  attention: z.array(
    z.object({
      subjectId: z.uuid(),
      kind: z.enum(['low', 'lent', 'due']),
      title: z.string().nullable(),
      sourceType: z.string().nullable(),
      state: z.string().nullable(),
      dueOn: z.string().nullable(),
      person: z.string().nullable(),
      quantity: z.number().nullable(),
      min: z.number().nullable(),
    }),
  ),
});
export type MapView = z.infer<typeof MapViewSchema>;

type PlaceRow = {
  id: string;
  parent_id: string | null;
  name: string;
  kind_key: string;
  is_unplaced: boolean;
  short_code: string | null;
  label_printed: boolean;
  /** Furniture's layout and a compartment's cell (#238). */
  layout?: unknown;
  cell?: unknown;
};

export type MapThingRow = ThingRow;

type ThingRow = {
  id: string;
  name: string | null;
  place_id: string | null;
  container_id: string | null;
  quantity: string;
  type_key: string | null;
  type_name: string | null;
  is_container: boolean;
  short_code: string | null;
  label_printed: boolean;
  on_map: boolean;
  /** Gear in a rack (#373): its height in units and its position. */
  rack_units?: number | null;
  rack_at?: unknown;
  /** Its real size (#484). */
  size?: unknown;
};

export type NodeRow = {
  id: string;
  place_id: string | null;
  thing_id: string | null;
  x: number;
  z: number;
  w: number | null;
  d: number | null;
  rot: number;
  model: string | null;
  room_kind: (typeof MAP_ROOM_KINDS)[number] | null;
  surface: (typeof MAP_SURFACES)[number] | null;
  host_id: string | null;
  height: number | null;
  /** Put there by Kept (a room photo's accepted thing), not by someone arranging. */
  placed_by_kept: boolean;
  created_at: Date;
};

export const NODE_COLUMNS =
  'id, place_id, thing_id, x_cm AS x, z_cm AS z, w_cm AS w, d_cm AS d, rot, model, room_kind, surface, host_id, height_cm AS height, placed_by_kept, created_at';

/** The layout's version: the newest row's stamp (an arrange session writes all its rows at once).
 * A row Kept placed by itself isn't an arrangement: it never moves the version, so nobody
 * arranging at the time is told someone else arranged (service.ts keeps such rows through a save
 * that didn't know them). */
export function versionOf(
  rows: readonly (Pick<NodeRow, 'created_at'> & { placed_by_kept?: boolean })[],
): string | null {
  let newest: Date | null = null;
  for (const r of rows) {
    if (r.placed_by_kept) continue;
    if (!newest || r.created_at > newest) newest = r.created_at;
  }
  return newest ? newest.toISOString() : null;
}

/** The place tree's map roles: floors, rooms, and which room each place is in. */
export type MapTree = {
  floors: string[];
  /** room id → its level (a floor's id, or null for rooms on no floor). */
  rooms: Map<string, string | null>;
  places: Map<string, PlaceRow>;
  /** The room a place is in (itself for a room), or null (a floor, the Unplaced area). */
  roomOfPlace: (id: string) => string | null;
};

export function mapTree(rows: readonly PlaceRow[]): MapTree {
  const places = new Map(rows.map((p) => [p.id, p]));
  const isFloor = (p: PlaceRow) => p.kind_key === 'floor' && p.parent_id === null && !p.is_unplaced;
  const floors = rows.filter(isFloor).map((p) => p.id);
  const floorSet = new Set(floors);
  const rooms = new Map<string, string | null>();
  for (const p of rows) {
    if (p.is_unplaced || floorSet.has(p.id)) continue;
    if (p.parent_id === null) rooms.set(p.id, null);
    else if (floorSet.has(p.parent_id)) rooms.set(p.id, p.parent_id);
  }
  const memo = new Map<string, string | null>();
  const roomOfPlace = (id: string): string | null => {
    if (memo.has(id)) return memo.get(id) ?? null;
    const seen = new Set<string>();
    let cur: string | null = id;
    let found: string | null = null;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      if (rooms.has(cur)) {
        found = cur;
        break;
      }
      cur = places.get(cur)?.parent_id ?? null;
    }
    memo.set(id, found);
    return found;
  };
  return { floors, rooms, places, roomOfPlace };
}

export async function placeRows(client: pg.ClientBase, locationId: string): Promise<PlaceRow[]> {
  const { rows } = await client.query<PlaceRow>(
    `SELECT p.id, p.parent_id, p.name, p.kind_key, p.is_unplaced, p.layout, p.cell,
            ${shownCodeSql('place_id', 'p.id')} AS short_code,
            ${labelPrintedSql('place_id', 'p.id')} AS label_printed
       FROM public.places p
      WHERE p.location_id = $1 AND p.deleted_at IS NULL
      ORDER BY ${placeOrderSql('p')}`,
    [locationId],
  );
  return rows;
}

/** The location's live things in use, the ones on the map and the containers first. */
export async function thingRows(client: pg.ClientBase, locationId: string): Promise<ThingRow[]> {
  const { rows } = await client.query<ThingRow>(
    `SELECT t.id, t.name, t.place_id, t.container_id, t.quantity::text AS quantity,
            coalesce(${typeKeySql('ty')},
                     (SELECT ${typeKeySql('pt')} FROM public.types pt WHERE pt.id = ty.parent_id))
              AS type_key,
            CASE WHEN ty.builtin_key IS NULL THEN ty.name END AS type_name,
            (coalesce('container' = ANY (kept.type_capabilities(t.type_id)), false)
              OR EXISTS (SELECT 1 FROM public.things c
                          WHERE c.container_id = t.id AND c.deleted_at IS NULL)) AS is_container,
            ${shownCodeSql('thing_id', 't.id')} AS short_code,
            ${labelPrintedSql('thing_id', 't.id')} AS label_printed,
            EXISTS (SELECT 1 FROM public.map_nodes n WHERE n.thing_id = t.id) AS on_map,
            t.rack_units::float8 AS rack_units, t.rack_at, t.size
       FROM public.things t
       LEFT JOIN public.types ty ON ty.id = t.type_id
      WHERE t.location_id = $1 AND t.deleted_at IS NULL AND t.lifecycle = 'in_use'
        AND t.review_state <> 'draft'
      ORDER BY on_map DESC, is_container DESC, ${thingNameSql('t')}, t.id`,
    [locationId],
  );
  return rows;
}

export async function nodeRows(client: pg.ClientBase, locationId: string): Promise<NodeRow[]> {
  const { rows } = await client.query<NodeRow>(
    `SELECT ${NODE_COLUMNS} FROM public.map_nodes WHERE location_id = $1 ORDER BY id`,
    [locationId],
  );
  return rows;
}

export async function attentionOf(
  tx: Tx,
  client: pg.ClientBase,
  locationId: string,
): Promise<MapView['attention']> {
  const modules = (await locationModuleSet(tx, locationId)) ?? new Set();
  const out: MapView['attention'] = [];
  const blank = {
    title: null,
    sourceType: null,
    state: null,
    dueOn: null,
    person: null,
    quantity: null,
    min: null,
  };
  if (modules.has('consumables')) {
    const { rows } = await client.query<{ thing_id: string; quantity: string; min: string }>(
      `SELECT r.thing_id, trim_scale(t.quantity)::text AS quantity,
              trim_scale(r.min_quantity)::text AS min
         FROM public.stock_rules r JOIN public.things t ON t.id = r.thing_id
        WHERE t.location_id = $1 AND t.deleted_at IS NULL AND t.lifecycle = 'in_use'
          AND t.review_state <> 'draft' AND t.quantity < r.min_quantity
        ORDER BY r.thing_id LIMIT ${ATTENTION_CAP}`,
      [locationId],
    );
    for (const r of rows) {
      out.push({
        ...blank,
        subjectId: r.thing_id,
        kind: 'low',
        quantity: Number(r.quantity),
        min: Number(r.min),
      });
    }
  }
  if (modules.has('lending')) {
    const { rows } = await client.query<{
      thing_id: string;
      due_on: string | null;
      person: string | null;
    }>(
      `SELECT o.thing_id, o.due_on::text AS due_on, pe.display_name AS person
         FROM public.loans o
         LEFT JOIN public.people pe ON pe.id = o.person_id
        WHERE o.location_id = $1 AND o.returned_at IS NULL AND o.direction = 'out'
        ORDER BY o.thing_id LIMIT ${ATTENTION_CAP}`,
      [locationId],
    );
    for (const r of rows) {
      out.push({
        ...blank,
        subjectId: r.thing_id,
        kind: 'lent',
        dueOn: r.due_on,
        person: r.person,
      });
    }
  }
  const { rows: due } = await client.query<{
    subject_id: string;
    source_type: string;
    state: string;
    due_on: string | null;
    title: string | null;
  }>(
    `SELECT coalesce(a.thing_id, a.place_id) AS subject_id, a.source_type, a.state,
            a.due_on::text AS due_on, a.title
       FROM public.agenda_items a
      WHERE a.location_id = $1 AND a.state IN ('overdue', 'due', 'expiring')
        AND a.source_type NOT IN ('stock', 'loan')
        AND coalesce(a.thing_id, a.place_id) IS NOT NULL
      ORDER BY a.due_on NULLS LAST, subject_id LIMIT ${ATTENTION_CAP}`,
    [locationId],
  );
  for (const r of due) {
    out.push({
      ...blank,
      subjectId: r.subject_id,
      kind: 'due',
      title: r.title,
      sourceType: r.source_type,
      state: r.state,
      dueOn: r.due_on,
    });
  }
  return out;
}

/** The whole map of a location the caller can see (404 otherwise). */
export async function mapView(tx: Tx, client: pg.ClientBase, locationId: string): Promise<MapView> {
  const me = await requireMembership(client, locationId);
  const { rows: loc } = await client.query<{ id: string }>(
    'SELECT id FROM public.locations WHERE id = $1 AND deleted_at IS NULL',
    [locationId],
  );
  if (!loc[0]) throw notFound();
  const placeList = await placeRows(client, locationId);
  const tree = mapTree(placeList);
  const nodes = await nodeRows(client, locationId);
  const things = await thingRows(client, locationId);
  const thingById = new Map(things.map((t) => [t.id, t]));
  const layoutOf = new Map<string, NodeRow>();
  for (const n of nodes) layoutOf.set((n.place_id ?? n.thing_id) as string, n);

  // The room a thing is in: up its containers to a place, then up the tree.
  const roomMemo = new Map<string, string | null>();
  const roomOfThing = (id: string): string | null => {
    if (roomMemo.has(id)) return roomMemo.get(id) ?? null;
    const seen = new Set<string>();
    let cur = thingById.get(id);
    let room: string | null = null;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.place_id) {
        room = tree.roomOfPlace(cur.place_id);
        break;
      }
      cur = cur.container_id ? thingById.get(cur.container_id) : undefined;
    }
    roomMemo.set(id, room);
    return room;
  };

  // Which places and things are nodes.
  const nodeIds = new Set<string>();
  for (const p of placeList) {
    if (tree.rooms.has(p.id) || p.is_unplaced || !p.parent_id) continue;
    if (tree.rooms.has(p.parent_id) || (layoutOf.has(p.id) && tree.roomOfPlace(p.id))) {
      nodeIds.add(p.id);
    }
  }
  for (const t of things) {
    const direct = t.place_id !== null && tree.rooms.has(t.place_id) && t.is_container;
    if (direct || (layoutOf.has(t.id) && roomOfThing(t.id))) nodeIds.add(t.id);
  }
  const isNodeOrRoom = (id: string) => nodeIds.has(id) || tree.rooms.has(id);

  /** The nearest node or room above a place or thing (never itself). */
  const parentOf = (subject: 'place' | 'thing', id: string): string | null => {
    const seen = new Set<string>([id]);
    let kind = subject;
    let cur: string | null = id;
    for (;;) {
      let next: string | null;
      if (kind === 'thing') {
        const t = thingById.get(cur as string);
        if (!t) return null;
        next = t.container_id ?? t.place_id;
        kind = t.container_id ? 'thing' : 'place';
      } else {
        next = tree.places.get(cur as string)?.parent_id ?? null;
      }
      if (!next || seen.has(next)) return null;
      if (isNodeOrRoom(next)) return next;
      seen.add(next);
      cur = next;
    }
  };

  const roomLayout = (id: string) => {
    const n = layoutOf.get(id);
    return n && n.w !== null && n.d !== null
      ? {
          x: n.x,
          z: n.z,
          w: n.w,
          d: n.d,
          kind: n.room_kind ?? 'room',
          surface: n.surface ?? ('wood' as const),
        }
      : null;
  };
  const nodeLayout = (id: string) => {
    const n = layoutOf.get(id);
    return n && n.w === null
      ? {
          x: n.x,
          z: n.z,
          rot: n.rot,
          model: n.model,
          hostId: n.host_id,
          height: n.height,
          placedByKept: n.placed_by_kept,
        }
      : null;
  };

  const levels: MapView['levels'] = [];
  const roomList = [...tree.rooms.entries()];
  if (roomList.some(([, level]) => level === null) || tree.floors.length === 0) {
    levels.push({ id: null, name: null });
  }
  for (const f of tree.floors) levels.push({ id: f, name: tree.places.get(f)?.name ?? null });

  // #238: furniture's compartments, and the compartment a place is in (a thing's).
  const childrenOf = new Map<string, PlaceRow[]>();
  for (const p of placeList) {
    if (p.parent_id) childrenOf.set(p.parent_id, [...(childrenOf.get(p.parent_id) ?? []), p]);
  }
  const furniture = new Map<string, Pick<MapView['nodes'][number], 'grid' | 'compartments'>>();
  for (const p of placeList) {
    if (!nodeIds.has(p.id) || !p.layout) continue;
    const layout = furnitureLayout(p.layout);
    if (!layout) continue;
    const grid = gridOf(layout);
    const compartments: MapView['nodes'][number]['compartments'] = [];
    for (const k of childrenOf.get(p.id) ?? []) {
      const cell = parseCell(k.cell);
      if (!cell) continue;
      const c = compartmentOf({ id: k.id, name: k.name, cell }, grid, [], []);
      compartments.push({
        id: k.id,
        name: k.name,
        shortCode: k.short_code,
        labelPrinted: k.label_printed === true,
        n: c.n,
        row: c.row,
        col: c.col,
        rows: c.rows,
        cols: c.cols,
      });
    }
    furniture.set(p.id, {
      grid: { ...grid, kind: layout.kind },
      compartments: compartments.sort((a, b) => a.n - b.n),
    });
  }
  const compartmentMemo = new Map<string, string | null>();
  const compartmentOfPlace = (id: string): string | null => {
    if (compartmentMemo.has(id)) return compartmentMemo.get(id) ?? null;
    const seen = new Set<string>();
    let cur: string | null = id;
    let found: string | null = null;
    while (cur && !seen.has(cur) && !isNodeOrRoom(cur)) {
      seen.add(cur);
      const p = tree.places.get(cur);
      if (!p) break;
      if (p.parent_id && furniture.has(p.parent_id) && p.cell) {
        found = p.id;
        break;
      }
      cur = p.parent_id;
    }
    compartmentMemo.set(id, found);
    return found;
  };
  const placeOfThing = (id: string): string | null => {
    const seen = new Set<string>();
    let cur = thingById.get(id);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.place_id) return cur.place_id;
      cur = cur.container_id ? thingById.get(cur.container_id) : undefined;
    }
    return null;
  };
  // #373: a rack's gear, each at its unit.
  const racks = new Map<string, NonNullable<MapView['nodes'][number]['rack']>>();
  for (const p of placeList) {
    if (!nodeIds.has(p.id) || !p.layout) continue;
    const rack = parseRack(p.layout);
    if (rack)
      racks.set(p.id, {
        units: rack.units,
        numbering: rack.numbering,
        mount: rack.mount,
        gear: [],
      });
  }
  for (const t of things) {
    const rack = t.place_id && !t.container_id ? racks.get(t.place_id) : undefined;
    const at = rack ? parseRackPosition(t.rack_at) : null;
    const units = t.rack_units ?? 1;
    if (!rack || !at || at.rackId !== t.place_id || units === 0) continue;
    rack.gear.push({ id: t.id, name: t.name ?? '', u: at.u, units, face: at.face, full: at.full });
  }
  const noFurniture = { grid: null, compartments: [] };

  const outNodes: MapView['nodes'] = [];
  for (const p of placeList) {
    if (!nodeIds.has(p.id)) continue;
    const roomId = tree.roomOfPlace(p.id);
    const parentId = parentOf('place', p.id);
    if (!roomId || !parentId) continue;
    outNodes.push({
      id: p.id,
      subject: 'place',
      name: p.name,
      shortCode: p.short_code,
      labelPrinted: p.label_printed === true,
      roomId,
      parentId,
      kindKey: p.kind_key,
      typeKey: null,
      isContainer: false,
      quantity: 1,
      layout: nodeLayout(p.id),
      ...(furniture.get(p.id) ?? noFurniture),
      rack: racks.get(p.id) ?? null,
      size: null,
    });
  }
  const outThings: MapView['things'] = [];
  let more = 0;
  for (const t of things) {
    const roomId = roomOfThing(t.id);
    if (!roomId) continue;
    const parentId = parentOf('thing', t.id);
    if (!parentId) continue;
    const name = t.name ?? '';
    if (nodeIds.has(t.id)) {
      outNodes.push({
        id: t.id,
        subject: 'thing',
        name,
        shortCode: t.short_code,
        labelPrinted: t.label_printed === true,
        roomId,
        parentId,
        kindKey: null,
        typeKey: t.type_key,
        isContainer: t.is_container,
        quantity: Number(t.quantity),
        layout: nodeLayout(t.id),
        ...noFurniture,
        rack: null,
        size: readSize(t.size)?.outside ?? null,
      });
    }
    if (outThings.length >= THING_CAP) {
      more++;
      continue;
    }
    outThings.push({
      id: t.id,
      name,
      shortCode: t.short_code,
      labelPrinted: t.label_printed === true,
      quantity: Number(t.quantity),
      parentId,
      typeKey: t.type_key,
      typeName: t.type_name,
      isContainer: t.is_container,
      compartmentId: furniture.has(parentId)
        ? compartmentOfPlace(placeOfThing(t.id) ?? parentId)
        : null,
    });
  }

  return {
    locationId,
    canArrange: can(me.role, 'things.edit'),
    version: versionOf(nodes),
    openPlans: await openPlansOf(client, locationId),
    levels,
    rooms: roomList.map(([id, levelId]) => {
      const p = tree.places.get(id) as PlaceRow;
      return {
        id,
        name: p.name,
        shortCode: p.short_code,
        labelPrinted: p.label_printed === true,
        levelId,
        kindKey: p.kind_key,
        layout: roomLayout(id),
      };
    }),
    nodes: outNodes,
    things: outThings,
    more,
    attention: await attentionOf(tx, client, locationId),
  };
}

/** The location's open plans, newest first, for the map's notice (members and up: RLS). */
export async function openPlansOf(
  client: pg.ClientBase,
  locationId: string,
): Promise<{ id: string; status: (typeof FLOOR_PLAN_STATUSES)[number] }[]> {
  const { rows } = await client.query<{ id: string; status: (typeof FLOOR_PLAN_STATUSES)[number] }>(
    `SELECT id, status FROM public.floor_plans
      WHERE location_id = $1 AND status IN ('reading', 'ready', 'failed', 'off')
      ORDER BY created_at DESC, id DESC LIMIT 5`,
    [locationId],
  );
  return rows;
}
