import {
  CHILD_ORDERS,
  can,
  customSchema,
  type FieldDef,
  moveTo,
  newId,
  type Role,
} from '@kept/shared';
import type pg from 'pg';
import { z } from 'zod';
import { actorOf } from '../audit/actor.js';
import { audited } from '../audit/audited.js';
import { type FieldClass, moneyShaped, moneyShapedClasses } from '../audit/classes.js';
import type { Scope, Tx } from '../db/scope.js';
import { assertClientId, checkVersion } from '../http/conventions.js';
import { AppError, conflict, forbidden, invalid, notFound } from '../http/errors.js';
import type { JobQueue } from '../jobs/queue.js';
import { requireCan, requireMembership } from '../locations/access.js';
import { lockLayout, placeNewRoom, RoomSize } from '../map/service.js';
import { enqueueReindex } from '../search/jobs.js';
import { gateFor } from '../serialize/gates.js';
import { compartmentIdsOf } from '../templates/furniture-view.js';
import { RackBody, rackLayoutFor } from '../templates/rack-setup.js';
import {
  auditPlaceRelocations,
  auditRelocations,
  ORPHAN_RETURNING,
  type Orphan,
  type PlaceRelocation,
  relocationOf,
} from '../things/relocate.js';
import { freeStrandedCells, numberedCell, takeCells } from './compartment-cells.js';
import { freedByBatch, freedFields, freeOwnCodes, takeBackCodes } from './freed-codes.js';
import { lastAmongTopFloors, lastInCustomOrder, placeOrderSql } from './order.js';
import { allocateShortId } from './short-id.js';
import { SizeBody } from './sizes.js';
import {
  findPlace,
  kindFields,
  lastChangedBy,
  type PlaceRow,
  placeKindOf,
  type ResolvedField,
  requirePlace,
  unplacedOf,
} from './view.js';

// The writes of D160: create, edit and re-parent, trash with the contents choice (D45),
// restore (D162), delete permanently, merge, convert to a container and label (D120).
// Each runs in the request's scoped kept_app transaction (scopedWrite) and writes its own audit
// row there; the definers (merge_places, convert_place_to_container) write none. Renaming or
// re-parenting leaves the breadcrumbs and search documents under the place stale until
// kept.reindex_location() runs, so those writes enqueue the `reindex` job.

export type Ctx = {
  tx: Tx;
  client: pg.PoolClient;
  scope: Scope;
  jobs: JobQueue | null;
  requestId: string;
};

const actor = (scope: Scope) => actorOf(scope);

/** Undo for moves and edits (D150): the audit trigger allows at most 7 days from the
 * transaction's start, which is a little before now, so stay a minute inside it. */
const undoableUntil = () => new Date(Date.now() + 7 * 24 * 3600_000 - 60_000);

export const NAME = z.string().trim().min(1).max(120);
export const KIND_KEY = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
export const ICON = z.string().regex(/^(lucide|tabler|kept):[a-z0-9-]+$/);

