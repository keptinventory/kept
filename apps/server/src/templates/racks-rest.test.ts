import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Loc, ok, own } from '../../test/things.js';

// The rest of racks (#484): unit addresses (`RACK1-U12`) in scan and search, a place drawn as a
// rack shape set up as a rack, a rack's units and numbering changed after it was made (and
// undone), and what the offline snapshot carries for the rack view. Through the front door.
//
// Ibrahim owns Home; Louis is a member and Talia a viewer there. Alfred has a home of his own.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let talia: Person;
let alfred: Person;
let home: Loc;
let garage: Loc;

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'household', 'Home');
  garage = await createLocation(t, db, ibrahim, 'household', 'Garage');
  await createLocation(t, db, alfred, 'household', 'Family home');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

afterAll(async () => {
  await t.app.close();
});

type Json = Record<string, unknown>;

async function room(name: string, loc: Loc = home): Promise<string> {
  return ok(
    await call(t, `/api/v1/locations/${loc.id}/places`, {
      as: ibrahim,
      body: { name, kindKey: 'room' },
    }),
    201,
  ).id as string;
}

async function makeRack(name: string, body: Json = {}, loc: Loc = home): Promise<string> {
  const parentId = await room(`${name} room`, loc);
  const res = ok(
    await call(t, `/api/v1/locations/${loc.id}/places/from-template`, {
      as: ibrahim,
      body: { template: { builtin: 'rack_19_wall_12' }, name, parentId, ...body },
    }),
    201,
  );
  return (res.place as { id: string }).id;
}

const thing = async (name: string, placeId: string, body: Json = {}, loc: Loc = home) =>
  (await createThing(t, ibrahim, loc, { name, placeId, ...body })) as {
    id: string;
    shortCode: string;
  };

const version = async (path: string) =>
  (ok(await call(t, path, { as: ibrahim })) as unknown as { rowVersion: number }).rowVersion;

const patchThing = async (id: string, body: Json) =>
  ok(
    await call(t, `/api/v1/things/${id}`, {
      as: ibrahim,
      method: 'PATCH',
      headers: { 'if-match': String(await version(`/api/v1/things/${id}`)) },
      body,
    }),
  );

const patchPlace = async (as: Person, id: string, body: Json) =>
  call(t, `/api/v1/places/${id}`, {
    as,
    method: 'PATCH',
    headers: { 'if-match': String(await version(`/api/v1/places/${id}`)) },
    body,
  });

const scan = async (as: Person, text: string) =>
  ok(await call(t, '/api/v1/scan/resolve', { as, body: { text } }));

const search = async (as: Person, q: string) =>
  ok(await call(t, `/api/v1/search?q=${encodeURIComponent(q)}`, { as })) as unknown as {
    things: { items: { id: string }[] };
    places: { id: string; unit?: number }[];
  };

const rackOf = async (id: string) =>
  (ok(await call(t, `/api/v1/places/${id}`, { as: talia })) as unknown as { rack: Json | null })
    .rack;

const undo = async (res: { headers: Record<string, unknown> }) => {
  const event = String(res.headers['x-kept-audit-event'] ?? '').split(',')[0];
  return call(t, `/api/v1/audit/${event}/undo`, { as: ibrahim, body: {} });
};

