import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, eventsOf, type Loc, ok, own } from '../../test/things.js';

// A trashed place gives up its own codes at once (#436, point 4): the place, and every place
// trashed with it (what was inside it, its compartments), so the same code can go on something
// else straight away. The place's trash event records which codes each place freed; Restore and
// Undo take back each one nobody has used since, and say which they couldn't.
//
// The household: Ibrahim owns Home.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let home: Loc;

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  home = await createLocation(t, db, ibrahim, 'household', 'Home');
});

afterAll(async () => {
  await t.app.close();
});

const auditIds = (res: LightMyRequestResponse) =>
  String(res.headers['x-kept-audit-event'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

let serial = 0;
async function newPlace(
  name: string,
  parentId: string | null = null,
  kindKey = parentId ? 'zone' : 'room',
): Promise<string> {
  serial += 1;
  return ok(
    await call(t, `/api/v1/locations/${home.id}/places`, {
      as: ibrahim,
      body: { name: `${name} ${serial}`, kindKey, parentId },
    }),
    201,
  ).id as string;
}

const giveCode = (kind: 'place' | 'thing', id: string, code: string) =>
  call(t, `/api/v1/${kind}s/${id}/codes`, { as: ibrahim, body: { code } });

const trash = (id: string, body: object = {}) =>
  call(t, `/api/v1/places/${id}/trash`, { as: ibrahim, body });
const restore = (id: string) => call(t, `/api/v1/places/${id}/restore`, { as: ibrahim, body: {} });
const undo = (eventId: string) =>
  call(t, `/api/v1/audit/${eventId}/undo`, { as: ibrahim, body: {} });

/** The own codes on a place, sorted. */
const codesOn = async (placeId: string) =>
  (
    await own<{ code: string }>(
      db,
      `SELECT code FROM public.legacy_codes
        WHERE place_id = $1 AND source = 'own' ORDER BY code`,
      [placeId],
    )
  ).map((r) => r.code);

const trashEvent = async (placeId: string) =>
  (await eventsOf(db, home.id, placeId)).filter((e) => e.action === 'place.trash').at(-1);

describe('trashing a place frees its own codes', () => {
  it('frees them at once, records them per place, and the code can go on a new place', async () => {
    const shelf = await newPlace('Shelf');
    ok(await giveCode('place', shelf, 'SH-01'), 201);
    ok(await giveCode('place', shelf, 'SH-02'), 201);
    ok(await trash(shelf));
    expect(await codesOn(shelf)).toEqual([]);
    const event = await trashEvent(shelf);
    expect(event?.diff.own_codes).toMatchObject({ before: ['SH-01', 'SH-02'], after: [] });
    expect(event?.diff.freed_codes?.after).toEqual({ [shelf]: ['SH-01', 'SH-02'] });
    // The same code, on something new, at once.
    const again = await newPlace('Shelf again');
    ok(await giveCode('place', again, 'SH-01'), 201);
    expect(await codesOn(again)).toEqual(['SH-01']);
  });

  it('frees the codes of the places trashed with it, and Restore takes them all back', async () => {
    const room = await newPlace('Study');
    const desk = await newPlace('Desk', room);
    const drawer = await newPlace('Drawer', desk);
    ok(await giveCode('place', room, 'ST-1'), 201);
    ok(await giveCode('place', desk, 'ST-2'), 201);
    ok(await giveCode('place', drawer, 'ST-3'), 201);
    ok(await trash(room, { contents: 'trash' }));
    expect([
      ...(await codesOn(room)),
      ...(await codesOn(desk)),
      ...(await codesOn(drawer)),
    ]).toEqual([]);
    expect((await trashEvent(room))?.diff.freed_codes?.after).toEqual({
      [room]: ['ST-1'],
      [desk]: ['ST-2'],
      [drawer]: ['ST-3'],
    });
    // Restoring through a place inside the batch brings back the whole batch, codes and all.
    const back = ok(await restore(drawer));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(room)).toEqual(['ST-1']);
    expect(await codesOn(desk)).toEqual(['ST-2']);
    expect(await codesOn(drawer)).toEqual(['ST-3']);
    const restored = (await eventsOf(db, home.id, drawer)).filter(
      (e) => e.action === 'place.restore',
    );
    expect(restored.at(-1)?.diff.own_codes).toMatchObject({
      before: [],
      after: ['ST-1', 'ST-2', 'ST-3'],
    });
  });

  it('a place moved out of the trashed one keeps its codes', async () => {
    const room = await newPlace('Hall');
    const hook = await newPlace('Hook', room);
    ok(await giveCode('place', room, 'HA-1'), 201);
    ok(await giveCode('place', hook, 'HA-2'), 201);
    ok(await trash(room, { contents: 'move' }));
    expect(await codesOn(room)).toEqual([]);
    expect(await codesOn(hook)).toEqual(['HA-2']);
  });

  it('Restore says which codes it could not take back, and takes back the rest', async () => {
    const box = await newPlace('Cupboard');
    ok(await giveCode('place', box, 'CU-1'), 201);
    ok(await giveCode('place', box, 'CU-2'), 201);
    ok(await trash(box));
    const drill = await createThing(t, ibrahim, home, { name: 'Drill' });
    ok(await giveCode('thing', drill.id, 'CU-1'), 201);
    const back = ok(await restore(box));
    expect(back.codesNotTakenBack).toEqual(['CU-1']);
    expect(await codesOn(box)).toEqual(['CU-2']);
    const [onDrill] = await own<{ thing_id: string }>(
      db,
      `SELECT thing_id FROM public.legacy_codes WHERE location_id = $1 AND code = 'CU-1'`,
      [home.id],
    );
    expect(onDrill?.thing_id).toBe(drill.id);
  });

  it('says nothing of the codes of a place deleted for good since', async () => {
    const room = await newPlace('Loft');
    const crate = await newPlace('Crate', room);
    ok(await giveCode('place', room, 'LO-1'), 201);
    ok(await giveCode('place', crate, 'LO-2'), 201);
    ok(await trash(room, { contents: 'trash' }));
    expect(
      (await call(t, `/api/v1/places/${crate}`, { as: ibrahim, method: 'DELETE' })).statusCode,
    ).toBe(204);
    const back = ok(await restore(room));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(room)).toEqual(['LO-1']);
  });

  it('reads only the trash event that stamped the batch, not another naming it', async () => {
    const shelf = await newPlace('Rack');
    ok(await giveCode('place', shelf, 'RK-1'), 201);
    ok(await trash(shelf));
    // The same batch named by an event a day away is not this trash.
    const event = await trashEvent(shelf);
    await own(db, `UPDATE public.audit_events SET at = at - interval '1 day' WHERE id = $1`, [
      event?.id,
    ]);
    ok(await restore(shelf));
    expect(await codesOn(shelf)).toEqual([]);
  });

  it('furniture trashed with its empty compartments frees every code, and Restore takes them back', async () => {
    const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: { builtin: 'chest' },
        name: 'Tallboy',
        count: 2,
        code: 'TB',
        codePattern: '{parent}-{n}',
      },
    });
    const out = ok(res, 201) as unknown as {
      place: { id: string };
      compartments: { id: string; n: number }[];
    };
    const drawers = [...out.compartments].sort((a, b) => a.n - b.n).map((c) => c.id);
    const [d1, d2] = drawers as [string, string];
    ok(await trash(out.place.id));
    expect([
      ...(await codesOn(out.place.id)),
      ...(await codesOn(d1)),
      ...(await codesOn(d2)),
    ]).toEqual([]);
    expect((await trashEvent(out.place.id))?.diff.freed_codes?.after).toEqual({
      [out.place.id]: ['TB'],
      [d1]: ['TB-1'],
      [d2]: ['TB-2'],
    });
    const back = ok(await restore(out.place.id));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(out.place.id)).toEqual(['TB']);
    expect(await codesOn(d1)).toEqual(['TB-1']);
    expect(await codesOn(d2)).toEqual(['TB-2']);
  });

  it('the trash list restores a place batch through one of its things, codes and all', async () => {
    const shelf = await newPlace('Pantry');
    ok(await giveCode('place', shelf, 'PA-1'), 201);
    const jar = await createThing(t, ibrahim, home, { name: 'Jar', placeId: shelf });
    ok(await trash(shelf, { contents: 'trash' }));
    const back = ok(await call(t, `/api/v1/things/${jar.id}/restore`, { as: ibrahim, body: {} }));
    expect(back.restored).toEqual(expect.arrayContaining([shelf, jar.id]));
    expect(await codesOn(shelf)).toEqual(['PA-1']);
  });
});

