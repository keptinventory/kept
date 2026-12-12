import { beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, eventsOf, type Json, type Loc, ok, own } from '../../test/things.js';
import { placeOrderSql } from './order.js';

// #694 (1.14.16): the floors at the top of a location have an order you change
// (POST /api/v1/locations/:locationId/floors/reorder, "Order of the floors" on the location's
// page), a step up or down or, for a drag, onto another floor's place; and a place's own Custom
// order takes the same drag (POST /api/v1/places/:id/reorder with `to`). The rest of the top
// level stays A to Z. The map stacks the floors in this order: the first is the ground.

let db: TestDb;
let t: TestApp;
let ibrahim: Person; // owner
let louis: Person; // member
let talia: Person; // viewer
let home: Loc;

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  home = await createLocation(t, db, ibrahim, 'complete');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

async function newPlace(name: string, kindKey: string, parentId: string | null = null) {
  const res = await call(t, `/api/v1/locations/${home.id}/places`, {
    as: louis,
    body: { name, kindKey, ...(parentId ? { parentId } : {}) },
  });
  return ok(res, 201).id;
}

type Step = { direction: 'up' | 'down' } | { to: string };
const reorderFloors = (placeId: string, step: Step, as: Person = louis) =>
  call(t, `/api/v1/locations/${home.id}/floors/reorder`, { as, body: { placeId, ...step } });

type Node = { id: string; parentId: string | null; name: string; isUnplaced: boolean };
const topLevel = async () =>
  (
    ok(
      await call(t, `/api/v1/locations/${home.id}/places`, { as: louis, method: 'GET' }),
    ) as unknown as { places: Node[] }
  ).places
    .filter((p) => p.parentId === null && !p.isUnplaced)
    .map((p) => p.name);
const levels = async () =>
  (
    ok(
      await call(t, `/api/v1/locations/${home.id}/map`, { as: louis, method: 'GET' }),
    ) as unknown as { levels: { id: string | null; name: string | null }[] }
  ).levels.map((l) => l.name);

