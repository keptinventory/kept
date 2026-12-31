import type { StoredCell } from '@kept/shared';
import type pg from 'pg';
import { actorOf } from '../audit/actor.js';
import { type FieldClass, moneyShaped } from '../audit/classes.js';
import {
  changedSince,
  lastChangedBy,
  notUndoable,
  registerUndo,
  type UndoArgs,
  undoConflict,
} from '../audit/undo.js';
import { AppError, conflict } from '../http/errors.js';
import { requireCan } from '../locations/access.js';
import { enqueueReindex } from '../search/jobs.js';
import { gateFor } from '../serialize/gates.js';
import { rackUndoProblem } from '../templates/rack-setup.js';
import { conversionLosses } from '../things/losses.js';
import {
  auditPlaceRelocations,
  auditRelocations,
  ORPHAN_RETURNING,
  type Orphan,
  type PlaceRelocation,
  relocationOf,
} from '../things/relocate.js';
import { freeStrandedCells, numberedCell } from './compartment-cells.js';
import { freedCodesOf, takeBackCodes } from './freed-codes.js';
import { lastAmongTopFloors } from './order.js';
import { findPlace, type PlaceRow, placeKindOf } from './view.js';

// The undo handlers of places (D58, D124, D150; T27's decision), registered with audit/undo.ts.
//
// `place.update` and `place.move` are both written by PATCH /api/v1/places/:id (service.ts,
// updatePlace): `place.move` when the request changed only the parent. Their diff is the place's
// image: `name`, `kind_key`, `icon`, `sort`, `parent_id` and `custom.<key>`, of which only the
// changed fields are stored. Undo checks that every one still holds the event's `after` (D124:
// "Can't undo: Alfred changed name since"), then writes each `before` back and audits the reverse
// under the same action. A parent it would go back under must still be a live place of the same
// location (a trashed one is a 409), a kind it goes back to must still be offered (an archived or
// deleted one is a 409), and the place-loop trigger still guards the tree (409). A
// money field of the place's kind, or a custom value shaped like money, is undone only by someone
// who sees money there, as for an edit (409 `module_off`). A compartment moved out of its
// furniture goes back in its cell (`cell`), when that is still free there; else it is a plain
// place inside (compartment-cells.ts).
//
// `place.trash` (T20): the trashed batch comes back, and what the trash moved out goes back in
// (undoPlaceTrash below).

const COLUMNS = [
  'name',
  'kind_key',
  'icon',
  'sort',
  'child_order',
  'parent_id',
  'size',
  'layout',
  'cell',
] as const;
/** Columns written back as JSON (#484). */
const JSONB = new Set<string>(['size', 'layout', 'cell']);
type Column = (typeof COLUMNS)[number];
const IS_COLUMN = new Set<string>(COLUMNS);

/** The place as updatePlace() audits it, with the custom keys named and its cell. */
function imageOf(
  p: PlaceRow,
  customKeys: readonly string[],
  cell: StoredCell | null,
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: p.name,
    kind_key: p.kindKey,
    icon: p.icon,
    sort: p.sort,
    child_order: p.childOrder,
    parent_id: p.parentId,
    size: p.size ?? null,
    layout: p.layout ?? null,
    cell,
  };
  for (const key of customKeys) out[`custom.${key}`] = p.custom[key] ?? null;
  return out;
}