describe('unit addresses', () => {
  let rack: string;
  let sw: { id: string };
  let nas: { id: string };

  beforeAll(async () => {
    rack = await makeRack('Rack 1', { code: 'RACK1' });
    sw = await thing('Switch', rack);
    nas = await thing('NAS', rack);
    await patchThing(sw.id, { rackUnits: 1, rackAt: { u: 11, face: 'front', full: true } });
    await patchThing(nas.id, { rackUnits: 2, rackAt: { u: 4, face: 'rear', full: false } });
  });

  it('opens the gear in a scanned unit', async () => {
    expect(await scan(louis, 'RACK1-U11')).toEqual({
      outcome: 'open',
      target: { kind: 'thing', id: sw.id, locationId: home.id },
    });
    // Typed by hand: lower case, a leading zero, a unit the rear gear covers.
    expect(await scan(talia, 'rack1-u05')).toMatchObject({
      outcome: 'open',
      target: { kind: 'thing', id: nas.id },
    });
  });

  it('opens the rack at a free unit', async () => {
    expect(await scan(louis, 'RACK1-U3')).toEqual({
      outcome: 'open',
      target: { kind: 'place', id: rack, locationId: home.id, unit: 3 },
    });
  });

  it('counts from the top in a rack numbered from the top', async () => {
    const top = await makeRack('Rack 2', { code: 'RACK2', numbering: 'top' });
    const pc = await thing('Mini PC', top);
    // Stored from the bottom: U11 of 12 is U2 from the top.
    await patchThing(pc.id, { rackUnits: 1, rackAt: { u: 11, face: 'front', full: true } });
    expect(await scan(louis, 'RACK2-U2')).toMatchObject({ target: { kind: 'thing', id: pc.id } });
    expect(await scan(louis, 'RACK2-U11')).toMatchObject({ target: { kind: 'place', unit: 11 } });
  });

  it('is no address past the top of the rack, nor in someone else’s household', async () => {
    expect(await scan(louis, 'RACK1-U13')).toEqual({ outcome: 'not_kept', text: 'RACK1-U13' });
    expect(await scan(alfred, 'RACK1-U11')).toEqual({ outcome: 'not_kept', text: 'RACK1-U11' });
  });

  it('never shadows a real code', async () => {
    const tagged = await thing('Patch panel', rack, { serial: 'RACK1-U3' });
    expect(await scan(louis, 'RACK1-U3')).toMatchObject({
      target: { kind: 'thing', id: tagged.id },
    });
  });

  it('finds the gear, and the rack at that unit, in a search', async () => {
    const found = await search(louis, 'RACK1-U11');
    expect(found.things.items[0]?.id).toBe(sw.id);
    expect(found.places[0]).toMatchObject({ id: rack, unit: 11 });
    const free = await search(louis, 'RACK1-U9');
    expect(free.places[0]).toMatchObject({ id: rack, unit: 9 });
    expect((await search(alfred, 'RACK1-U11')).places).toEqual([]);
  });
});

describe('one address on racks in two locations', () => {
  it('asks which, and a search finds both racks at that unit', async () => {
    const inHome = await makeRack('Home rack', { code: 'DUP1' });
    const inGarage = await makeRack('Garage rack', { code: 'DUP1' }, garage);
    const sw = await thing('Garage switch', inGarage, {}, garage);
    await patchThing(sw.id, { rackUnits: 1, rackAt: { u: 3, face: 'front', full: true } });
    const answer = await scan(ibrahim, 'DUP1-U3');
    expect(answer.outcome).toBe('legacy_ambiguous');
    expect(answer.candidates).toEqual(
      expect.arrayContaining([
        {
          locationName: 'Home',
          locationId: home.id,
          name: 'Home rack',
          kind: 'place',
          id: inHome,
          // Chosen, the rack opens at that unit.
          unit: 3,
        },
        {
          locationName: 'Garage',
          locationId: garage.id,
          name: 'Garage switch',
          kind: 'thing',
          id: sw.id,
        },
      ]),
    );
    expect(answer.candidates).toHaveLength(2);
    const found = await search(ibrahim, 'DUP1-U3');
    expect(found.places.filter((p) => p.unit === 3).map((p) => p.id)).toEqual(
      expect.arrayContaining([inHome, inGarage]),
    );
    expect(found.things.items.map((x) => x.id)).toContain(sw.id);
    // Louis sees only Home: one rack, so it opens.
    expect(await scan(louis, 'DUP1-U3')).toMatchObject({
      outcome: 'open',
      target: { kind: 'place', id: inHome, unit: 3 },
    });
  });

  it('leaves the address alone in a search when the text is a serial number', async () => {
    const rack = await makeRack('Serial rack', { code: 'SER1' });
    const tagged = await thing('Tagged NAS', await room('Serial shelf'), { serial: 'SER1-U3' });
    const found = await search(ibrahim, 'SER1-U3');
    expect(found.things.items[0]?.id).toBe(tagged.id);
    expect(found.places.find((p) => p.id === rack)).toBeUndefined();
  });
});

