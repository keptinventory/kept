import type pg from 'pg';
import { z } from 'zod';
import { actorOf } from '../audit/actor.js';
import { auditedMany } from '../audit/audited.js';
import { registerUndo, type UndoArgs, undoableUntil, undoConflict } from '../audit/undo.js';
import type { Scope, Tx } from '../db/scope.js';
import { AppError, conflict } from '../http/errors.js';
import { requireCan, requireMembership } from '../locations/access.js';

// Removing the codes a Homebox import kept (#507), for a household that doesn't use its old
// Homebox labels. A Homebox import keeps each item's asset ID (`000-012`) as a legacy code
// (source `homebox`, collection the Homebox group), listed under "Your codes" as "From Homebox",
// and the entity's UUID, hidden (codes/service.ts HOMEBOX_UUID). This removes the asset IDs: the
// codes a person sees. The hidden UUIDs stay (nobody reads them, and a label that links to one
// still opens its thing), as do own codes and a CSV import's.
//
// GET  /api/v1/locations/:locationId/homebox-codes         → {codes, things, places}
// POST /api/v1/locations/:locationId/homebox-codes/remove
//      {all: true, expected} | {thingIds?, placeIds?, codes?} → {removed, things, places}
//
// Only live things and places count: a trashed one keeps its code, and has it back if restored.
// `all: true` takes every one in the location, said explicitly (an empty body is 400), always with
// `expected` (400 without), the count the confirmation showed: a different count now is 409 `count_changed`
// with the current `codes`, and nothing is removed. With ids, those of them in the location; with
// exactly one id, `codes` narrows it to those codes, compared as stored (the thing or place page's
// trash button beside one code: after a merge a thing can carry two). One DELETE, however many: a Homebox import of a few thousand items
// is one request. Who: `things.edit` there, as for removing an own code (a viewer: 403). Audit:
// one undoable `location.homebox_codes` event, its diff `homebox_codes` the removed rows (stored
// whole for the undo; audit/render.ts shows only counts), its subjects the things. Its entity is
// the location, or the thing or place when exactly one was named, so the row is in that one's
// history and names the code. Its undo puts every one back, or refuses when a code was given to
// something else since (codes are unique per location) or its thing or place left the location.
// Nothing removed writes no event.
//
// Not open to tokens or MCP: no code write is (tokens/access.ts), and no tool edits codes.

const UUID = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

/** A shown Homebox code (`g`) on a live thing or place. */
const SHOWN = `g.source = 'homebox' AND g.code !~* '${UUID}'
  AND (EXISTS (SELECT 1 FROM public.things t WHERE t.id = g.thing_id AND t.deleted_at IS NULL)
       OR EXISTS (SELECT 1 FROM public.places p WHERE p.id = g.place_id AND p.deleted_at IS NULL))`;

export const HomeboxCodesView = z.object({
  codes: z.number().int(),
  things: z.number().int(),
  places: z.number().int(),
});
export type HomeboxCodesView = z.infer<typeof HomeboxCodesView>;

const Ids = z.array(z.uuid()).max(200);
export const RemoveHomeboxBody = z
  .strictObject({
    /** Every one in the location. */
    all: z.literal(true).optional(),
    /** With `all`, required: how many the confirmation said would go. */
    expected: z.number().int().min(0).optional(),
    thingIds: Ids.optional(),
    placeIds: Ids.optional(),
    /** With exactly one thing or place: only these of its codes (as stored, upper case). */
    codes: z.array(z.string().min(1).max(100)).min(1).max(50).optional(),
  })
  .refine((b) => (b.all === true) !== (b.thingIds !== undefined || b.placeIds !== undefined), {
    message: 'Send all: true, or the thingIds and placeIds to remove from.',
  })
  .refine((b) => (b.expected !== undefined) === (b.all === true), {
    message: 'all: true goes with expected, the count the confirmation showed, and only with it.',
  })
  .refine(
    (b) => b.codes === undefined || (b.thingIds?.length ?? 0) + (b.placeIds?.length ?? 0) === 1,
    { message: 'codes goes with exactly one thing or place.' },
  );
export type RemoveHomeboxBody = z.infer<typeof RemoveHomeboxBody>;

export const RemoveHomeboxResult = z.object({
  removed: z.number().int(),
  things: z.number().int(),
  places: z.number().int(),
});

/** One removed code, as the event stores it for its undo. */
type Removed = {
  code: string;
  collection: string;
  thing_id: string | null;
  place_id: string | null;
};

type Ctx = { tx: Tx; client: pg.PoolClient; scope: Scope; requestId: string };

/** How many shown Homebox codes the location's live things and places have: any member. */
export async function homeboxCodeCounts(
  client: pg.ClientBase,
  locationId: string,
): Promise<HomeboxCodesView> {
  await requireMembership(client, locationId);
  const { rows } = await client.query<HomeboxCodesView>(
    `SELECT count(*)::int AS codes, count(DISTINCT g.thing_id)::int AS things,
            count(DISTINCT g.place_id)::int AS places
       FROM public.legacy_codes g
      WHERE g.location_id = $1 AND ${SHOWN}`,
    [locationId],
  );
  return rows[0] ?? { codes: 0, things: 0, places: 0 };
}

const distinct = (ids: (string | null)[]) => [
  ...new Set(ids.filter((x): x is string => x !== null)),
];