describe('the order of the floors at the top of a location', () => {
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    // Made top floor first, so the order they were made in is upside down.
    ids.attic = await newPlace('Attic', 'floor');
    ids.first = await newPlace('First floor', 'floor');
    ids.ground = await newPlace('Ground floor', 'floor');
    ids.kitchen = await newPlace('Kitchen', 'room');
    ids.bedroom = await newPlace('Bedroom', 'room', ids.first);
    ids.garden = await newPlace('Garden', 'zone');
  });

  // catalogue: POST /api/v1/locations/:locationId/floors/reorder
  it('moves a floor up, down and onto another, audited on the location, not undoable', async () => {
    expect(await topLevel()).toEqual(['Attic', 'First floor', 'Ground floor', 'Garden', 'Kitchen']);

    const up = ok(await reorderFloors(ids.ground as string, { direction: 'up' }));
    expect(up.order).toEqual([ids.attic, ids.ground, ids.first]);
    // A drag: Ground floor onto Attic's place, the first.
    const drag = ok(await reorderFloors(ids.ground as string, { to: ids.attic as string }));
    expect(drag.order).toEqual([ids.ground, ids.attic, ids.first]);
    const down = ok(await reorderFloors(ids.attic as string, { direction: 'down' }));
    expect(down.order).toEqual([ids.ground, ids.first, ids.attic]);

    // The tree, and the rest of the top level A to Z after the floors.
    expect(await topLevel()).toEqual(['Ground floor', 'First floor', 'Attic', 'Garden', 'Kitchen']);
    // The map stacks them in this order: the first is the ground. Rooms on no floor come first.
    expect(await levels()).toEqual([null, 'Ground floor', 'First floor', 'Attic']);

    const events = await eventsOf(db, home.id, home.id);
    const moves = events.filter((e) => e.action === 'location.floor_order');
    expect(moves).toHaveLength(3);
    const last = moves.at(-1);
    expect(last?.diff.order).toMatchObject({
      before: [ids.ground, ids.attic, ids.first],
      after: [ids.ground, ids.first, ids.attic],
    });
    expect(last?.diff.moved).toMatchObject({ after: ids.attic });
    // As a place's Move up / Move down: the opposite step is the undo.
    expect(last?.undoable_until).toBeNull();
    expect(last?.actor_id).toBe(louis.userId);

    // At an edge nothing moves, and nothing is written.
    const edge = ok(await reorderFloors(ids.ground as string, { direction: 'up' }));
    expect(edge.order).toEqual([ids.ground, ids.first, ids.attic]);
    expect(
      (await eventsOf(db, home.id, home.id)).filter((e) => e.action === 'location.floor_order'),
    ).toHaveLength(3);

    // The floors are numbered 0, 1, 2 in the order they show.
    const sorts = await own<{ id: string; sort: number }>(
      db,
      `SELECT id, sort FROM public.places WHERE location_id = $1 AND kind_key = 'floor'
          AND parent_id IS NULL ORDER BY sort`,
      [home.id],
    );
    expect(sorts.map((r) => [r.id, r.sort])).toEqual([
      [ids.ground, 0],
      [ids.first, 1],
      [ids.attic, 2],
    ]);
  });

  it('puts a new floor last', async () => {
    const roof = await newPlace('Roof', 'floor');
    expect((await topLevel()).slice(0, 4)).toEqual([
      'Ground floor',
      'First floor',
      'Attic',
      'Roof',
    ]);
    const back = ok(await reorderFloors(roof, { direction: 'up' }));
    expect(back.order).toEqual([ids.ground, ids.first, roof, ids.attic]);
  });

  it('refuses a place that is not a floor at the top, a viewer, and a step that is neither', async () => {
    // The rest of the top level is A to Z: a room there has no position.
    const room = await reorderFloors(ids.kitchen as string, { direction: 'up' });
    expect(room.statusCode, room.body).toBe(409);
    // A floor inside a place goes by that place's order (Order of the places here).
    const inside = await newPlace('Mezzanine', 'floor', ids.kitchen);
    expect((await reorderFloors(inside, { direction: 'up' })).statusCode).toBe(409);
    // Not onto a room either.
    expect(
      (await reorderFloors(ids.attic as string, { to: ids.garden as string })).statusCode,
    ).toBe(409);
    expect((await reorderFloors(home.unplacedId, { direction: 'down' })).statusCode).toBe(409);
    expect((await reorderFloors(ids.attic as string, { direction: 'up' }, talia)).statusCode).toBe(
      403,
    );
    const neither = await call(t, `/api/v1/locations/${home.id}/floors/reorder`, {
      as: louis,
      body: { placeId: ids.attic },
    });
    expect(neither.statusCode).toBe(400);
    const both = await call(t, `/api/v1/locations/${home.id}/floors/reorder`, {
      as: louis,
      body: { placeId: ids.attic, direction: 'up', to: ids.first },
    });
    expect(both.statusCode).toBe(400);
  });

  it('refuses a floor of another location as not found', async () => {
    const elsewhere = await createLocation(t, db, louis, 'complete');
    const theirs = ok(
      await call(t, `/api/v1/locations/${elsewhere.id}/places`, {
        as: louis,
        body: { name: 'Loft', kindKey: 'floor' },
      }),
      201,
    ).id;
    expect((await reorderFloors(theirs, { direction: 'up' })).statusCode).toBe(404);
  });
});