describe('Undo of a trash', () => {
  it('takes back the codes nobody used since, and says which it could not', async () => {
    const room = await newPlace('Attic');
    const chest = await newPlace('Chest', room);
    ok(await giveCode('place', room, 'AT-1'), 201);
    ok(await giveCode('place', chest, 'AT-2'), 201);
    const res = await trash(room, { contents: 'trash' });
    ok(res);
    const [eventId] = auditIds(res);
    const other = await newPlace('Garage shelf');
    ok(await giveCode('place', other, 'AT-2'), 201);
    const done = ok(await undo(eventId as string));
    expect(done.codesNotTakenBack).toEqual(['AT-2']);
    expect(await codesOn(room)).toEqual(['AT-1']);
    expect(await codesOn(chest)).toEqual([]);
    expect(await codesOn(other)).toEqual(['AT-2']);
    const undone = (await eventsOf(db, home.id, room)).filter((e) => e.undo_of === eventId);
    expect(undone[0]?.diff.own_codes).toMatchObject({ before: [], after: ['AT-1'] });
  });

  it('takes them all back when they are still free', async () => {
    const shelf = await newPlace('Shed');
    ok(await giveCode('place', shelf, 'SD-1'), 201);
    const res = await trash(shelf);
    const [eventId] = auditIds(res);
    const done = ok(await undo(eventId as string));
    expect(done.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(shelf)).toEqual(['SD-1']);
  });
});

