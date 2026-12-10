import { beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, eventsOf, type Json, type Loc, ok, own } from '../../test/things.js';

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