/** Serialises tree changes per location, as updatePlace() and the definers do. */
async function lockTree(client: pg.ClientBase, locationId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('kept.places'), hashtext($1::text))`, [
    locationId,
  ]);
}

async function undoPlace(args: UndoArgs): Promise<void> {
  const { event, client } = args;
  const id = event.entityId;
  if (event.entityType !== 'place' || !id) throw notUndoable();
  const seen = await findPlace(client, id, { trashed: 'any' });
  if (!seen || seen.locationId !== event.locationId) {
    throw conflict("Can't undo: that place no longer exists.");
  }
  if (seen.deletedAt) throw conflict("Can't undo: it is in the trash now.");
  await lockTree(client, seen.locationId);
  const current = (await findPlace(client, id, { lock: true })) as PlaceRow;

  const diff = event.diff;
  const customKeys = Object.keys(diff)
    .filter((f) => f.startsWith('custom.'))
    .map((f) => f.slice('custom.'.length));
  const cell = await numberedCell(client, id);
  const conflicts = changedSince(diff, imageOf(current, customKeys, cell));
  if (conflicts.length > 0) {
    const who = await lastChangedBy(client, event.locationId, { type: 'place', id }, event.at);
    throw undoConflict(conflicts, who);
  }

  const classes: Record<string, FieldClass> = {};
  const back: Partial<Record<Column, unknown>> = {};
  const custom: Record<string, unknown> = { ...current.custom };
  for (const [field, change] of Object.entries(diff)) {
    if (!('before' in change)) throw notUndoable();
    const was = change.before ?? null;
    if (change.class === 'money' || moneyShaped(was) || moneyShaped(change.after)) {
      classes[field] = 'money';
    }
    if (IS_COLUMN.has(field)) back[field as Column] = was;
    else if (field.startsWith('custom.')) {
      const key = field.slice('custom.'.length);
      if (was === null) delete custom[key];
      else custom[key] = was;
    } else throw notUndoable();
  }
  if (Object.keys(classes).length > 0) {
    const gate = await gateFor(args.tx, current.locationId, args.scope);
    if (!gate.showMoney) {
      throw new AppError('module_off', 409, 'Money is hidden for you in this location.');
    }
  }
  // The kind it goes back to must still be one the account offers, as for an edit
  // (updatePlace()'s requireKind): an archived or deleted kind is a 409, not a 400.
  if (typeof back.kind_key === 'string' && back.kind_key !== current.kindKey) {
    const kind = await placeKindOf(client, current.ownerAccountId, back.kind_key);
    if (!kind || kind.archivedAt) {
      throw conflict("Can't undo: the place kind it had is archived or no longer exists.");
    }
  }
  // #484: a rack going back to fewer units leaves no gear above its top.
  if ('layout' in back) {
    const problem = await rackUndoProblem(client, id, back.layout);
    if (problem) throw problem;
  }
  const parent = back.parent_id;
  if (typeof parent === 'string') {
    const under = await findPlace(client, parent, { trashed: 'any' });
    if (!under || under.locationId !== current.locationId) {
      throw conflict("Can't undo: the place it was in no longer exists.");
    }
    if (under.deletedAt) throw conflict("Can't undo: the place it was in is in the trash.");
  }

  const sets: string[] = [];
  const values: unknown[] = [id];
  for (const column of COLUMNS) {
    if (!(column in back)) continue;
    const value = back[column];
    // A size and a rack's layout (#484) are jsonb: written back as JSON, none as null.
    values.push(JSONB.has(column) && value !== null ? JSON.stringify(value) : value);
    const cast = column === 'parent_id' ? '::uuid' : JSONB.has(column) ? '::jsonb' : '';
    sets.push(`${column} = $${values.length}${cast}`);
  }
  if (customKeys.length > 0) {
    values.push(JSON.stringify(custom));
    sets.push(`custom = $${values.length}::jsonb`);
  }
  if (sets.length > 0) {
    await client.query(`UPDATE public.places SET ${sets.join(', ')} WHERE id = $1`, values);
  }
  if ('parent_id' in back) await freeStrandedCells(client, [id]);
  const after = (await findPlace(client, id)) as PlaceRow;
  await args.audit({
    action: event.action,
    entity: { type: 'place', id },
    before: imageOf(current, customKeys, cell),
    after: imageOf(after, customKeys, await numberedCell(client, id)),
    fieldClasses: classes,
  });
  if (after.parentId !== current.parentId || after.name !== current.name) {
    await enqueueReindex(args.deps.jobs, client, current.locationId);
  }
}

/**
 * Undo of `place.trash` (T20, D150): the batch comes back if the place is still in the trash
 * with it, as a restore brings it back (restorePlace): anything whose parent place or container
 * is still in the trash goes to the top level (a place) or the Unplaced area (a thing). What the
 * trash moved out (`moved_thing_ids`, `moved_place_ids`, `moved_to`) goes back in, where it is
 * still where the trash put it; anything moved on since stays where it is now. What came out of
 * one of the furniture's compartments (`moved_from`, #445) goes back into that compartment. A place
 * that goes back takes its position there again (`moved_place_sorts`), so a place in Custom order
 * has its order back, though the trash moved a floor last among the top floors (#734); a trash
 * recorded by 1.14.15 or before has no positions, and its places keep the ones they have. Every
 * place and thing that moves gets its own line, as the trash's did (#441). The own codes the
 * trash freed (`freed_codes`, #436) go back to their places, each unless something else holds it
 * now: the answer names those; a trash recorded before codes were freed has none to take back.
 */
async function undoPlaceTrash(args: UndoArgs): Promise<void> {
  const { event, client } = args;
  const id = event.entityId;
  if (event.entityType !== 'place' || !id) throw notUndoable();
  requireCan(args.role, 'things.trash');
  const loc = event.locationId;
  await lockTree(client, loc);
  const seen = await findPlace(client, id, { trashed: 'any', lock: true });
  if (!seen || seen.locationId !== loc) {
    throw conflict("Can't undo: that place no longer exists.");
  }
  const batch = (event.diff.trash_batch_id?.after as string | null | undefined) ?? null;
  if (!seen.deletedAt || (batch && seen.trashBatchId !== batch)) {
    const who = await lastChangedBy(client, loc, { type: 'place', id }, event.at);
    throw undoConflict(['deleted_at'], who);
  }

  const { rows: places } = await client.query<{ id: string }>(
    `UPDATE public.places SET deleted_at = NULL, trash_batch_id = NULL
      WHERE location_id = $1 AND deleted_at IS NOT NULL
        AND (id = $2 OR ($3::uuid IS NOT NULL AND trash_batch_id = $3::uuid))
      RETURNING id`,
    [loc, id, batch],
  );
  const { rows: things } = batch
    ? await client.query<{ id: string }>(
        `UPDATE public.things SET deleted_at = NULL, trash_batch_id = NULL
          WHERE location_id = $1 AND trash_batch_id = $2 AND deleted_at IS NOT NULL
          RETURNING id`,
        [loc, batch],
      )
    : { rows: [] };
  const restoredPlaces = places.map((r) => r.id);
  const restoredThings = things.map((r) => r.id);
  const { rows: orphanPlaces } = await client.query<{ id: string; was_parent: string }>(
    `UPDATE public.places p SET parent_id = NULL
      WHERE p.id = ANY ($1::uuid[])
        AND EXISTS (SELECT 1 FROM public.places q
                     WHERE q.id = p.parent_id AND q.deleted_at IS NOT NULL)
      RETURNING p.id, old.parent_id AS was_parent`,
    [restoredPlaces],
  );
  // A floor that went to the top goes after the floors there (#734).
  await lastAmongTopFloors(
    client,
    loc,
    orphanPlaces.map((r) => r.id),
  );
  // A compartment whose cell is gone or taken now comes back as a plain place (#436).
  await freeStrandedCells(client, restoredPlaces);
  const { rows: orphans } = await client.query<Orphan>(
    `UPDATE public.things t
        SET place_id = (SELECT u.id FROM public.places u
                         WHERE u.location_id = t.location_id AND u.is_unplaced),
            container_id = NULL
      WHERE t.id = ANY ($1::uuid[])
        AND (EXISTS (SELECT 1 FROM public.places q
                      WHERE q.id = t.place_id AND q.deleted_at IS NOT NULL)
             OR EXISTS (SELECT 1 FROM public.things x
                         WHERE x.id = t.container_id AND x.deleted_at IS NOT NULL))
      RETURNING ${ORPHAN_RETURNING}`,
    [restoredThings],
  );

  // What the trash moved out goes back in, if it is still where the trash put it.
  const to = event.diff.moved_to?.after as
    | { place_id: string | null; container_id: string | null; parent_id: string | null }
    | undefined;
  const ids = (field: string): string[] => {
    const v = event.diff[field]?.after;
    return Array.isArray(v) ? (v as string[]) : [];
  };
  /** Where each place moved out stood; none in a trash recorded by 1.14.15 or before. */
  const sorts = (): { id: string; sort: number }[] => {
    const v = event.diff.moved_place_sorts?.after;
    return Array.isArray(v)
      ? (v as unknown[]).filter(
          (s): s is { id: string; sort: number } =>
            typeof s === 'object' &&
            s !== null &&
            typeof (s as { id?: unknown }).id === 'string' &&
            Number.isInteger((s as { sort?: unknown }).sort),
        )
      : [];
  };
  // What came out of one of the furniture's compartments (#445) goes back into it, if it is
  // live again (it came back with the batch); anything else into the place itself.
  const from = JSON.stringify(event.diff.moved_from?.after ?? {});
  const backInto = (alias: string, locParam: string, fromParam: string) =>
    `coalesce((SELECT q.id FROM public.places q
                WHERE q.id = (${fromParam}::jsonb ->> ${alias}.id::text)::uuid
                  AND q.location_id = ${locParam} AND q.deleted_at IS NULL), $2::uuid)`;
  let back: Orphan[] = [];
  let placesBack: PlaceRelocation[] = [];
  if (to) {
    ({ rows: back } = await client.query<Orphan>(
      `UPDATE public.things t SET place_id = ${backInto('t', '$5', '$6')}, container_id = NULL
        WHERE t.id = ANY ($1::uuid[]) AND t.location_id = $5 AND t.deleted_at IS NULL
          AND t.place_id IS NOT DISTINCT FROM $3::uuid
          AND t.container_id IS NOT DISTINCT FROM $4::uuid
        RETURNING ${ORPHAN_RETURNING}`,
      [ids('moved_thing_ids'), id, to.place_id, to.container_id, loc, from],
    ));
    const { rows } = await client.query<{ id: string; parent_id: string }>(
      `UPDATE public.places p SET parent_id = ${backInto('p', '$4', '$5')},
              sort = coalesce((SELECT (s ->> 'sort')::int FROM jsonb_array_elements($6::jsonb) s
                                WHERE s ->> 'id' = p.id::text LIMIT 1), p.sort)
        WHERE p.id = ANY ($1::uuid[]) AND p.location_id = $4 AND p.deleted_at IS NULL
          AND p.parent_id IS NOT DISTINCT FROM $3::uuid
        RETURNING p.id, p.parent_id`,
      [ids('moved_place_ids'), id, to.parent_id, loc, from, JSON.stringify(sorts())],
    );
    placesBack = rows.map((r) => ({ id: r.id, before: to.parent_id, after: r.parent_id }));
  }
  const codes = await takeBackCodes(client, loc, freedCodesOf(event.diff.freed_codes?.after));

  await args.audit({
    action: 'place.trash',
    entity: { type: 'place', id },
    before: {
      deleted_at: seen.deletedAt,
      trash_batch_id: batch,
      ...(codes.takenBack.length > 0 ? { own_codes: [] } : {}),
    },
    after: {
      deleted_at: null,
      trash_batch_id: null,
      restored: restoredPlaces.length + restoredThings.length,
      ...(codes.takenBack.length > 0 ? { own_codes: codes.takenBack } : {}),
    },
    subjects: [...restoredThings, ...back.map((b) => b.id)],
  });
  const at = { locationId: loc, actor: actorOf(args.scope), requestId: args.requestId };
  await auditRelocations(args.tx, at, [...orphans, ...back].map(relocationOf));
  await auditPlaceRelocations(args.tx, at, [
    ...orphanPlaces.map((r) => ({ id: r.id, before: r.was_parent, after: null })),
    ...placesBack,
  ]);
  await enqueueReindex(args.deps.jobs, client, loc);
  if (codes.notTakenBack.length > 0) args.outcome.codesNotTakenBack = codes.notTakenBack;
}

/**
 * Undo of `place.convert_to_container`, for the conversions "Turn places into boxes" writes with
 * an undo window (service.ts convertChildren; the single conversion writes none): the box becomes
 * the place it was, under the same id and in the same parent, with its kind, icon, position and
 * own order back; what is in the box goes back into the place, its code, label and attachments
 * with it (kept.convert_container_to_place), and the place's fields the box set aside (its
 * `archived_custom`) back in its fields. Refused while the box changed since the conversion (its
 * row version: renamed, moved, given a brand…), while it holds anything a place can't (tags,
 * links and the rest of things/losses.ts, which don't move its version), when it is in the trash
 * or gone, when the place
 * it was in is gone, and when the kind it had is archived.
 */
async function undoConvert(args: UndoArgs): Promise<void> {
  const { event, client } = args;
  const id = event.entityId;
  if (event.entityType !== 'place' || !id) throw notUndoable();
  const loc = event.locationId;
  const was = (field: string) => event.diff[field]?.before ?? null;
  const box = event.diff.box_version?.after;
  if (typeof box !== 'number' || !('kind_key' in event.diff)) throw notUndoable();
  await lockTree(client, loc);
  const { rows } = await client.query<{
    location_id: string;
    deleted: boolean;
    row_version: number;
    name: string | null;
    custom: Record<string, unknown> | null;
    archived_custom: Record<string, unknown> | null;
  }>(
    `SELECT location_id, deleted_at IS NOT NULL AS deleted, row_version, name, custom,
            archived_custom
       FROM public.things WHERE id = $1 FOR UPDATE`,
    [id],
  );
  const thing = rows[0];
  if (!thing || thing.location_id !== loc) {
    throw conflict("Can't undo: that box no longer exists.");
  }
  if (thing.deleted) throw conflict("Can't undo: it is in the trash now.");
  if (thing.row_version !== box) {
    const who = await lastChangedBy(client, loc, { type: 'thing', id }, event.at);
    throw undoConflict(['box'], who);
  }
  // A tag or a link is a row of its own (the box's version doesn't move), and the box's row goes:
  // as for "Turn into a place", anything a place can't hold refuses the Undo, by name.
  const losses = await conversionLosses(client, id);
  if (losses.length > 0) {
    const who = await lastChangedBy(client, loc, { type: 'thing', id }, event.at);
    throw undoConflict(losses, who);
  }
  const parentId = was('parent_id') as string | null;
  if (parentId) {
    const under = await findPlace(client, parentId, { trashed: 'any' });
    if (!under || under.locationId !== loc) {
      throw conflict("Can't undo: the place it was in no longer exists.");
    }
    if (under.deletedAt) throw conflict("Can't undo: the place it was in is in the trash.");
  }
  const kindKey = String(was('kind_key') ?? 'room');
  const { rows: owner } = await client.query<{ owner_account_id: string }>(
    'SELECT owner_account_id FROM public.locations WHERE id = $1',
    [loc],
  );
  const kind = await placeKindOf(client, owner[0]?.owner_account_id ?? '', kindKey);
  if (!kind || kind.archivedAt) {
    throw conflict("Can't undo: the place kind it had is archived or no longer exists.");
  }
  const { rows: inside } = await client.query<{ id: string }>(
    'SELECT id FROM public.things WHERE container_id = $1 AND deleted_at IS NULL ORDER BY id',
    [id],
  );
  try {
    await client.query('SELECT kept.convert_container_to_place($1, $2)', [id, parentId]);
  } catch (err) {
    if ((err as { constraint?: string }).constraint === 'things_has_meters') {
      throw undoConflict(['meters']);
    }
    throw err;
  }
  await client.query(
    `UPDATE public.places
        SET kind_key = $2, icon = $3, sort = $4, child_order = $5,
            custom = coalesce($6::jsonb, '{}'::jsonb) || custom
      WHERE id = $1`,
    [
      id,
      kindKey,
      was('icon'),
      Number(was('sort') ?? 0),
      was('child_order') === 'custom' ? 'custom' : 'name',
      thing.archived_custom ? JSON.stringify(thing.archived_custom) : null,
    ],
  );
  const after = (await findPlace(client, id)) as PlaceRow;
  await args.audit({
    action: 'place.convert_to_container',
    entity: { type: 'place', id },
    before: { entity_type: 'thing', thing_id: id },
    after: {
      entity_type: 'place',
      name: after.name,
      parent_id: after.parentId,
      kind_key: after.kindKey,
      icon: after.icon,
      sort: after.sort,
      child_order: after.childOrder,
    },
    subjects: inside.map((r) => r.id),
  });
  await enqueueReindex(args.deps.jobs, client, loc);
}

let registered = false;

/** Registers the places' undo handlers (idempotent; places/routes.ts calls it). */
export function registerPlaceUndo(): void {
  if (registered) return;
  registered = true;
  registerUndo('place.update', undoPlace);
  registerUndo('place.move', undoPlace);
  registerUndo('place.trash', undoPlaceTrash);
  registerUndo('place.convert_to_container', undoConvert);
}
