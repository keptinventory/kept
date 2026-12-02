import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Loc, ok, own } from '../../test/things.js';

// Real sizes (#484): a thing's outside and inside, a place's inside and furniture's outside, a
// compartment's inside from its furniture, rack gear against its rack, the map's sized things, and
// Undo of each. Through the front door in the web contract's shapes.
//
// Ibrahim owns Home; Louis is a member and Talia a viewer there.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let talia: Person;
let home: Loc;

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  home = await createLocation(t, db, ibrahim, 'household', 'Home');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

afterAll(async () => {
  await t.app.close();
});

type Json = Record<string, unknown>;
const box = (w: number, d: number, h: number) => ({ w, d, h });

async function room(name: string, kindKey = 'room'): Promise<string> {
  return ok(
    await call(t, `/api/v1/locations/${home.id}/places`, {
      as: ibrahim,
      body: { name, kindKey },
    }),
    201,
  ).id as string;
}

const thingOf = (as: Person, id: string) => call(t, `/api/v1/things/${id}`, { as });
const placeOf = (as: Person, id: string) => call(t, `/api/v1/places/${id}`, { as });

async function patchThing(as: Person, id: string, body: Json) {
  const now = ok(await thingOf(ibrahim, id)) as unknown as { rowVersion: number };
  return call(t, `/api/v1/things/${id}`, {
    as,
    method: 'PATCH',
    headers: { 'if-match': String(now.rowVersion) },
    body,
  });
}

async function patchPlace(as: Person, id: string, body: Json) {
  const now = ok(await placeOf(ibrahim, id)) as unknown as { rowVersion: number };
  return call(t, `/api/v1/places/${id}`, {
    as,
    method: 'PATCH',
    headers: { 'if-match': String(now.rowVersion) },
    body,
  });
}

const undo = (eventHeader: unknown) =>
  call(t, `/api/v1/audit/${String(eventHeader ?? '').split(',')[0]}/undo`, {
    as: ibrahim,
    body: {},
  });

describe('a thing’s size', () => {
  it('is given on create and changed on edit, all three sides or none, and undone', async () => {
    const made = await createThing(t, louis, home, {
      name: 'Storage box',
      size: { outside: box(330, 380, 300), inside: box(310, 360, 280) },
    });
    expect(made.size).toEqual({ outside: box(330, 380, 300), inside: box(310, 360, 280) });

    // A partial size, a side out of range or in fractions of a millimetre: refused.
    for (const size of [
      { outside: { w: 330, d: 380 } },
      { outside: box(0, 380, 300) },
      { outside: box(330, 380, 50_001) },
      { outside: box(330.5, 380, 300) },
      { around: box(1, 1, 1) },
    ]) {
      expect((await patchThing(louis, made.id, { size })).statusCode, JSON.stringify(size)).toBe(
        400,
      );
    }

    const res = await patchThing(louis, made.id, { size: { outside: box(400, 300, 300) } });
    expect(ok(res).size).toEqual({ outside: box(400, 300, 300) });
    ok(await undo(res.headers['x-kept-audit-event']));
    expect(ok(await thingOf(talia, made.id)).size).toEqual({
      outside: box(330, 380, 300),
      inside: box(310, 360, 280),
    });

    // An empty size is no size.
    const cleared = await patchThing(louis, made.id, { size: {} });
    expect(ok(cleared).size).toBeNull();
    const [row] = await own<{ size: unknown }>(db, 'SELECT size FROM public.things WHERE id = $1', [
      made.id,
    ]);
    expect(row?.size).toBeNull();
    ok(await undo(cleared.headers['x-kept-audit-event']));
    expect(ok(await thingOf(talia, made.id)).size).toMatchObject({ outside: box(330, 380, 300) });
  });

  it('a viewer sees it and can’t change it', async () => {
    const made = await createThing(t, ibrahim, home, {
      name: 'Lamp',
      size: { outside: box(200, 200, 450) },
    });
    expect(ok(await thingOf(talia, made.id)).size).toEqual({ outside: box(200, 200, 450) });
    expect((await patchThing(talia, made.id, { size: null })).statusCode).toBe(403);
  });
});