describe('a drag in a place in Custom order', () => {
  it('puts a place where another one was', async () => {
    const pantry = await newPlace('Pantry', 'room');
    const shelves: string[] = [];
    for (const n of ['Shelf 1', 'Shelf 2', 'Shelf 3'])
      shelves.push(await newPlace(n, 'zone', pantry));
    const [s1, s2, s3] = shelves as [string, string, string];
    const view = ok(await call(t, `/api/v1/places/${pantry}`, { as: louis, method: 'GET' }));
    ok(
      await call(t, `/api/v1/places/${pantry}`, {
        as: louis,
        method: 'PATCH',
        headers: { 'if-match': String((view as Json & { rowVersion: number }).rowVersion) },
        body: { childOrder: 'custom' },
      }),
    );
    const drag = ok(
      await call(t, `/api/v1/places/${pantry}/reorder`, {
        as: louis,
        body: { placeId: s3, to: s1 },
      }),
    );
    expect(drag.order).toEqual([s3, s1, s2]);
    const [event] = (await eventsOf(db, home.id, pantry)).slice(-1);
    expect(event?.action).toBe('place.reorder');
    expect(event?.diff.order).toMatchObject({ after: [s3, s1, s2] });
    // Onto a place that isn't there: not found.
    const away = await call(t, `/api/v1/places/${pantry}/reorder`, {
      as: louis,
      body: { placeId: s1, to: home.unplacedId },
    });
    expect(away.statusCode).toBe(404);
  });
});