describe('Undo of a place made', () => {
  it('frees its codes as a trash does, and Restore takes them back', async () => {
    const res = await call(t, `/api/v1/locations/${home.id}/places`, {
      as: ibrahim,
      body: { name: 'Attic floor', kindKey: 'floor' },
    });
    const floor = ok(res, 201).id as string;
    // Made with its size, so its create has an Undo (#372).
    const made = await call(t, `/api/v1/locations/${home.id}/places`, {
      as: ibrahim,
      body: { name: 'Nook', kindKey: 'room', parentId: floor, map: { w: 200, d: 200 } },
    });
    const nook = ok(made, 201).id as string;
    const [eventId] = auditIds(made);
    // A code that came with it, written with no event of its own (an Undo is refused once the
    // place changed since).
    await own(
      db,
      `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
       VALUES ($1, 'own', '', 'NK-1', $2)`,
      [home.id, nook],
    );
    ok(await undo(eventId as string));
    expect(await codesOn(nook)).toEqual([]);
    expect((await trashEvent(nook))?.diff.freed_codes?.after).toEqual({ [nook]: ['NK-1'] });
    ok(await restore(nook));
    expect(await codesOn(nook)).toEqual(['NK-1']);
  });
});

describe('a trash recorded before codes were freed', () => {
  /** A trash as 1.14.15 recorded it: the codes stayed on the place, the event has no field. */
  async function oldTrash(code: string) {
    const shelf = await newPlace('Old shelf');
    ok(await giveCode('place', shelf, code), 201);
    const res = await trash(shelf);
    const [eventId] = auditIds(res);
    await own(
      db,
      `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
       VALUES ($1, 'own', '', $2, $3)`,
      [home.id, code, shelf],
    );
    await own(
      db,
      `UPDATE public.audit_events SET diff = diff - 'freed_codes' - 'own_codes' WHERE id = $1`,
      [eventId],
    );
    return { shelf, eventId: eventId as string };
  }

  it('restores, its codes still on it', async () => {
    const { shelf } = await oldTrash('OLD-1');
    const back = ok(await restore(shelf));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(shelf)).toEqual(['OLD-1']);
  });

  it('undoes, its codes still on it', async () => {
    const { shelf, eventId } = await oldTrash('OLD-2');
    const done = ok(await undo(eventId));
    expect(done.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(shelf)).toEqual(['OLD-2']);
  });
});