describe('a place’s size and its inside', () => {
  it('a room or a floor has none: its size is its rectangle on the map', async () => {
    for (const kind of ['room', 'floor']) {
      const id = await room(`A ${kind}`, kind);
      const res = await patchPlace(louis, id, { size: { inside: box(4000, 3000, 2500) } });
      expect(res.statusCode, kind).toBe(400);
    }
  });

  it('a place’s own inside, given and undone', async () => {
    const cupboard = await room('Hall cupboard', 'closet');
    expect(ok(await placeOf(talia, cupboard)).inside).toBeNull();
    const res = await patchPlace(louis, cupboard, { size: { inside: box(900, 550, 2000) } });
    const view = ok(res);
    expect(view.size).toEqual({ inside: box(900, 550, 2000) });
    expect(view.inside).toEqual({ box: box(900, 550, 2000), from: 'own', furniture: null });
    expect((await patchPlace(louis, cupboard, { size: { inside: { w: 1 } } })).statusCode).toBe(
      400,
    );
    expect((await patchPlace(talia, cupboard, { size: null })).statusCode).toBe(403);
    ok(await undo(res.headers['x-kept-audit-event']));
    const back = ok(await placeOf(talia, cupboard));
    expect(back.size).toBeNull();
    expect(back.inside).toBeNull();
  });

  it('a cube shelf’s cube gets its inside from the furniture, and its own wins', async () => {
    const parentId = await room('Study');
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: ibrahim,
        body: { template: { builtin: 'cube_2x4' }, name: 'Kallax 01', parentId },
      }),
      201,
    ) as unknown as { place: { id: string }; compartments: { id: string }[] };
    const cube = made.compartments[0]?.id as string;
    // Nothing given: the cube shelf the map draws for it, 33 cm cubes 39 cm deep.
    expect(ok(await placeOf(talia, cube)).inside).toEqual({
      box: box(330, 390, 330),
      from: 'furniture',
      furniture: { id: made.place.id, name: 'Kallax 01' },
    });
    // The furniture's own outside wins over the drawing: 10 cm wider shares out 5 cm a cube.
    ok(await patchPlace(louis, made.place.id, { size: { outside: box(870, 390, 1470) } }));
    expect((ok(await placeOf(talia, cube)).inside as Json).box).toEqual(box(380, 390, 330));
    // And the cube's own inside wins over both.
    ok(await patchPlace(louis, cube, { size: { inside: box(330, 350, 330) } }));
    expect(ok(await placeOf(talia, cube)).inside).toEqual({
      box: box(330, 350, 330),
      from: 'own',
      furniture: null,
    });
  });

  it('a bookcase’s level comes from its outside, and none without one', async () => {
    const parentId = await room('Lounge');
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: ibrahim,
        body: { template: { builtin: 'bookcase' }, name: 'Billy', parentId },
      }),
      201,
    ) as unknown as { place: { id: string }; compartments: { id: string }[] };
    const shelf = made.compartments[0]?.id as string;
    expect(ok(await placeOf(talia, shelf)).inside).toBeNull();
    ok(await patchPlace(ibrahim, made.place.id, { size: { outside: box(800, 280, 2020) } }));
    expect((ok(await placeOf(talia, shelf)).inside as Json).box).toEqual(box(764, 276, 305));
  });
});

describe('a shelving unit on the map', () => {
  it('measures each shelf as the map draws the unit, not as a bookcase', async () => {
    const parentId = await room('Pantry');
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: ibrahim,
        body: { template: { builtin: 'shelving' }, name: 'Ivar', parentId },
      }),
      201,
    ) as unknown as { place: { id: string }; compartments: { id: string }[] };
    // Drawn as the shelving unit's first size, 90 × 50 × 180 cm with 4 shelves.
    await own(
      db,
      `INSERT INTO public.map_nodes (location_id, place_id, x_cm, z_cm, model)
       VALUES ($1, $2, 0, 0, 'shelving_unit')`,
      [home.id, made.place.id],
    );
    const [top, second] = made.compartments;
    expect((ok(await placeOf(talia, second?.id as string)).inside as Json).box).toEqual(
      box(830, 500, 546),
    );
    // What stands on the top shelf is given 40 cm at most.
    expect((ok(await placeOf(talia, top?.id as string)).inside as Json).box).toEqual(
      box(830, 500, 400),
    );
  });
});