/** Places, like the definers, serialise tree changes per location (0005, 0021). */
export async function lockTree(client: pg.ClientBase, locationId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('kept.places'), hashtext($1::text))`, [
    locationId,
  ]);
}

/** The live place `id` names as a parent or destination, in `locationId`: 404 otherwise (a place
 * elsewhere is as absent as one that doesn't exist). */
export async function requireParent(
  client: pg.ClientBase,
  locationId: string,
  id: string,
): Promise<PlaceRow> {
  const parent = await findPlace(client, id);
  if (!parent || parent.locationId !== locationId) throw notFound();
  return parent;
}

export const UNDER_UNPLACED =
  "Places can't go inside the Unplaced area; it holds things only. Choose another place.";

/** The kind a new or changed place may take. The account's archived copy of a built-in kind
 * gives way to the built-in, which is still offered (built-in templates name built-in keys). */
export async function requireKind(client: pg.ClientBase, ownerAccountId: string, key: string) {
  let kind = await placeKindOf(client, ownerAccountId, key);
  if (kind?.archivedAt) kind = await placeKindOf(client, null, key);
  if (!kind || kind.archivedAt)
    throw invalid(`Check body.kindKey: there is no place kind "${key}".`);
  return kind;
}

/** Whether `role` may merge or permanently delete places: owners and admins (merging removes the source place for good). */
function requireOwnerOrAdmin(role: Role): void {
  if (!can(role, 'things.delete-permanently')) {
    throw forbidden('Only owners and admins can do that.');
  }
}

// ---------------------------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------------------------

export const CreatePlaceBody = z.object({
  id: z.uuid().optional(),
  parentId: z.uuid().nullable().optional(),
  name: NAME,
  kindKey: KIND_KEY,
  icon: ICON.optional(),
  /** #372: a room's real size, in whole centimetres: it goes on the location's map with it, in
   * the same transaction, and the create can be undone (both together). Only for a room (a place
   * at the top of the location or on a floor). */
  map: RoomSize.optional(),
});
export type CreatePlaceBody = z.infer<typeof CreatePlaceBody>;

export async function createPlace(
  c: Ctx,
  locationId: string,
  body: CreatePlaceBody,
  /** `op`: the `create_area` sync op checked the id against its own 90-day window.
   * `undoable`: the create can be undone for 7 days (a tool's write, D124): the place
   * goes to the trash unless something was put in it or it changed since. */
  opts: { via?: 'online' | 'op'; undoable?: boolean } = {},
): Promise<PlaceRow> {
  const me = await requireMembership(c.client, locationId);
  requireCan(me.role, 'things.edit');
  const id = body.id
    ? opts.via === 'op'
      ? body.id.toLowerCase()
      : assertClientId(body.id)
    : newId();
  const { rows: loc } = await c.client.query<{ owner_account_id: string }>(
    'SELECT owner_account_id FROM public.locations WHERE id = $1',
    [locationId],
  );
  const ownerAccountId = loc[0]?.owner_account_id;
  if (!ownerAccountId) throw notFound();
  await requireKind(c.client, ownerAccountId, body.kindKey);
  const parentId = body.parentId ? body.parentId.toLowerCase() : null;
  // The map's lock before the tree's, as a floor plan's rooms take them (map/floor-plans.ts).
  if (body.map) await lockLayout(c.client, locationId);
  await lockTree(c.client, locationId);
  if (parentId) {
    const parent = await requireParent(c.client, locationId, parentId);
    if (parent.isUnplaced) throw conflict(UNDER_UNPLACED);
  }
  await c.client.query(
    // Siblings read A to Z (places/order.ts), so `sort` stays 0, except for a floor: floors
    // keep a position, and older ones hold 0, 1, 2…, so a new floor goes after its sibling floors.
    `INSERT INTO public.places (id, location_id, parent_id, name, kind_key, icon, sort, created_by)
     VALUES ($1, $2, $3, $4, $5, $6,
             CASE WHEN $5 = 'floor' THEN
               (SELECT coalesce(max(s.sort) + 1, 0) FROM public.places s
                 WHERE s.location_id = $2 AND s.parent_id IS NOT DISTINCT FROM $3::uuid
                   AND s.kind_key = 'floor' AND s.deleted_at IS NULL)
             ELSE 0 END,
             $7)`,
    [id, locationId, parentId, body.name, body.kindKey, body.icon ?? null, c.scope.userId],
  );
  await lastInCustomOrder(c.client, id);
  const created = await requirePlace(c.client, id);
  const map = body.map
    ? await placeNewRoom(c.client, locationId, id, created.name, body.map)
    : null;
  await audited(c.tx, {
    locationId,
    actor: actor(c.scope),
    action: 'place.create',
    entity: { type: 'place', id },
    after: {
      name: created.name,
      parent_id: created.parentId,
      kind_key: created.kindKey,
      icon: created.icon,
      ...(map ? { map } : {}),
    },
    requestId: c.requestId,
    ...(opts.undoable || map ? { undoableUntil: undoableUntil() } : {}),
  });
  return created;
}

// ---------------------------------------------------------------------------------------------
// Edit and re-parent
// ---------------------------------------------------------------------------------------------

export const UpdatePlaceBody = z
  .object({
    name: NAME.optional(),
    kindKey: KIND_KEY.optional(),
    icon: ICON.nullable().optional(),
    sort: z.number().int().min(0).max(1_000_000).optional(),
    /** How the places inside it are ordered: A to Z, or its own order (`sort`, places/order.ts). */
    childOrder: z.enum(CHILD_ORDERS).optional(),
    /** null: the top level of the location (T25 decision 2). */
    parentId: z.uuid().nullable().optional(),
    /** A value per field key; null clears the key. */
    custom: z.record(z.string(), z.unknown()).optional(),
    /** Its real size (#484): furniture's outside, any place's inside; null clears it. */
    size: SizeBody.optional(),
    /** #484: a rack's units, numbering, width or mount changed, or a place set up as a rack
     * (templates/rack-setup.ts). */
    rack: RackBody.optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Nothing to change');
export type UpdatePlaceBody = z.infer<typeof UpdatePlaceBody>;

const asFieldDef = (f: ResolvedField): FieldDef => ({
  key: f.key,
  kind: f.kind,
  names: { en: f.label ?? f.key, ar: f.label ?? f.key },
  ...(f.unit ? { unit: f.unit } : {}),
  ...(f.options ? { options: f.options } : {}),
  ...(f.secret ? { secret: true } : {}),
  ...(f.repeatable ? { repeatable: true } : {}),
});

/** No value at all: nothing, text of only spaces, or a list holding only those (#862). */
const isBlank = (v: unknown): boolean =>
  v === null ||
  (typeof v === 'string' && v.trim() === '') ||
  (Array.isArray(v) && v.every(isBlank));

/**
 * The place's `custom` after a patch, validated against its kind's fields (D160): only the
 * kind's live fields take values, each of its kind; a secret field is refused (its value goes
 * through the secrets route); a required field can't be cleared or left blank; and a money field,
 * or a key that holds an amount from another kind's money field, can't be written by someone the
 * money gate hides it from.
 */
function patchCustom(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
  fields: readonly ResolvedField[],
  showMoney: boolean,
): { next: Record<string, unknown>; classes: Record<string, FieldClass> } {
  const live = fields.filter((f) => f.archivedAt === null);
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const set: Record<string, unknown> = {};
  const cleared: string[] = [];
  const classes: Record<string, FieldClass> = {};
  for (const [key, value] of Object.entries(patch)) {
    const field = byKey.get(key);
    if (field?.secret) {
      throw invalid(`Check body.custom.${key}: secret fields are set through the secrets route.`);
    }
    if (field?.kind === 'money' || moneyShaped(current[key])) {
      if (!showMoney) {
        throw new AppError('module_off', 409, 'Money is hidden for you in this location.');
      }
      classes[`custom.${key}`] = 'money';
    }
    if (field?.required && field.archivedAt === null && isBlank(value)) {
      throw invalid(`Check body.custom.${key}: it is required.`);
    }
    if (value === null) {
      if (!field && !Object.hasOwn(current, key)) throw invalid(`Check body.custom.${key}.`);
      cleared.push(key);
    } else {
      set[key] = value;
    }
  }
  const parsed = customSchema(live.map(asFieldDef)).safeParse(set);
  if (!parsed.success) {
    const keys = [
      ...new Set(
        parsed.error.issues.flatMap((i) =>
          i.code === 'unrecognized_keys' ? i.keys : [String(i.path[0] ?? '')],
        ),
      ),
    ]
      .filter(Boolean)
      .map((k) => `body.custom.${k}`);
    throw invalid(keys.length ? `Check ${keys.join(', ')}.` : 'Check body.custom.');
  }
  // The parsed values: money amounts come out of customSchema in canonical form.
  const next: Record<string, unknown> = { ...current, ...(parsed.data as Record<string, unknown>) };
  for (const key of cleared) delete next[key];
  return { next, classes };
}

export async function updatePlace(
  c: Ctx,
  id: string,
  expected: number,
  body: UpdatePlaceBody,
): Promise<PlaceRow> {
  const seen = await requirePlace(c.client, id);
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.edit');
  await lockTree(c.client, seen.locationId);
  const before = await requirePlace(c.client, id, { lock: true });
  const fields = Object.keys(body).filter((k) => body[k as keyof UpdatePlaceBody] !== undefined);
  checkVersion(before, expected, fields, await lastChangedBy(c.client, id));

  const parentChanges =
    body.parentId !== undefined && (body.parentId?.toLowerCase() ?? null) !== before.parentId;
  if (body.parentId !== undefined && before.isUnplaced) {
    throw conflict('The Unplaced area stays at the top of its location.');
  }
  if (before.isUnplaced && [body.name, body.kindKey, body.icon].some((v) => v !== undefined)) {
    throw conflict('The Unplaced area keeps its name, kind and icon.');
  }
  if (parentChanges && body.parentId) {
    const parent = await requireParent(c.client, before.locationId, body.parentId.toLowerCase());
    if (parent.isUnplaced) throw conflict(UNDER_UNPLACED);
  }
  const kindKey = body.kindKey ?? before.kindKey;
  // #484: a room's or a floor's size is its rectangle on the map, not a size of its own.
  if (body.size && (kindKey === 'room' || kindKey === 'floor')) {
    throw invalid("Check body.size: a room's size is its rectangle on the map.");
  }
  const kind =
    body.kindKey !== undefined && body.kindKey !== before.kindKey
      ? await requireKind(c.client, before.ownerAccountId, body.kindKey)
      : await placeKindOf(c.client, before.ownerAccountId, kindKey);

  let custom: Record<string, unknown> | undefined;
  let classes: Record<string, FieldClass> = {};
  if (body.custom !== undefined) {
    const gate = await gateFor(c.tx, before.locationId, c.scope);
    const out = patchCustom(
      before.custom,
      body.custom,
      await kindFields(c.client, kind),
      gate.showMoney,
    );
    custom = out.next;
    classes = out.classes;
  }

  const sets: string[] = [];
  const values: unknown[] = [id];
  const put = (column: string, value: unknown, cast = '') => {
    values.push(value);
    sets.push(`${column} = $${values.length}${cast}`);
  };
  if (body.name !== undefined) put('name', body.name);
  if (body.kindKey !== undefined) put('kind_key', body.kindKey);
  if (body.icon !== undefined) put('icon', body.icon);
  if (body.sort !== undefined) put('sort', body.sort);
  if (body.childOrder !== undefined) put('child_order', body.childOrder);
  if (parentChanges) put('parent_id', body.parentId?.toLowerCase() ?? null, '::uuid');
  if (custom !== undefined) put('custom', JSON.stringify(custom), '::jsonb');
  if (body.size !== undefined) {
    put('size', body.size === null ? null : JSON.stringify(body.size), '::jsonb');
  }
  if (body.rack !== undefined) {
    put('layout', JSON.stringify(await rackLayoutFor(c.client, before, body.rack)), '::jsonb');
  }
  // A compartment moved out of its furniture leaves its cell there; Undo puts it back.
  const cell = parentChanges ? await numberedCell(c.client, id) : null;
  if (sets.length > 0) {
    await c.client.query(`UPDATE public.places SET ${sets.join(', ')} WHERE id = $1`, values);
  }
  if (parentChanges) await takeCells(c.client, [id]);
  // Moved into a place in Custom order, it goes last there: a `sort` sent in the same PATCH is
  // overridden (Move up / Move down set the position afterwards). Made a floor at the top, by its
  // kind or a move, it goes after the floors there the same way (#734).
  if (parentChanges) await lastInCustomOrder(c.client, id);
  if (parentChanges || (body.kindKey !== undefined && body.kindKey !== before.kindKey)) {
    await lastAmongTopFloors(c.client, before.locationId, [id]);
  }
  const after = await requirePlace(c.client, id);

  const image = (p: PlaceRow) => {
    const out: Record<string, unknown> = {
      name: p.name,
      kind_key: p.kindKey,
      icon: p.icon,
      sort: p.sort,
      child_order: p.childOrder,
      parent_id: p.parentId,
      size: p.size ?? null,
      layout: p.layout ?? null,
    };
    // Custom is audited per key (plan "Custom-field audit"), so an amount is classed alone.
    const keys = new Set([...Object.keys(before.custom), ...Object.keys(after.custom)]);
    for (const key of keys) out[`custom.${key}`] = p.custom[key] ?? null;
    return out;
  };
  const moveOnly = parentChanges && Object.keys(body).every((k) => k === 'parentId');
  const was = image(before);
  const now = image(after);
  await audited(c.tx, {
    locationId: before.locationId,
    actor: actor(c.scope),
    action: moveOnly ? 'place.move' : 'place.update',
    entity: { type: 'place', id },
    before: { ...was, ...(cell ? { cell } : {}) },
    after: { ...now, ...(cell ? { cell: null } : {}) },
    fieldClasses: { ...moneyShapedClasses(was, now), ...classes },
    requestId: c.requestId,
    undoableUntil: undoableUntil(),
  });
  if (parentChanges || after.name !== before.name) {
    await enqueueReindex(c.jobs, c.client, before.locationId);
  }
  return after;
}

// ---------------------------------------------------------------------------------------------
// Trash (D45, D160, D162)
// ---------------------------------------------------------------------------------------------

export const MoveTarget = z.union([
  z.strictObject({ placeId: z.uuid() }),
  z.strictObject({ containerId: z.uuid() }),
]);

export const TrashBody = z
  .object({
    contents: z.enum(['move', 'trash']).optional(),
    moveTo: MoveTarget.optional(),
    /** 1.14: trash it although it is with someone (lending/guard.ts). */
    onLoan: z.literal('confirm').optional(),
  })
  .optional();
export type TrashBody = z.infer<typeof TrashBody>;

export type TrashResult = { trashed: string[]; moved: string[]; trashBatchId: string };

/** The place and every place under it, live or not. */
async function subtreeOf(client: pg.ClientBase, placeId: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `WITH RECURSIVE sub(id) AS (
       SELECT $1::uuid
       UNION
       SELECT c.id FROM public.places c JOIN sub ON c.parent_id = sub.id
     )
     SELECT id FROM sub`,
    [placeId],
  );
  return rows.map((r) => r.id);
}

/** Every thing in those places, and inside the containers within them, however deep. */
async function thingsUnder(
  client: pg.ClientBase,
  placeIds: readonly string[],
): Promise<{ id: string; deleted: boolean }[]> {
  const { rows } = await client.query<{ id: string; deleted: boolean }>(
    `WITH RECURSIVE inside(id) AS (
       SELECT t.id FROM public.things t WHERE t.place_id = ANY ($1::uuid[])
       UNION
       SELECT t.id FROM public.things t JOIN inside i ON t.container_id = i.id
     )
     SELECT t.id, t.deleted_at IS NOT NULL AS deleted
       FROM public.things t WHERE t.id IN (SELECT id FROM inside)`,
    [placeIds],
  );
  return rows;
}

type ContentsCounts = { places: number; things: number; compartments?: number };

/**
 * What the contents choice is about: the places and things directly in the place. Furniture's
 * compartments go with it (#445), so they aren't asked about: what is directly in each of them
 * counts instead (a box once, as it moves whole), and so does a place added to the furniture by
 * hand. `compartments` says how many go with it.
 */
async function contentsCounts(
  client: pg.ClientBase,
  placeId: string,
  compartments: readonly string[],
): Promise<ContentsCounts> {
  const { rows } = await client.query<{ places: number; things: number }>(
    `SELECT (SELECT count(*) FROM public.places c
              WHERE c.parent_id = ANY ($1::uuid[]) AND c.deleted_at IS NULL
                AND NOT (c.id = ANY ($2::uuid[])))::int AS places,
            (SELECT count(*) FROM public.things t
              WHERE t.place_id = ANY ($1::uuid[]) AND t.deleted_at IS NULL)::int AS things`,
    [[placeId, ...compartments], compartments],
  );
  const counts = rows[0] ?? { places: 0, things: 0 };
  return compartments.length > 0 ? { ...counts, compartments: compartments.length } : counts;
}

const OUTSIDE = 'Choose a place outside the one you are trashing.';

export async function trashPlace(
  c: Ctx,
  id: string,
  expected: number | null,
  body: TrashBody,
): Promise<TrashResult> {
  const seen = await requirePlace(c.client, id);
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.trash');
  if (seen.isUnplaced) throw conflict("The Unplaced area can't be trashed.");
  await lockTree(c.client, seen.locationId);
  const place = await requirePlace(c.client, id, { lock: true });
  if (expected !== null) checkVersion(place, expected, [], await lastChangedBy(c.client, id));

  // Furniture's compartments (#445) go to the trash with it, in its batch, whatever is chosen
  // for what is in them.
  const compartments = await compartmentIdsOf(c.client, id);
  const isCompartment = new Set(compartments);
  const holders = [id, ...compartments];
  const counts = await contentsCounts(c.client, id, compartments);
  const hasContents = counts.places + counts.things > 0;
  if (hasContents && !body?.contents) {
    throw new AppError(
      'contents_choice_required',
      409,
      'Move what is inside elsewhere, or trash it too.',
      { counts },
    );
  }

  const batch = newId();
  const trashed: string[] = [id];
  /** The places in this batch: whose own codes are freed (freed-codes.ts). */
  const trashedPlaces: string[] = [id];
  const moved: string[] = [];
  const subjects: string[] = [];
  const loc = place.locationId;
  // What moved out, and where to, so undo can put back what is still there (places/undo.ts,
  // `place.trash`; as thing.trash does, security review #30).
  let movedOut: {
    moved_thing_ids: string[];
    moved_place_ids: string[];
    /** Where each place moved out stood among its siblings (its `sort`), for Undo to put it back
     * in a place's Custom order and the floors' order (#734 moves a floor sent to the top). Not in
     * a trash recorded by 1.14.15 or before: Undo then restores the parent only. */
    moved_place_sorts: { id: string; sort: number }[];
    moved_to: { place_id: string | null; container_id: string | null; parent_id: string | null };
    /** What came out of a compartment rather than the place itself: id → the compartment. */
    moved_from?: Record<string, string>;
  } | null = null;
  const movedPlaces: PlaceRelocation[] = [];

  if (hasContents && body?.contents === 'trash') {
    const live = (await subtreeOf(c.client, id)).filter((x) => x !== id);
    const { rows: places } = await c.client.query<{ id: string }>(
      `UPDATE public.places SET deleted_at = now(), trash_batch_id = $2
        WHERE id = ANY ($1::uuid[]) AND deleted_at IS NULL RETURNING id`,
      [live, batch],
    );
    const inside = (await thingsUnder(c.client, [id, ...live]))
      .filter((t) => !t.deleted)
      .map((t) => t.id);
    const { rows: things } = await c.client.query<{ id: string }>(
      `UPDATE public.things SET deleted_at = now(), trash_batch_id = $2
        WHERE id = ANY ($1::uuid[]) AND deleted_at IS NULL RETURNING id`,
      [inside, batch],
    );
    trashed.push(...places.map((r) => r.id), ...things.map((r) => r.id));
    trashedPlaces.push(...places.map((r) => r.id));
    subjects.push(...things.map((r) => r.id));
  } else if (hasContents) {
    // Where the contents go (T25 decision 6): by default, the place's parent, or at the top
    // level the Unplaced area for things and the top level itself for places. A chosen place
    // takes both (unless it is the Unplaced area, which takes things only); a chosen container
    // takes the things, and the places go to the default.
    const unplaced = await unplacedOf(c.client, loc);
    const sub = new Set(await subtreeOf(c.client, id));
    let thingPlace: string | null = place.parentId ?? unplaced;
    let thingContainer: string | null = null;
    let childParent: string | null = place.parentId;
    const to = body?.moveTo;
    if (to && 'placeId' in to) {
      const target = await requireParent(c.client, loc, to.placeId.toLowerCase());
      if (sub.has(target.id)) throw conflict(OUTSIDE);
      thingPlace = target.id;
      childParent = target.isUnplaced ? null : target.id;
    } else if (to && 'containerId' in to) {
      const containerId = to.containerId.toLowerCase();
      const { rows } = await c.client.query<{ id: string; location_id: string }>(
        'SELECT id, location_id FROM public.things WHERE id = $1 AND deleted_at IS NULL',
        [containerId],
      );
      if (!rows[0] || rows[0].location_id !== loc) throw notFound();
      const inside = new Set((await thingsUnder(c.client, [...sub])).map((t) => t.id));
      if (inside.has(containerId)) throw conflict(OUTSIDE);
      thingPlace = null;
      thingContainer = containerId;
    }
    // What is directly in the place or in one of its compartments: a box moves whole, with what
    // is inside it, and a place with what is under it. The compartments themselves stay.
    const { rows: things } = await c.client.query<{ id: string; was: string }>(
      `UPDATE public.things t SET place_id = $2::uuid, container_id = $3::uuid
        WHERE t.place_id = ANY ($1::uuid[]) AND t.deleted_at IS NULL
        RETURNING t.id, old.place_id AS was`,
      [holders, thingPlace, thingContainer],
    );
    const { rows: places } = await c.client.query<{ id: string; was: string; sort: number }>(
      `UPDATE public.places p SET parent_id = $2::uuid
        WHERE p.parent_id = ANY ($1::uuid[]) AND p.deleted_at IS NULL
          AND NOT (p.id = ANY ($3::uuid[]))
        RETURNING p.id, old.parent_id AS was, old.sort AS sort`,
      [holders, childParent, compartments],
    );
    // A floor sent to the top goes after the floors there (#734).
    await lastAmongTopFloors(
      c.client,
      loc,
      places.map((r) => r.id),
    );
    moved.push(...things.map((r) => r.id), ...places.map((r) => r.id));
    subjects.push(...things.map((r) => r.id));
    movedPlaces.push(...places.map((r) => ({ id: r.id, before: r.was, after: childParent })));
    const from = Object.fromEntries(
      [...things, ...places].filter((r) => r.was !== id).map((r) => [r.id, r.was]),
    );
    movedOut = {
      moved_thing_ids: things.map((r) => r.id),
      moved_place_ids: places.map((r) => r.id),
      moved_place_sorts: places.map((r) => ({ id: r.id, sort: r.sort })),
      moved_to: { place_id: thingPlace, container_id: thingContainer, parent_id: childParent },
      ...(Object.keys(from).length > 0 ? { moved_from: from } : {}),
    };
  }

  if (compartments.length > 0) {
    // Emptied, or trashed with what is in them already ("Trash them too").
    const { rows } = await c.client.query<{ id: string }>(
      `UPDATE public.places SET deleted_at = now(), trash_batch_id = $2
        WHERE id = ANY ($1::uuid[]) AND deleted_at IS NULL RETURNING id`,
      [compartments, batch],
    );
    trashed.push(...rows.map((r) => r.id));
    trashedPlaces.push(...rows.map((r) => r.id));
  }

  await c.client.query(
    'UPDATE public.places SET deleted_at = now(), trash_batch_id = $2 WHERE id = $1',
    [id, batch],
  );
  // Their own codes are free to use again at once; Restore and Undo take them back (#436).
  const freed = freedFields(await freeOwnCodes(c.client, trashedPlaces));
  await audited(c.tx, {
    locationId: loc,
    actor: actor(c.scope),
    action: 'place.trash',
    entity: { type: 'place', id },
    before: { deleted_at: null, trash_batch_id: null, ...freed.before },
    after: {
      deleted_at: new Date(),
      trash_batch_id: batch,
      ...freed.after,
      contents: hasContents ? (body?.contents ?? null) : null,
      // The history line says "with N inside": the compartments are part of the furniture.
      trashed: trashed.filter((x) => !isCompartment.has(x)).length,
      ...(compartments.length > 0 ? { compartments: compartments.length } : {}),
      moved: moved.length,
      ...(movedOut ?? {}),
    },
    subjects,
    requestId: c.requestId,
    undoableUntil: undoableUntil(),
  });
  // Each child place moved out gets its own line, from where it was (the place, or one of its
  // compartments); the trash's Undo is what reverses them (#441).
  await auditPlaceRelocations(
    c.tx,
    { locationId: loc, actor: actor(c.scope), requestId: c.requestId },
    movedPlaces,
  );
  if (moved.length > 0) await enqueueReindex(c.jobs, c.client, loc);
  return { trashed, moved, trashBatchId: batch };
}

// ---------------------------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------------------------

export type RestoreResult = {
  restored: string[];
  hint?: string;
  /** Codes the trash freed that something else holds now, so they stayed there (#436). */
  codesNotTakenBack?: string[];
};

export async function restorePlace(c: Ctx, id: string): Promise<RestoreResult> {
  const seen = await requirePlace(c.client, id, { trashed: 'any' });
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.trash');
  if (!seen.deletedAt) throw conflict("It isn't in the trash.");
  const loc = seen.locationId;
  await lockTree(c.client, loc);

  // The whole batch comes back together (D162): the place, and whatever was trashed with it.
  const batch = seen.trashBatchId;
  const { rows: places } = await c.client.query<{ id: string }>(
    `UPDATE public.places SET deleted_at = NULL, trash_batch_id = NULL
      WHERE location_id = $1 AND deleted_at IS NOT NULL
        AND (id = $2 OR ($3::uuid IS NOT NULL AND trash_batch_id = $3::uuid))
      RETURNING id`,
    [loc, id, batch],
  );
  const { rows: things } = batch
    ? await c.client.query<{ id: string }>(
        `UPDATE public.things SET deleted_at = NULL, trash_batch_id = NULL
          WHERE location_id = $1 AND trash_batch_id = $2 AND deleted_at IS NOT NULL
          RETURNING id`,
        [loc, batch],
      )
    : { rows: [] };

  // What was under something that is still in the trash can't go back there: a place goes to
  // the top level (places never go inside the Unplaced area), a thing to the Unplaced area.
  const restoredPlaces = places.map((r) => r.id);
  const restoredThings = things.map((r) => r.id);
  const { rows: orphanPlaces } = await c.client.query<{ id: string; was_parent: string }>(
    `UPDATE public.places p SET parent_id = NULL
      WHERE p.id = ANY ($1::uuid[])
        AND EXISTS (SELECT 1 FROM public.places q
                     WHERE q.id = p.parent_id AND q.deleted_at IS NOT NULL)
      RETURNING p.id, old.parent_id AS was_parent`,
    [restoredPlaces],
  );
  // A floor that went to the top goes after the floors there (#734).
  await lastAmongTopFloors(
    c.client,
    loc,
    orphanPlaces.map((r) => r.id),
  );
  // A compartment whose cell is gone or taken now comes back as a plain place (#436).
  await freeStrandedCells(c.client, restoredPlaces);
  const unplaced = await unplacedOf(c.client, loc);
  const { rows: orphanThings } = await c.client.query<Orphan>(
    `UPDATE public.things t SET place_id = $2::uuid, container_id = NULL
      WHERE t.id = ANY ($1::uuid[])
        AND (EXISTS (SELECT 1 FROM public.places q
                      WHERE q.id = t.place_id AND q.deleted_at IS NOT NULL)
             OR EXISTS (SELECT 1 FROM public.things x
                         WHERE x.id = t.container_id AND x.deleted_at IS NOT NULL))
      RETURNING ${ORPHAN_RETURNING}`,
    [restoredThings, unplaced],
  );
  // The codes the trash freed go back to their places, unless something else holds them now.
  const codes = await takeBackCodes(
    c.client,
    loc,
    await freedByBatch(c.client, loc, batch, seen.deletedAt),
  );
  const hints: string[] = [];
  if (orphanPlaces.length > 0) {
    hints.push('Some places went to the top level: where they were is still in the trash.');
  }
  if (orphanThings.length > 0) {
    hints.push('Some things went to Unplaced: where they were is still in the trash.');
  }

  const restored = [...restoredPlaces, ...restoredThings];
  await audited(c.tx, {
    locationId: loc,
    actor: actor(c.scope),
    action: 'place.restore',
    entity: { type: 'place', id },
    before: {
      deleted_at: seen.deletedAt,
      trash_batch_id: batch,
      ...(codes.takenBack.length > 0 ? { own_codes: [] } : {}),
    },
    after: {
      deleted_at: null,
      trash_batch_id: null,
      restored: restored.length,
      ...(codes.takenBack.length > 0 ? { own_codes: codes.takenBack } : {}),
    },
    subjects: restoredThings,
    requestId: c.requestId,
  });
  // Each thing sent to the Unplaced area gets its own move row (security review #30), and each
  // place sent to the top level (#441).
  const at = { locationId: loc, actor: actor(c.scope), requestId: c.requestId };
  await auditRelocations(c.tx, at, orphanThings.map(relocationOf));
  await auditPlaceRelocations(
    c.tx,
    at,
    orphanPlaces.map((r) => ({ id: r.id, before: r.was_parent, after: null })),
  );
  if (orphanPlaces.length + orphanThings.length > 0) {
    await enqueueReindex(c.jobs, c.client, loc);
  }
  return {
    restored,
    ...(hints.length ? { hint: hints.join(' ') } : {}),
    ...(codes.notTakenBack.length > 0 ? { codesNotTakenBack: codes.notTakenBack } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// Delete permanently
// ---------------------------------------------------------------------------------------------

export async function deletePlace(c: Ctx, id: string): Promise<void> {
  const seen = await requirePlace(c.client, id, { trashed: 'any' });
  const me = await requireMembership(c.client, seen.locationId);
  requireOwnerOrAdmin(me.role);
  if (!seen.deletedAt) throw conflict('Only a place in the trash can be deleted for good.');
  const loc = seen.locationId;
  await lockTree(c.client, loc);

  const sub = await subtreeOf(c.client, id);
  const { rows: livePlaces } = await c.client.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM public.places WHERE id = ANY ($1::uuid[]) AND deleted_at IS NULL',
    [sub],
  );
  const inside = await thingsUnder(c.client, sub);
  if ((livePlaces[0]?.n ?? 0) > 0 || inside.some((t) => !t.deleted)) {
    throw conflict('Something inside it is no longer in the trash. Move it out first.');
  }
  const thingIds = inside.map((t) => t.id);
  // Audited first: the event names the place, which is gone afterwards, and the things deleted
  // with it as subjects, so each one's history ends with this row (audit_event_subjects has no
  // foreign key to things; the rows outlive them).
  await audited(c.tx, {
    locationId: loc,
    actor: actor(c.scope),
    action: 'place.delete',
    entity: { type: 'place', id },
    before: { name: seen.name, parent_id: seen.parentId, deleted_at: seen.deletedAt },
    after: null,
    subjects: thingIds,
    requestId: c.requestId,
  });
  if (thingIds.length > 0) {
    await c.client.query('DELETE FROM public.things WHERE id = ANY ($1::uuid[])', [thingIds]);
  }
  await c.client.query('DELETE FROM public.places WHERE id = ANY ($1::uuid[])', [sub]);
  // Tombstones, so offline clients drop them too (D156).
  await c.client.query(
    `INSERT INTO public.sync_tombstones (location_id, entity_type, entity_id)
     SELECT $1, e.type, e.id
       FROM (SELECT 'place'::text AS type, unnest($2::uuid[]) AS id
             UNION ALL
             SELECT 'thing', unnest($3::uuid[])) e
     ON CONFLICT (location_id, entity_type, entity_id) DO UPDATE SET updated_at = now()`,
    [loc, sub, thingIds],
  );
}

// ---------------------------------------------------------------------------------------------
// Merge (D160)
// ---------------------------------------------------------------------------------------------

export const MergeBody = z.object({
  targetId: z.uuid(),
  /** The source place's row version (T25 decision 5); the target's comes in If-Match. */
  sourceRowVersion: z.number().int().min(0),
});
export type MergeBody = z.infer<typeof MergeBody>;

export async function mergePlace(
  c: Ctx,
  id: string,
  expectedTarget: number,
  body: MergeBody,
): Promise<PlaceRow> {
  const seen = await requirePlace(c.client, id);
  const me = await requireMembership(c.client, seen.locationId);
  requireOwnerOrAdmin(me.role);
  const targetId = body.targetId.toLowerCase();
  if (targetId === id) throw conflict("A place can't be merged into itself.");
  await lockTree(c.client, seen.locationId);
  const source = await requirePlace(c.client, id, { lock: true });
  const target = await requireParent(c.client, source.locationId, targetId);
  await requirePlace(c.client, targetId, { lock: true });
  checkVersion(
    source,
    body.sourceRowVersion,
    ['sourceRowVersion'],
    await lastChangedBy(c.client, id),
  );
  checkVersion(target, expectedTarget, ['targetId'], await lastChangedBy(c.client, targetId));

  const { rows: movedThings } = await c.client.query<{ id: string }>(
    'SELECT id FROM public.things WHERE place_id = $1',
    [id],
  );
  const { rows: movedPlaces } = await c.client.query<{ id: string }>(
    'SELECT id FROM public.places WHERE parent_id = $1',
    [id],
  );
  const { rows } = await c.client.query<{ n: number }>('SELECT kept.merge_places($1, $2) AS n', [
    id,
    targetId,
  ]);
  // Furniture's compartments, live or in the trash, leave its grid with it.
  await takeCells(
    c.client,
    movedPlaces.map((r) => r.id),
  );
  await audited(c.tx, {
    locationId: source.locationId,
    actor: actor(c.scope),
    action: 'place.merge',
    entity: { type: 'place', id },
    before: { name: source.name, parent_id: source.parentId, merged_into: null },
    after: { merged_into: targetId, things_moved: rows[0]?.n ?? 0 },
    subjects: movedThings.map((r) => r.id),
    requestId: c.requestId,
  });
  await auditPlaceRelocations(
    c.tx,
    { locationId: source.locationId, actor: actor(c.scope), requestId: c.requestId },
    movedPlaces.map((r) => ({ id: r.id, before: id, after: targetId })),
  );
  await enqueueReindex(c.jobs, c.client, source.locationId);
  return requirePlace(c.client, targetId);
}

// ---------------------------------------------------------------------------------------------
// Convert to a container (the same id)
// ---------------------------------------------------------------------------------------------

export const ConvertBody = z.object({ typeId: z.uuid().optional() }).optional();
export type ConvertBody = z.infer<typeof ConvertBody>;

export async function convertToContainer(
  c: Ctx,
  id: string,
  expected: number | null,
  body: ConvertBody,
): Promise<{ thingId: string }> {
  const seen = await requirePlace(c.client, id);
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.edit');
  if (expected !== null) await lockTree(c.client, seen.locationId);
  // The place's row is locked before the definer moves its photos onto the new box, with or
  // without If-Match: the place first, then its photos, as a place's photo order locks them
  // (D396).
  const locked = await requirePlace(c.client, id, { lock: true });
  if (expected !== null) checkVersion(locked, expected, [], await lastChangedBy(c.client, id));
  const { rows: contents } = await c.client.query<{ id: string }>(
    'SELECT id FROM public.things WHERE place_id = $1 AND deleted_at IS NULL',
    [id],
  );
  const { rows } = await c.client.query<{ id: string }>(
    'SELECT kept.convert_place_to_container($1, $2) AS id',
    [id, body?.typeId?.toLowerCase() ?? null],
  );
  const thingId = rows[0]?.id ?? id;
  await audited(c.tx, {
    locationId: seen.locationId,
    actor: actor(c.scope),
    action: 'place.convert_to_container',
    entity: { type: 'place', id },
    before: { entity_type: 'place', name: seen.name, parent_id: seen.parentId },
    after: { entity_type: 'thing', thing_id: thingId },
    subjects: [thingId, ...contents.map((r) => r.id)],
    requestId: c.requestId,
  });
  await enqueueReindex(c.jobs, c.client, seen.locationId);
  return { thingId };
}

/** At most this many places a request turns into boxes. */
export const CONVERT_MANY_MAX = 200;

export const ConvertChildrenBody = z.object({
  placeIds: z.array(z.uuid()).min(1).max(CONVERT_MANY_MAX),
  typeId: z.uuid().optional(),
});
export type ConvertChildrenBody = z.infer<typeof ConvertChildrenBody>;

/** Why a place wasn't turned into a box: it has places inside (a box holds things only, and a
 * place in the trash under it counts, as the definer counts it), or it isn't a live place
 * directly inside this one. */
export const CONVERT_REFUSALS = ['has_places', 'not_here'] as const;

export type ConvertChildResult =
  | { placeId: string; status: 'converted'; thingId: string }
  | { placeId: string; status: 'refused'; reason: (typeof CONVERT_REFUSALS)[number] };

/**
 * POST /api/v1/places/:id/convert-children-to-containers: places directly inside `parentId`
 * turned into boxes in one step, under one tree lock, each answered on its own row. Each
 * conversion is the single one's (kept.convert_place_to_container: the same id, its code, label,
 * contents and attachments), audited `place.convert_to_container` with what it was as a place
 * (kind, icon, position, its own order) and the box's row version (`box_version`: the audit leaves `row_version` out), undoable for 7 days: the web's
 * one Undo sends every event to POST /api/v1/audit/undo, all or none (undo.ts).
 */
export async function convertChildren(
  c: Ctx,
  parentId: string,
  body: ConvertChildrenBody,
): Promise<{ results: ConvertChildResult[] }> {
  const seen = await requirePlace(c.client, parentId);
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.edit');
  await lockTree(c.client, seen.locationId);
  await requirePlace(c.client, parentId, { lock: true });
  const ids = [...new Set(body.placeIds.map((id) => id.toLowerCase()))];
  const { rows: found } = await c.client.query<{ id: string; has_places: boolean }>(
    `SELECT p.id,
            EXISTS (SELECT 1 FROM public.places k WHERE k.parent_id = p.id) AS has_places
       FROM public.places p
      WHERE p.id = ANY ($1::uuid[]) AND p.parent_id = $2 AND p.deleted_at IS NULL
        AND NOT p.is_unplaced
      FOR UPDATE OF p`,
    [ids, parentId],
  );
  const here = new Map(found.map((r) => [r.id, r.has_places]));
  const typeId = body.typeId?.toLowerCase() ?? null;
  const results: ConvertChildResult[] = [];
  for (const id of ids) {
    const hasPlaces = here.get(id);
    if (hasPlaces === undefined) {
      results.push({ placeId: id, status: 'refused', reason: 'not_here' });
      continue;
    }
    if (hasPlaces) {
      results.push({ placeId: id, status: 'refused', reason: 'has_places' });
      continue;
    }
    const before = await requirePlace(c.client, id);
    const { rows: contents } = await c.client.query<{ id: string }>(
      'SELECT id FROM public.things WHERE place_id = $1 AND deleted_at IS NULL',
      [id],
    );
    const { rows } = await c.client.query<{ id: string }>(
      'SELECT kept.convert_place_to_container($1, $2) AS id',
      [id, typeId],
    );
    const thingId = rows[0]?.id ?? id;
    const { rows: box } = await c.client.query<{ row_version: number }>(
      'SELECT row_version FROM public.things WHERE id = $1',
      [thingId],
    );
    await audited(c.tx, {
      locationId: before.locationId,
      actor: actor(c.scope),
      action: 'place.convert_to_container',
      entity: { type: 'place', id },
      before: {
        entity_type: 'place',
        name: before.name,
        parent_id: before.parentId,
        kind_key: before.kindKey,
        icon: before.icon,
        sort: before.sort,
        child_order: before.childOrder,
      },
      after: { entity_type: 'thing', thing_id: thingId, box_version: box[0]?.row_version ?? null },
      subjects: [thingId, ...contents.map((r) => r.id)],
      requestId: c.requestId,
      undoableUntil: undoableUntil(),
    });
    results.push({ placeId: id, status: 'converted', thingId });
  }
  if (results.some((r) => r.status === 'converted')) {
    await enqueueReindex(c.jobs, c.client, seen.locationId);
  }
  return { results };
}

// ---------------------------------------------------------------------------------------------
// Custom order: Move up / Move down among siblings, and the floors at the top (#694)
// ---------------------------------------------------------------------------------------------

/** One step (`direction`, Move up / Move down) or a drag (`to`: the place whose position it
 * takes, shared `moveTo`); exactly one of the two. */
export const ReorderBody = z
  .object({
    placeId: z.uuid(),
    direction: z.enum(['up', 'down']).optional(),
    to: z.uuid().optional(),
  })
  .refine((b) => (b.direction === undefined) !== (b.to === undefined), {
    message: 'Send direction or to, one of the two.',
    path: ['direction'],
  });
export type ReorderBody = z.infer<typeof ReorderBody>;

/** The order after the step or the drag, from `before`; null when the place isn't there. */
function reordered(before: readonly string[], body: ReorderBody): string[] | null {
  const id = body.placeId.toLowerCase();
  const i = before.indexOf(id);
  if (i < 0) return null;
  if (body.to !== undefined) {
    const to = body.to.toLowerCase();
    return before.includes(to) ? moveTo(before, id, to) : null;
  }
  const j = body.direction === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= before.length) return [...before];
  const after = [...before];
  [after[i], after[j]] = [after[j] as string, after[i] as string];
  return after;
}

/** Numbers the rows 0, 1, 2… in `after`'s order, writing only the `sort`s that change. */
async function renumber(
  client: pg.ClientBase,
  rows: readonly { id: string; sort: number }[],
  after: readonly string[],
): Promise<void> {
  const sortOf = new Map(rows.map((r) => [r.id, r.sort]));
  const changed = after.flatMap((id, n) => (sortOf.get(id) === n ? [] : [{ id, n }]));
  if (changed.length === 0) return;
  await client.query(
    `UPDATE public.places p SET sort = v.n
       FROM unnest($1::uuid[], $2::int[]) AS v(id, n)
      WHERE p.id = v.id`,
    [changed.map((x) => x.id), changed.map((x) => x.n)],
  );
}

const sameOrder = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, n) => id === b[n]);

/**
 * POST /api/v1/places/:id/reorder: one of the places inside `parentId` moved one step up or
 * down, or dragged onto another one's position, while the parent is in Custom order (else 409).
 * The parent's places are numbered 0, 1, 2… in the order they now show, so a later move is
 * always one step; only the rows whose `sort` changes are written. Audited once on the parent,
 * `place.reorder`, with the order before and after; not undoable (the opposite move is the
 * undo). At an edge, or onto itself, nothing changes and nothing is written.
 */
export async function reorderChild(
  c: Ctx,
  parentId: string,
  body: ReorderBody,
): Promise<{ order: string[] }> {
  const seen = await requirePlace(c.client, parentId);
  const me = await requireMembership(c.client, seen.locationId);
  requireCan(me.role, 'things.edit');
  await lockTree(c.client, seen.locationId);
  const parent = await requirePlace(c.client, parentId, { lock: true });
  const { rows } = await c.client.query<{ id: string; sort: number }>(
    `SELECT p.id, p.sort FROM public.places p
      WHERE p.parent_id = $1 AND p.deleted_at IS NULL
      ORDER BY ${placeOrderSql('p')}`,
    [parentId],
  );
  const before = rows.map((r) => r.id);
  const after = reordered(before, body);
  if (!after) throw notFound();
  if (parent.childOrder !== 'custom') {
    throw conflict('Switch the places here to Custom order first.');
  }
  if (sameOrder(before, after)) return { order: before };
  await renumber(c.client, rows, after);
  await audited(c.tx, {
    locationId: parent.locationId,
    actor: actor(c.scope),
    action: 'place.reorder',
    entity: { type: 'place', id: parentId },
    before: { order: before, moved: null },
    after: { order: after, moved: body.placeId.toLowerCase() },
    requestId: c.requestId,
  });
  return { order: after };
}

/** The refusal for a place at the top of a location that has no position there. */
export const TOP_IS_A_TO_Z =
  'At the top of a location only floors have an order; the other places there are A to Z.';

/**
 * POST /api/v1/locations/:locationId/floors/reorder (#694): a floor at the top of the location
 * moved one step up or down, or dragged onto another floor's position (Order of the floors, on
 * the location's page). Only the top-level floors take part: the rest of the top level stays
 * A to Z (places/order.ts), a floor inside a place goes by that place's order, and any of those
 * is refused (409). The floors are numbered 0, 1, 2… in the order they now show, so the map
 * stacks them that way, the first the ground. Audited once on the location,
 * `location.floor_order`, with the order before and after; not undoable, as a place's
 * Move up / Move down (the opposite move is the undo). At an edge nothing is written.
 */
export async function reorderFloors(
  c: Ctx,
  locationId: string,
  body: ReorderBody,
): Promise<{ order: string[] }> {
  const me = await requireMembership(c.client, locationId);
  requireCan(me.role, 'things.edit');
  await lockTree(c.client, locationId);
  const { rows } = await c.client.query<{ id: string; sort: number }>(
    `SELECT p.id, p.sort FROM public.places p
      WHERE p.location_id = $1 AND p.parent_id IS NULL AND p.kind_key = 'floor'
        AND NOT p.is_unplaced AND p.deleted_at IS NULL
      ORDER BY ${placeOrderSql('p')}`,
    [locationId],
  );
  const before = rows.map((r) => r.id);
  const after = reordered(before, body);
  if (!after) {
    // A place of this location that isn't a floor at the top: it has no position to change.
    const named = [
      ...new Set([body.placeId, body.to].flatMap((id) => (id ? [id.toLowerCase()] : []))),
    ];
    const { rowCount } = await c.client.query(
      `SELECT 1 FROM public.places
        WHERE id = ANY($1::uuid[]) AND location_id = $2 AND deleted_at IS NULL`,
      [named, locationId],
    );
    if (rowCount === named.length) throw conflict(TOP_IS_A_TO_Z);
    throw notFound();
  }
  if (sameOrder(before, after)) return { order: before };
  await renumber(c.client, rows, after);
  await audited(c.tx, {
    locationId,
    actor: actor(c.scope),
    action: 'location.floor_order',
    entity: { type: 'location', id: locationId },
    before: { order: before, moved: null },
    after: { order: after, moved: body.placeId.toLowerCase() },
    requestId: c.requestId,
  });
  return { order: after };
}

// ---------------------------------------------------------------------------------------------
// Label (D120, D160; printing is step 3)
// ---------------------------------------------------------------------------------------------

export async function labelPlace(
  c: Ctx,
  id: string,
  generate?: () => string,
): Promise<{ code: string }> {
  const place = await requirePlace(c.client, id);
  const me = await requireMembership(c.client, place.locationId);
  requireCan(me.role, 'labels.use');
  const { rows } = await c.client.query<{ code: string }>(
    `SELECT code FROM public.short_ids
      WHERE place_id = $1 AND is_primary AND state = 'assigned' LIMIT 1`,
    [id],
  );
  const existing = rows[0]?.code;
  if (existing) return { code: existing };
  const code = await allocateShortId(c.client, place.locationId, { placeId: id }, generate);
  await audited(c.tx, {
    locationId: place.locationId,
    actor: actor(c.scope),
    action: 'place.label',
    entity: { type: 'place', id },
    before: { short_code: null },
    after: { short_code: code },
    requestId: c.requestId,
  });
  return { code };
}