describe('furniture made from a template, undone', () => {
  it('Restore from the Trash takes back the codes the Undo freed', async () => {
    const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: { builtin: 'chest' },
        name: 'Dresser',
        count: 2,
        code: 'DR',
        codePattern: '{parent}-{n}',
      },
    });
    const out = ok(res, 201) as unknown as {
      place: { id: string };
      compartments: { id: string; n: number }[];
    };
    const [eventId] = auditIds(res);
    ok(await undo(eventId as string));
    expect(await codesOn(out.place.id)).toEqual([]);
    const event = await trashEvent(out.place.id);
    const drawers = [...out.compartments].sort((a, b) => a.n - b.n).map((c) => c.id);
    expect(event?.diff.freed_codes?.after).toEqual({
      [out.place.id]: ['DR'],
      [drawers[0] as string]: ['DR-1'],
      [drawers[1] as string]: ['DR-2'],
    });
    const back = ok(await restore(out.place.id));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(out.place.id)).toEqual(['DR']);
    expect(await codesOn(drawers[0] as string)).toEqual(['DR-1']);
    expect(await codesOn(drawers[1] as string)).toEqual(['DR-2']);
  });
});

describe('compartments a layout change took out', () => {
  it('Restore from the Trash takes back the codes the change freed', async () => {
    const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: { builtin: 'chest' },
        name: 'Tallboy',
        count: 3,
        code: 'TLB',
        codePattern: '{parent}-{n}',
      },
    });
    const out = ok(res, 201) as unknown as {
      place: { id: string };
      compartments: { id: string; n: number }[];
    };
    const drawers = [...out.compartments].sort((a, b) => a.n - b.n).map((c) => c.id);
    const third = drawers[2] as string;
    ok(
      await call(t, `/api/v1/places/${out.place.id}/change-layout`, {
        as: ibrahim,
        body: {
          from: { columns: 1, rows: 3 },
          kind: 'drawers',
          rows: [1, 2],
          cols: [1],
          renumber: false,
        },
      }),
    );
    expect(await codesOn(third)).toEqual([]);
    // The Trash says who took it out, as for a place trashed on its own.
    const listed = ok(
      await call(t, '/api/v1/trash', { as: ibrahim, method: 'GET' }),
    ) as unknown as {
      items: { id: string; deletedBy: { id: string } | null }[];
    };
    expect(listed.items.find((i) => i.id === third)?.deletedBy).toMatchObject({
      id: ibrahim.userId,
    });
    const back = ok(await restore(third));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(third)).toEqual(['TLB-3']);
    // It comes back as a plain place inside the chest, not a drawer of its grid.
    const [row] = await own<{ live: boolean; cell: unknown; parent_id: string }>(
      db,
      'SELECT deleted_at IS NULL AS live, cell, parent_id FROM public.places WHERE id = $1',
      [third],
    );
    expect(row).toEqual({ live: true, cell: null, parent_id: out.place.id });
  });
});