/** Removes the location's shown Homebox codes (those of `body`'s things and places, if named). */
export async function removeHomeboxCodes(
  c: Ctx,
  locationId: string,
  body: RemoveHomeboxBody,
): Promise<z.infer<typeof RemoveHomeboxResult>> {
  const { role } = await requireMembership(c.client, locationId);
  requireCan(role, 'things.edit');
  const named = body.all !== true;
  const lower = (ids: string[] | undefined) => (ids ?? []).map((x) => x.toLowerCase());
  const { rows } = await c.client.query<Removed>(
    `DELETE FROM public.legacy_codes g
      WHERE g.location_id = $1 AND ${SHOWN}
        AND (NOT $2::boolean OR g.thing_id = ANY ($3::uuid[]) OR g.place_id = ANY ($4::uuid[]))
        AND ($5::text[] IS NULL OR g.code = ANY ($5::text[]))
      RETURNING g.code, g.source_collection AS collection, g.thing_id, g.place_id`,
    [locationId, named, lower(body.thingIds), lower(body.placeIds), body.codes ?? null],
  );
  if (body.expected !== undefined && rows.length !== body.expected) {
    // Thrown, so the transaction rolls back and nothing is removed.
    throw new AppError(
      'conflict',
      409,
      'The number of Homebox codes here has changed. Check it again.',
      { reason: 'count_changed', codes: rows.length },
    );
  }
  const things = distinct(rows.map((r) => r.thing_id));
  const places = distinct(rows.map((r) => r.place_id));
  // Exactly one thing or place named: the event is that one's (its history, its code named).
  const ids = [...(body.thingIds ?? []), ...(body.placeIds ?? [])];
  const one: { type: 'thing' | 'place'; id: string } | null =
    named && ids.length === 1
      ? { type: body.thingIds?.length ? 'thing' : 'place', id: (ids[0] as string).toLowerCase() }
      : null;
  if (rows.length > 0) {
    const removed = [...rows].sort((a, b) => a.code.localeCompare(b.code));
    // auditedMany: its subject rows go in batches, so thousands of things fit one event.
    await auditedMany(c.tx, [
      {
        locationId,
        actor: actorOf(c.scope),
        action: 'location.homebox_codes',
        entity: one ?? { type: 'location', id: locationId },
        ...(one?.type === 'thing' ? { rootThingId: one.id } : {}),
        before: { homebox_codes: removed },
        after: { homebox_codes: [] },
        subjects: things,
        requestId: c.requestId,
        undoableUntil: undoableUntil(),
      },
    ]);
  }
  return { removed: rows.length, things: things.length, places: places.length };
}

const removedOf = (v: unknown): Removed[] =>
  Array.isArray(v)
    ? v.filter(
        (r): r is Removed =>
          !!r &&
          typeof r === 'object' &&
          typeof (r as Removed).code === 'string' &&
          typeof (r as Removed).collection === 'string',
      )
    : [];

/** Undo: every removed code back on its thing or place, or none when one is taken now. */
async function undoHomeboxCodes(args: UndoArgs): Promise<void> {
  const { client, event } = args;
  const rows = removedOf(event.diff.homebox_codes?.before);
  if (rows.length === 0) throw conflict("This change can't be undone.");
  const codes = rows.map((r) => r.code);
  const { rows: taken } = await client.query<{ code: string }>(
    'SELECT DISTINCT code FROM public.legacy_codes WHERE location_id = $1 AND code = ANY ($2::text[])',
    [event.locationId, codes],
  );
  if (taken.length > 0) {
    throw conflict(
      `Can't undo: ${taken
        .map((r) => r.code)
        .slice(0, 5)
        .join(', ')} is on something else now.`,
    );
  }
  // A thing or place deleted for good since has no row to hold its code: the undo refuses.
  const { rows: missing } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM unnest($1::uuid[], $2::uuid[]) r(thing_id, place_id)
      WHERE (r.thing_id IS NOT NULL AND NOT EXISTS
               (SELECT 1 FROM public.things t WHERE t.id = r.thing_id AND t.location_id = $3))
         OR (r.place_id IS NOT NULL AND NOT EXISTS
               (SELECT 1 FROM public.places p WHERE p.id = r.place_id AND p.location_id = $3))`,
    [rows.map((r) => r.thing_id), rows.map((r) => r.place_id), event.locationId],
  );
  if ((missing[0]?.n ?? 0) > 0) throw undoConflict(['homebox_codes']);
  await client.query(
    `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, thing_id,
                                      place_id)
     SELECT $1, 'homebox', r.collection, r.code, r.thing_id, r.place_id
       FROM unnest($2::text[], $3::text[], $4::uuid[], $5::uuid[])
            r(collection, code, thing_id, place_id)`,
    [
      event.locationId,
      rows.map((r) => r.collection),
      codes,
      rows.map((r) => r.thing_id),
      rows.map((r) => r.place_id),
    ],
  );
  await args.audit({
    action: 'location.homebox_codes',
    entity: { type: event.entityType, id: event.entityId },
    ...(event.entityType === 'thing' ? { rootThingId: event.entityId } : {}),
    before: { homebox_codes: [] },
    after: { homebox_codes: rows },
    subjects: distinct(rows.map((r) => r.thing_id)),
  });
}

/** Registers the undo handler (called from codes/routes.ts). */
export function registerHomeboxCodesUndo(): void {
  registerUndo('location.homebox_codes', undoHomeboxCodes);
}