describe('a place drawn as a rack', () => {
  async function drawn(model: string): Promise<string> {
    const parentId = await room(`${model} room`);
    const id = ok(
      await call(t, `/api/v1/locations/${home.id}/places`, {
        as: ibrahim,
        body: { name: 'Cabinet', kindKey: 'furniture', parentId },
      }),
      201,
    ).id as string;
    await own(
      db,
      `INSERT INTO public.map_nodes (location_id, place_id, x_cm, z_cm, model)
       VALUES ($1, $2, 100, 100, $3)`,
      [home.id, id, model],
    );
    return id;
  }

  it('says it can be set up as the rack its shape stands for', async () => {
    const id = await drawn('rack_24u');
    const view = ok(await call(t, `/api/v1/places/${id}`, { as: talia }));
    expect(view.rack).toBeNull();
    expect(view.drawnAsRack).toEqual({ units: 24, mount: 'floor' });
    const shelf = await drawn('bookcase');
    expect(ok(await call(t, `/api/v1/places/${shelf}`, { as: talia })).drawnAsRack).toBeNull();
  });

  it('is set up as a rack, its gear kept, and undone', async () => {
    const id = await drawn('rack_wall_12u');
    await thing('Router', id);
    const res = await patchPlace(louis, id, { rack: { units: 12, numbering: 'top' } });
    ok(res);
    expect(await rackOf(id)).toMatchObject({
      units: 12,
      numbering: 'top',
      width: 19,
      mount: 'wall',
      gear: [expect.objectContaining({ name: 'Router', at: null })],
    });
    expect(ok(await call(t, `/api/v1/places/${id}`, { as: talia })).drawnAsRack).toBeNull();
    ok(await undo(res));
    expect(await rackOf(id)).toBeNull();
  });

  it('takes its units and mount from its shape when none are given', async () => {
    const id = await drawn('rack_wall_6u');
    ok(await patchPlace(ibrahim, id, { rack: {} }));
    expect(await rackOf(id)).toMatchObject({ units: 6, mount: 'wall', numbering: 'bottom' });
  });

  it('refuses to undo a set-up once gear is placed in it (42U, U30)', async () => {
    const id = await drawn('rack_42u');
    const setUp = await patchPlace(ibrahim, id, { rack: {} });
    ok(setUp);
    const ups = await thing('UPS', id);
    await patchThing(ups.id, { rackUnits: 2, rackAt: { u: 30, face: 'front', full: true } });
    const refused = await undo(setUp);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'undo_refused', reason: 'rack_gear' });
    expect(await rackOf(id)).toMatchObject({ units: 42 });
  });

  it('refuses a set-up that would leave a kept position above its top', async () => {
    const id = await drawn('rack_wall_12u');
    const ups = await thing('Old UPS', id);
    // A position kept from an earlier time it was a 42U rack.
    await own(db, 'UPDATE public.things SET rack_units = 2, rack_at = $2 WHERE id = $1', [
      ups.id,
      JSON.stringify({ rackId: id, u: 30, face: 'front', full: true }),
    ]);
    const res = await patchPlace(ibrahim, id, { rack: {} });
    expect(res.statusCode).toBe(409);
    expect((res.json() as { rack: Json }).rack).toMatchObject({ reason: 'gear_above', top: 12 });
    expect(await rackOf(id)).toBeNull();
  });

  it('refuses furniture with compartments, a rack with no units, and a viewer', async () => {
    const parentId = await room('Study');
    const shelf = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: ibrahim,
        body: { template: { builtin: 'bookcase' }, name: 'Books', parentId },
      }),
      201,
    ).place as { id: string };
    expect((await patchPlace(ibrahim, shelf.id, { rack: { units: 12 } })).statusCode).toBe(409);
    const plain = await room('Hall');
    expect((await patchPlace(ibrahim, plain, { rack: {} })).statusCode).toBe(400);
    const id = await drawn('rack_42u');
    expect((await patchPlace(talia, id, { rack: { units: 42 } })).statusCode).toBe(403);
  });
});