describe('compartments the Undo of a layout change or a split took out', () => {
  const compartmentsOf = async (furniture: string) =>
    own<{ id: string; row: number; col: number }>(
      db,
      `SELECT id, (cell->>'row')::int AS row, (cell->>'col')::int AS col FROM public.places
        WHERE parent_id = $1 AND deleted_at IS NULL ORDER BY sort`,
      [furniture],
    );
  const lastEvent = async (furniture: string, action: string) =>
    (await eventsOf(db, home.id, furniture)).filter((e) => e.action === action).at(-1);

  it('a new compartment the change made: Restore from the Trash takes back its code', async () => {
    const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: { builtin: 'chest' },
        name: 'Lowboy',
        count: 2,
        code: 'LWB',
        codePattern: '{parent}-{n}',
      },
    });
    const out = ok(res, 201) as unknown as {
      place: { id: string };
      compartments: { id: string }[];
    };
    const old = new Set(out.compartments.map((c) => c.id));
    const changed = await call(t, `/api/v1/places/${out.place.id}/change-layout`, {
      as: ibrahim,
      body: {
        from: { columns: 1, rows: 2 },
        kind: 'drawers',
        rows: [1, 2, null],
        cols: [1],
        renumber: false,
      },
    });
    ok(changed);
    const added = (await compartmentsOf(out.place.id)).find((c) => !old.has(c.id))?.id as string;
    expect(await codesOn(added)).toEqual(['LWB-3']);

    ok(await undo(auditIds(changed)[0] as string));
    expect(await codesOn(added)).toEqual([]);
    const event = await lastEvent(out.place.id, 'place.change_layout');
    expect(event?.diff.removed_batch?.after).toEqual(expect.any(String));
    expect(event?.diff.freed_codes?.after).toEqual({ [added]: ['LWB-3'] });

    const back = ok(await restore(added));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(added)).toEqual(['LWB-3']);
  });

  it('a change that only took a row out: its Undo trashes nothing, so records no batch', async () => {
    const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: { builtin: 'chest' },
        name: 'Highboy',
        count: 3,
        code: 'HGB',
        codePattern: '{parent}-{n}',
      },
    });
    const out = ok(res, 201) as unknown as {
      place: { id: string };
      compartments: { id: string; n: number }[];
    };
    const third = [...out.compartments].sort((a, b) => a.n - b.n)[2]?.id as string;
    const changed = await call(t, `/api/v1/places/${out.place.id}/change-layout`, {
      as: ibrahim,
      body: {
        from: { columns: 1, rows: 3 },
        kind: 'drawers',
        rows: [1, 2],
        cols: [1],
        renumber: false,
      },
    });
    ok(changed);
    expect(await codesOn(third)).toEqual([]);

    const changeId = auditIds(changed)[0] as string;
    ok(await undo(changeId));
    // The Undo brings the drawer back with its code and takes nothing out.
    expect(await codesOn(third)).toEqual(['HGB-3']);
    const event = await lastEvent(out.place.id, 'place.change_layout');
    expect(event?.undo_of).toBe(changeId);
    expect(event?.diff.removed_batch).toBeUndefined();
    expect(event?.diff.freed_codes).toBeUndefined();
  });

  it('a new piece the split made: Restore from the Trash takes back its code', async () => {
    const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: { builtin: 'cube_2x2' },
        name: 'Cube unit',
        code: 'CBU',
        codePattern: '{parent}-F{col:02}{row:02}',
      },
    });
    const out = ok(res, 201) as unknown as { place: { id: string } };
    const unit = out.place.id;
    const top = (await compartmentsOf(unit)).filter((c) => c.row === 1);
    expect(top).toHaveLength(2);
    ok(
      await call(t, `/api/v1/places/${unit}/merge-compartments`, {
        as: ibrahim,
        body: { compartmentIds: top.map((c) => c.id) },
      }),
    );
    // A column added inside the merged compartment: it grows over the new cell, which no part
    // recorded.
    ok(
      await call(t, `/api/v1/places/${unit}/change-layout`, {
        as: ibrahim,
        body: {
          from: { columns: 2, rows: 2 },
          kind: 'grid',
          rows: [1, 2],
          cols: [1, null, 2],
          renumber: true,
        },
      }),
    );
    // Every place it had: the split brings the merged part back, and makes a new piece.
    const before = new Set([...top, ...(await compartmentsOf(unit))].map((c) => c.id));
    const merged = (await compartmentsOf(unit)).find((c) => c.row === 1 && c.col === 1)?.id;
    const split = await call(t, `/api/v1/places/${unit}/split-compartment`, {
      as: ibrahim,
      body: { compartmentId: merged },
    });
    ok(split);
    const piece = (await compartmentsOf(unit)).find((c) => !before.has(c.id))?.id as string;
    expect(await codesOn(piece)).toEqual(['CBU-F0201']);

    ok(await undo(auditIds(split)[0] as string));
    expect(await codesOn(piece)).toEqual([]);
    const event = await lastEvent(unit, 'place.split');
    expect(event?.diff.freed_codes?.after).toEqual({ [piece]: ['CBU-F0201'] });
    // The Trash names who took it out, as for a place trashed on its own.
    const listed = ok(
      await call(t, '/api/v1/trash', { as: ibrahim, method: 'GET' }),
    ) as unknown as { items: { id: string; deletedBy: { id: string } | null }[] };
    expect(listed.items.find((i) => i.id === piece)?.deletedBy).toMatchObject({
      id: ibrahim.userId,
    });

    const back = ok(await restore(piece));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(piece)).toEqual(['CBU-F0201']);
  });
});