// #734: a place that becomes a floor at the top of a location other than by being made one (its
// kind changed to Floor, moved to the top, or sent there by the trash or a restore) goes after the
// floors already there, as a new floor does, instead of keeping its old `sort` and taking the
// ground floor's place.
describe('a place that becomes a floor at the top goes last', () => {
  let flat: Loc;
  const ids: Record<string, string> = {};

  const make = async (name: string, kindKey: string, parentId: string | null = null) =>
    ok(
      await call(t, `/api/v1/locations/${flat.id}/places`, {
        as: louis,
        body: { name, kindKey, ...(parentId ? { parentId } : {}) },
      }),
      201,
    ).id;
  const patch = async (id: string, body: object) => {
    const view = ok(await call(t, `/api/v1/places/${id}`, { as: louis, method: 'GET' }));
    return ok(
      await call(t, `/api/v1/places/${id}`, {
        as: louis,
        method: 'PATCH',
        headers: { 'if-match': String((view as Json & { rowVersion: number }).rowVersion) },
        body,
      }),
    );
  };
  const trash = (id: string, body: object = {}) =>
    call(t, `/api/v1/places/${id}/trash`, { as: louis, body });
  /** The floors at the top, in the order the map stacks them. */
  const floors = async () =>
    (
      await own<{ id: string }>(
        db,
        `SELECT p.id FROM public.places p
          WHERE p.location_id = $1 AND p.parent_id IS NULL AND p.kind_key = 'floor'
            AND NOT p.is_unplaced AND p.deleted_at IS NULL
          ORDER BY ${placeOrderSql('p')}`,
        [flat.id],
      )
    ).map((r) => r.id);

  beforeAll(async () => {
    flat = await createLocation(t, db, ibrahim, 'complete', 'Flat');
    await join(db, flat.id, louis.userId, 'member');
    // Made before the floors, so it holds `sort` 0 and is older than all of them.
    ids.study = await make('Study', 'room');
    ids.ground = await make('Ground floor', 'floor');
    ids.first = await make('First floor', 'floor');
    ids.attic = await make('Attic', 'floor');
  });

  it('a room changed to a floor (the place form, PATCH) goes after the floors', async () => {
    expect(await floors()).toEqual([ids.ground, ids.first, ids.attic]);
    await patch(ids.study as string, { kindKey: 'floor' });
    expect(await floors()).toEqual([ids.ground, ids.first, ids.attic, ids.study]);
    // A rename, or any change that isn't to its kind or parent, keeps its position.
    await patch(ids.ground as string, { name: 'Ground' });
    expect(await floors()).toEqual([ids.ground, ids.first, ids.attic, ids.study]);
  });

  it('a floor moved to the top from inside a place goes after the floors', async () => {
    const annex = await make('Annex', 'zone');
    // A floor inside a place holds `sort` 0 there: at the top it would tie with the ground.
    const annexFloor = await make('Annex floor', 'floor', annex);
    await patch(annexFloor, { parentId: null });
    expect((await floors()).at(-1)).toBe(annexFloor);
  });

  it('a floor the trash moves to the top goes after the floors', async () => {
    const wing = await make('Wing', 'zone');
    const wingFloor = await make('Wing floor', 'floor', wing);
    ok(await trash(wing, { contents: 'move' }));
    expect((await floors()).at(-1)).toBe(wingFloor);
  });

  it('a floor restored to the top, its place still in the trash, goes after the floors', async () => {
    const tower = await make('Tower', 'zone');
    const towerFloor = await make('Tower floor', 'floor', tower);
    ok(await trash(towerFloor));
    ok(await trash(tower));
    ok(await call(t, `/api/v1/places/${towerFloor}/restore`, { as: louis, method: 'POST' }));
    expect((await floors()).at(-1)).toBe(towerFloor);
  });

  describe('Undo of a trash that kept the contents puts them back in their Custom order', () => {
    /** A top-level Building in Custom order: Ground floor, Lobby, Upper floor, in that order. */
    const building = async () => {
      const b = await make('Building', 'zone');
      const ground = await make('Ground', 'floor', b);
      const lobby = await make('Lobby', 'room', b);
      const upper = await make('Upper', 'floor', b);
      await patch(b, { childOrder: 'custom' });
      await own(
        db,
        `UPDATE public.places SET sort = CASE id WHEN $1 THEN 0 WHEN $2 THEN 1 ELSE 2 END
          WHERE id = ANY (ARRAY[$1, $2, $3]::uuid[])`,
        [ground, lobby, upper],
      );
      return { b, order: [ground, lobby, upper] };
    };
    const inside = async (parent: string) =>
      (
        await own<{ id: string }>(
          db,
          `SELECT p.id FROM public.places p WHERE p.parent_id = $1 AND p.deleted_at IS NULL
            ORDER BY ${placeOrderSql('p')}`,
          [parent],
        )
      ).map((r) => r.id);
    const undo = (eventId: string) =>
      call(t, `/api/v1/audit/${eventId}/undo`, { as: louis, body: {} });

    it('restores each place’s position, after the trash sent the floors to the top', async () => {
      const { b, order } = await building();
      expect(await inside(b)).toEqual(order);
      const res = await trash(b, { contents: 'move' });
      ok(res);
      // At the top, Ground and Upper went after the floors already there (#734).
      expect((await floors()).slice(-2)).toEqual([order[0], order[2]]);
      ok(await undo(res.headers['x-kept-audit-event'] as string));
      expect(await inside(b)).toEqual(order);
    });

    it('still undoes a trash recorded before positions were (1.14.15): back in, by parent', async () => {
      const { b, order } = await building();
      const res = await trash(b, { contents: 'move' });
      ok(res);
      const eventId = res.headers['x-kept-audit-event'] as string;
      const [row] = await own<{ keys: string[] }>(
        db,
        'SELECT array(SELECT jsonb_object_keys(diff)) AS keys FROM public.audit_events WHERE id = $1',
        [eventId],
      );
      expect(row?.keys).toEqual(expect.arrayContaining(['moved_place_ids', 'moved_place_sorts']));
      // The audit row as 1.14.15 wrote it: the ids moved out, no positions.
      await own(
        db,
        `UPDATE public.audit_events SET diff = diff - 'moved_place_sorts' WHERE id = $1`,
        [eventId],
      );
      ok(await undo(eventId));
      expect((await inside(b)).sort()).toEqual([...order].sort());
    });
  });

  it('a floor the trash’s Undo puts at the top, its place still in the trash, goes after the floors', async () => {
    const barn = await make('Barn', 'zone');
    const barnFloor = await make('Barn floor', 'floor', barn);
    const res = await trash(barnFloor);
    ok(res);
    ok(await trash(barn));
    ok(
      await call(t, `/api/v1/audit/${res.headers['x-kept-audit-event'] as string}/undo`, {
        as: louis,
        body: {},
      }),
    );
    expect((await floors()).at(-1)).toBe(barnFloor);
  });
});