describe('rack gear against its rack', () => {
  it('a 19-inch rack’s opening, and its depth once given', async () => {
    const parentId = await room('Server closet');
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: ibrahim,
        body: { template: { builtin: 'rack_19_wall_12' }, name: 'Rack 2', parentId },
      }),
      201,
    ) as unknown as { place: { id: string } };
    const rack = made.place.id;
    const sw = await createThing(t, ibrahim, home, {
      name: 'Switch',
      placeId: rack,
      size: { outside: box(440, 600, 44) },
    });
    const wide = await createThing(t, ibrahim, home, {
      name: 'Old panel',
      placeId: rack,
      size: { outside: box(482, 200, 44) },
    });
    const bare = await createThing(t, ibrahim, home, { name: 'Shelf', placeId: rack });
    let view = ok(await placeOf(talia, rack)) as unknown as {
      rack: { inside: unknown; gear: { id: string; size: unknown; fit: unknown }[] };
    };
    const gear = (id: string) => view.rack.gear.find((g) => g.id === id);
    expect(view.rack.inside).toBeNull();
    expect(gear(sw.id)?.fit).toEqual({ fits: true, turned: false });
    expect(gear(wide.id)?.fit).toEqual({ fits: false, turned: false, over: { w: 32 } });
    expect(gear(bare.id)).toMatchObject({ size: null, fit: null });

    ok(await patchPlace(louis, rack, { size: { inside: box(450, 550, 600) } }));
    view = ok(await placeOf(talia, rack)) as unknown as typeof view;
    expect(gear(sw.id)?.fit).toEqual({ fits: false, turned: false, over: { d: 50 } });
    // The thing page says so too; a move never waits on it.
    const page = ok(await thingOf(talia, sw.id)) as unknown as { rack: { fit: unknown } };
    expect(page.rack.fit).toEqual({ fits: false, turned: false, over: { d: 50 } });
  });
});

describe('a share link', () => {
  it('opens on a place with sized things, and shows no size: only its public fields', async () => {
    const shelf = await room('Shared shelf', 'closet');
    ok(await patchPlace(ibrahim, shelf, { size: { inside: box(901, 551, 2001) } }));
    await createThing(t, ibrahim, home, {
      name: 'Sized crate',
      placeId: shelf,
      size: { outside: box(4321, 3210, 2109), inside: box(4001, 3001, 2001) },
    });
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/share-links`, {
        as: ibrahim,
        body: { placeId: shelf },
      }),
      201,
    ) as unknown as { url: string };
    const token = new URL(made.url).pathname.slice('/s/'.length);
    const page = await t.app.inject({ method: 'GET', url: `/api/v1/shared/${token}` });
    expect(page.statusCode, page.body).toBe(200);
    expect(page.body).toContain('Sized crate');
    for (const leak of ['"size"', '"inside"', '"outside"', '4321', '901']) {
      expect(page.body).not.toContain(leak);
    }
  });
});

describe('the map', () => {
  it('carries a thing’s outside on its node', async () => {
    const den = await room('Den');
    const sofa = await createThing(t, ibrahim, home, {
      name: 'Sofa',
      placeId: den,
      size: { outside: box(2100, 900, 800) },
    });
    const rug = await createThing(t, ibrahim, home, { name: 'Rug', placeId: den });
    for (const [id, x] of [
      [sofa.id, 0],
      [rug.id, 300],
    ] as const) {
      await own(
        db,
        `INSERT INTO public.map_nodes (location_id, thing_id, x_cm, z_cm, model)
         VALUES ($1, $2, $3, 0, 'sofa')`,
        [home.id, id, x],
      );
    }
    const map = ok(await call(t, `/api/v1/locations/${home.id}/map`, { as: talia })) as unknown as {
      nodes: { id: string; size: unknown }[];
    };
    expect(map.nodes.find((n) => n.id === sofa.id)?.size).toEqual(box(2100, 900, 800));
    expect(map.nodes.find((n) => n.id === rug.id)?.size).toBeNull();
  });
});