describe('compartments the Undo of Add compartments trashed', () => {
  it('Restore gives back a code unless something else has it by then, and brings back a plain place', async () => {
    const cupboard = await newPlace('Cupboard', null, 'closet');
    ok(await giveCode('place', cupboard, 'UCB'), 201);
    const added = await call(t, `/api/v1/places/${cupboard}/add-compartments`, {
      as: ibrahim,
      body: { template: { builtin: 'chest' }, count: 3, codePattern: '{parent}-{n}' },
    });
    ok(added);
    const kids = await own<{ id: string; name: string }>(
      db,
      'SELECT id, name FROM public.places WHERE parent_id = $1 ORDER BY sort, name',
      [cupboard],
    );
    expect(kids).toHaveLength(3);
    const [first, second] = kids.map((k) => k.id) as [string, string];
    expect(await codesOn(first)).toEqual(['UCB-1']);

    ok(await undo(auditIds(added)[0] as string));
    expect(await codesOn(first)).toEqual([]);
    // The undo's event records the batch and the codes by place, and the Trash names who did it.
    const event = (await eventsOf(db, home.id, cupboard))
      .filter((e) => e.action === 'place.add_compartments')
      .at(-1);
    expect(event?.diff.freed_codes?.after).toEqual({
      [first]: ['UCB-1'],
      [second]: ['UCB-2'],
      [kids[2]?.id as string]: ['UCB-3'],
    });
    const listed = ok(
      await call(t, '/api/v1/trash', { as: ibrahim, method: 'GET' }),
    ) as unknown as { items: { id: string; deletedBy: { id: string } | null }[] };
    expect(listed.items.find((i) => i.id === first)?.deletedBy).toMatchObject({
      id: ibrahim.userId,
    });

    // The same code goes on something else meanwhile: Restore names it and keeps the rest.
    const other = await newPlace('Other');
    ok(await giveCode('place', other, 'UCB-1'), 201);
    const back = ok(await restore(first));
    expect(back.codesNotTakenBack).toEqual(['UCB-1']);
    expect(await codesOn(first)).toEqual([]);
    // The batch comes back whole: the other two get their codes back at once, as plain places.
    expect(await codesOn(second)).toEqual(['UCB-2']);
    expect(await codesOn(kids[2]?.id as string)).toEqual(['UCB-3']);
    const rows = await own<{ live: boolean; cell: unknown; parent_id: string }>(
      db,
      'SELECT deleted_at IS NULL AS live, cell, parent_id FROM public.places WHERE parent_id = $1',
      [cupboard],
    );
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r).toEqual({ live: true, cell: null, parent_id: cupboard });
  });
});

describe('a plain place that was given compartments, then trashed', () => {
  it('takes its compartments and every code with it, and Restore brings them back as they were', async () => {
    const cupboard = await newPlace('Trash cupboard', null, 'closet');
    ok(await giveCode('place', cupboard, 'TCB'), 201);
    ok(
      await call(t, `/api/v1/places/${cupboard}/add-compartments`, {
        as: ibrahim,
        body: { template: { builtin: 'chest' }, count: 2, codePattern: '{parent}-{n}' },
      }),
    );
    const kids = await own<{ id: string }>(
      db,
      'SELECT id FROM public.places WHERE parent_id = $1 ORDER BY sort',
      [cupboard],
    );
    const [d1, d2] = kids.map((k) => k.id) as [string, string];
    ok(await trash(cupboard));
    const gone = await own<{ live: boolean }>(
      db,
      'SELECT deleted_at IS NULL AS live FROM public.places WHERE id = ANY ($1::uuid[])',
      [[cupboard, d1, d2]],
    );
    expect(gone).toEqual([{ live: false }, { live: false }, { live: false }]);
    const left = [...(await codesOn(cupboard)), ...(await codesOn(d1)), ...(await codesOn(d2))];
    expect(left).toEqual([]);
    expect((await trashEvent(cupboard))?.diff.freed_codes?.after).toEqual({
      [cupboard]: ['TCB'],
      [d1]: ['TCB-1'],
      [d2]: ['TCB-2'],
    });
    const back = ok(await restore(cupboard));
    expect(back.codesNotTakenBack).toBeUndefined();
    expect(await codesOn(cupboard)).toEqual(['TCB']);
    expect(await codesOn(d1)).toEqual(['TCB-1']);
    expect(await codesOn(d2)).toEqual(['TCB-2']);
    // Still compartments: the cell and the layout came back with them.
    const cells = await own<{ cell: unknown }>(
      db,
      'SELECT cell FROM public.places WHERE parent_id = $1 AND deleted_at IS NULL',
      [cupboard],
    );
    expect(cells).toHaveLength(2);
    for (const r of cells) expect(r.cell).not.toBeNull();
  });
});