describe('changing a rack after it is made', () => {
  it('changes its numbering, never moving its gear', async () => {
    const rack = await makeRack('Renumbered');
    const sw = await thing('Switch', rack);
    await patchThing(sw.id, { rackUnits: 1, rackAt: { u: 11, face: 'front', full: true } });
    const res = await patchPlace(louis, rack, { rack: { numbering: 'top' } });
    ok(res);
    expect(await rackOf(rack)).toMatchObject({
      numbering: 'top',
      units: 12,
      gear: [expect.objectContaining({ at: { u: 11, face: 'front', full: true } })],
    });
    ok(await undo(res));
    expect(await rackOf(rack)).toMatchObject({ numbering: 'bottom' });
  });

  it('grows and shrinks, refusing to leave gear above its top', async () => {
    const rack = await makeRack('Resized');
    const sw = await thing('Switch', rack);
    await patchThing(sw.id, { rackUnits: 2, rackAt: { u: 10, face: 'front', full: true } });
    const refused = await patchPlace(ibrahim, rack, { rack: { units: 10 } });
    expect(refused.statusCode).toBe(409);
    // The sentence names the gear by id only; its name is in the details.
    expect((refused.json() as { hint: string }).hint).toBe(
      `Gear (id ${sw.id}) is above U10: move it lower first.`,
    );
    expect((refused.json() as { rack: Json }).rack).toEqual({
      reason: 'gear_above',
      top: 10,
      by: { id: sw.id, name: 'Switch' },
    });
    ok(await patchPlace(ibrahim, rack, { rack: { units: 11 } }));
    expect(await rackOf(rack)).toMatchObject({ units: 11 });
    const grown = await patchPlace(ibrahim, rack, { rack: { units: 20 } });
    ok(grown);
    // Gear put up high since: undoing back to 11 units would leave it above the top.
    const pc = await thing('Mini PC', rack);
    await patchThing(pc.id, { rackUnits: 1, rackAt: { u: 18, face: 'front', full: true } });
    const refusedUndo = await undo(grown);
    expect(refusedUndo.statusCode).toBe(409);
    expect(refusedUndo.json()).toMatchObject({ reason: 'rack_gear', top: 11 });
    expect(await rackOf(rack)).toMatchObject({ units: 20 });
  });

  it('refuses units past 60', async () => {
    const rack = await makeRack('Too tall');
    expect((await patchPlace(ibrahim, rack, { rack: { units: 61 } })).statusCode).toBe(400);
  });
});

describe('the offline snapshot', () => {
  it('carries a rack’s layout and its gear’s units and positions', async () => {
    const rack = await makeRack('Offline rack');
    const sw = await thing('Offline switch', rack);
    await patchThing(sw.id, { rackUnits: 1.5, rackAt: { u: 3, face: 'rear', full: false } });
    const res = {
      places: [] as { id: string; rack?: Json }[],
      things: [] as { id: string; rackUnits?: number; rackAt?: Json }[],
    };
    let cursor = '';
    for (let i = 0; i < 20; i++) {
      const page = ok(
        await call(t, `/api/v1/sync/snapshot?limit=500${cursor}`, { as: talia }),
      ) as unknown as {
        changes: typeof res;
        complete: boolean;
        nextCursor: string;
      };
      res.places.push(...page.changes.places);
      res.things.push(...page.changes.things);
      if (page.complete) break;
      cursor = `&cursor=${encodeURIComponent(page.nextCursor)}`;
    }
    expect(res.places.map((p) => p.id)).toContain(rack);
    expect(res.places.find((p) => p.id === rack)?.rack).toEqual({
      kind: 'rack',
      units: 12,
      width: 19,
      numbering: 'bottom',
      mount: 'wall',
    });
    expect(res.things.find((x) => x.id === sw.id)).toMatchObject({
      rackUnits: 1.5,
      rackAt: { rackId: rack, u: 3, face: 'rear', full: false },
    });
    const plain = res.places.find((p) => p.id === home.unplacedId);
    expect(plain && 'rack' in plain).toBe(false);
  });
});
