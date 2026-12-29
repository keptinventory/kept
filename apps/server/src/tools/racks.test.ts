import {
  byteLength,
  type Envelope,
  envelopeSchema,
  isToolError,
  OUTPUT_LIMIT_BYTES,
  TOOL_DEFS,
  type ToolName,
} from '@kept/mcp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Loc, own, place } from '../../test/things.js';
import { runTool } from './context.js';
import type { ToolContext } from './types.js';

// Racks over MCP and the assistant (#373, field parity #215): create_place makes a rack from a
// rack template with its units and numbering, as the app's Furniture with compartments does;
// update_thing gives gear its height and its unit, refused as the app refuses it; move_thing puts
// gear into a rack at a unit in one call (#547); get_thing says where it sits. Ibrahim owns Home
// (Complete); Louis is a member.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let home: Loc;

// biome-ignore lint/suspicious/noExplicitAny: the envelope was validated against its zod schema
type Answer = Record<string, any>;

let seq = 0;
const ctx = (who: Person): ToolContext => {
  seq += 1;
  return {
    deps: {
      pools: db.pools,
      jobs: null,
      files: null,
      providerResolved: async () => true,
      baseUrl: 'https://kept.example',
    },
    principal: { userId: who.userId, mfa: false, scope: 'write' },
    locale: 'en',
    requestId: `rack-tool-${seq}`,
    via: 'mcp',
  };
};

async function tool(who: Person, name: ToolName, args: Record<string, unknown>) {
  const env = (await runTool(ctx(who), name, args)) as Envelope<Answer>;
  const parsed = envelopeSchema(TOOL_DEFS[name].output).safeParse(env);
  expect(parsed.success, `${name}: ${JSON.stringify(parsed.error?.issues?.slice(0, 3))}`).toBe(
    true,
  );
  expect(byteLength(env)).toBeLessThanOrEqual(OUTPUT_LIMIT_BYTES);
  return env;
}

async function data(who: Person, name: ToolName, args: Record<string, unknown>) {
  const env = await tool(who, name, args);
  if (isToolError(env)) throw new Error(`${name}: ${env.error} (${env.hint})`);
  return env.data;
}

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  await join(db, home.id, louis.userId, 'member');
});

afterAll(async () => {
  await t?.app.close();
});

describe('racks through the tools', () => {
  it('makes a rack, puts gear at a unit, refuses a taken one and says where it sits', async () => {
    const office = await place(db, home, 'Office');
    const made = await data(louis, 'create_place', {
      location_id: home.id,
      parent_id: office,
      name: 'Rack 1',
      template: 'rack_19_24',
      units: 12,
      numbering: 'top',
    });
    expect(made.compartments).toBe(0);
    const rack = made.place.id as string;

    const sw = (await createThing(t, ibrahim, home, { name: 'Switch', placeId: rack })) as {
      id: string;
    };
    const pc = (await createThing(t, ibrahim, home, { name: 'Mini PC', placeId: rack })) as {
      id: string;
    };
    // Both tools speak the rack's numbering (#499): U2 from the top is U11 from the bottom.
    await data(louis, 'update_thing', {
      location_id: home.id,
      thing_id: sw.id,
      fields: { rack_units: 1, rack_at: { u: 2, face: 'front', full: true } },
    });
    const taken = await tool(louis, 'update_thing', {
      location_id: home.id,
      thing_id: pc.id,
      fields: { rack_units: 2, rack_at: { u: 2, face: 'front', full: true } },
    });
    expect(isToolError(taken)).toBe(true);
    // #547: the hint names the gear there by id; its name, people's words, stays out (D179).
    expect(isToolError(taken) && taken).toMatchObject({
      error: 'conflict',
      hint: `Check rack_at.u: U2 (front) is taken by gear (id ${sw.id}).`,
    });

    const got = await data(louis, 'get_thing', { location_id: home.id, thing_id: sw.id });
    expect(got.thing.rack).toEqual({
      place_id: rack,
      units: 1,
      u: 2,
      face: 'front',
      full: true,
      fit: null,
    });
    const [stored] = await own<{ u: number }>(
      db,
      `SELECT (rack_at->>'u')::float8 AS u FROM public.things WHERE id = $1`,
      [sw.id],
    );
    expect(stored?.u).toBe(11);
  });

  it('refuses a height outside 0 to 60 with a sentence that says so', async () => {
    const office = await place(db, home, 'Cupboard');
    const made = await data(louis, 'create_place', {
      location_id: home.id,
      parent_id: office,
      name: 'Rack 3',
      template: 'rack_19_wall_6',
    });
    const ups = (await createThing(t, ibrahim, home, {
      name: 'UPS',
      placeId: made.place.id as string,
    })) as { id: string };
    for (const fields of [
      { rack_units: 61 },
      { rack_units: -1 },
      { rack_units: -1, rack_at: { u: 1, face: 'front', full: true } },
    ]) {
      const env = await tool(louis, 'update_thing', {
        location_id: home.id,
        thing_id: ups.id,
        fields,
      });
      expect(isToolError(env), JSON.stringify(fields)).toBe(true);
      if (!isToolError(env)) continue;
      expect(env.error).toBe('validation');
      expect(env.hint).toMatch(/^Check rack_units: .*0 to 60/);
    }
    const at = await tool(louis, 'update_thing', {
      location_id: home.id,
      thing_id: ups.id,
      fields: { rack_units: 1, rack_at: { u: 0, face: 'front', full: true } },
    });
    expect(isToolError(at) && at.hint).toBe('Check rack_at.u: a unit from 1 to 60.');
  });

  it('takes back the unit get_thing gave, unchanged, on a rack numbered from the top (#499)', async () => {
    const office = await place(db, home, 'Server room');
    const made = await data(louis, 'create_place', {
      location_id: home.id,
      parent_id: office,
      name: 'Rack 2',
      template: 'rack_19_24',
      units: 12,
      numbering: 'top',
    });
    const rack = made.place.id as string;
    const nas = (await createThing(t, ibrahim, home, { name: 'NAS', placeId: rack })) as {
      id: string;
    };
    const shelf = (await createThing(t, ibrahim, home, { name: 'Shelf', placeId: rack })) as {
      id: string;
    };
    await data(louis, 'update_thing', {
      location_id: home.id,
      thing_id: nas.id,
      fields: { rack_units: 2, rack_at: { u: 5, face: 'front', full: true } },
    });
    // A half-unit start stays exact: 1U starting halfway down U8.
    await data(louis, 'update_thing', {
      location_id: home.id,
      thing_id: shelf.id,
      fields: { rack_units: 1, rack_at: { u: 8.5, face: 'rear', full: false } },
    });
    for (const [id, u] of [
      [nas.id, 5],
      [shelf.id, 8.5],
    ] as const) {
      const first = (await data(louis, 'get_thing', { location_id: home.id, thing_id: id })).thing
        .rack;
      expect(first.u).toBe(u);
      const { place_id: _, units: __, ...rackAt } = first;
      await data(louis, 'update_thing', {
        location_id: home.id,
        thing_id: id,
        fields: { rack_at: rackAt },
      });
      const again = (await data(louis, 'get_thing', { location_id: home.id, thing_id: id })).thing
        .rack;
      expect(again).toEqual(first);
    }
  });

  it('renumbers a rack and refuses fewer units below its gear, as the rack’s page does (#484)', async () => {
    const office = await place(db, home, 'Lab');
    const made = await data(louis, 'create_place', {
      location_id: home.id,
      parent_id: office,
      name: 'Lab rack',
      template: 'rack_19_wall_12',
      code: 'LAB1',
    });
    const rack = made.place.id as string;
    const sw = (await createThing(t, ibrahim, home, { name: 'Lab switch', placeId: rack })) as {
      id: string;
    };
    await data(louis, 'update_thing', {
      location_id: home.id,
      thing_id: sw.id,
      fields: { rack_units: 1, rack_at: { u: 10, face: 'front', full: true } },
    });
    const changed = await data(louis, 'update_place', {
      location_id: home.id,
      place_id: rack,
      fields: { rack: { numbering: 'top', units: 16 } },
    });
    expect(changed.changed_fields).toEqual(['rack']);
    const [row] = await own<{ layout: Record<string, unknown> }>(
      db,
      'SELECT layout FROM public.places WHERE id = $1',
      [rack],
    );
    expect(row?.layout).toMatchObject({ kind: 'rack', units: 16, numbering: 'top' });
    const refused = await tool(louis, 'update_place', {
      location_id: home.id,
      place_id: rack,
      fields: { rack: { units: 8 } },
    });
    // The hint names the gear by id: a name people wrote never reaches the client's hint.
    expect(isToolError(refused) && refused.hint).toBe(
      `Gear (id ${sw.id}) is above U8: move it lower first.`,
    );
    // A unit's address finds the gear there: U7 from the top of 16 is U10 from the bottom.
    const found = await data(louis, 'search_things', { query: 'LAB1-U7' });
    expect(found.items[0]?.id).toBe(sw.id);
  });
});

describe('move_thing into a rack (#547)', () => {
  const rackIn = async (name: string) => {
    const room = await place(db, home, `${name} room`);
    const made = await data(louis, 'create_place', {
      location_id: home.id,
      parent_id: room,
      name,
      template: 'rack_19_24',
      units: 12,
      numbering: 'top',
    });
    return made.place.id as string;
  };
  const rackAt = async (id: string) =>
    (await data(louis, 'get_thing', { location_id: home.id, thing_id: id })).thing.rack;
  const placeOf = async (id: string) =>
    (
      await own<{ place_id: string | null }>(
        db,
        'SELECT place_id FROM public.things WHERE id = $1',
        [id],
      )
    )[0]?.place_id;

  it('moves gear in at a unit, height, face and depth, in the rack’s numbering; each part undoable', async () => {
    const rack = await rackIn('Rack M1');
    const router = (await createThing(t, ibrahim, home, { name: 'Router' })) as { id: string };
    const moved = await data(louis, 'move_thing', {
      location_id: home.id,
      thing_id: router.id,
      to_place_id: rack,
      rack_units: 1,
      rack_at: { u: 3, face: 'rear', full: false },
    });
    expect(moved.thing.id).toBe(router.id);
    expect(await rackAt(router.id)).toMatchObject({
      place_id: rack,
      units: 1,
      u: 3,
      face: 'rear',
      full: false,
    });
    const events = await own<{ action: string; undoable: boolean }>(
      db,
      `SELECT action, undoable_until IS NOT NULL AS undoable FROM public.audit_events
        WHERE entity_type = 'thing' AND entity_id = $1 AND actor_id = $2 ORDER BY at, id`,
      [router.id, louis.userId],
    );
    expect(events).toEqual([
      { action: 'thing.move', undoable: true },
      { action: 'thing.update', undoable: true },
    ]);
    expect(moved.audit_event_id).toBeTruthy();

    // Without a position it lands in the rack as today: no unit yet.
    const patch = (await createThing(t, ibrahim, home, { name: 'Patch panel' })) as { id: string };
    await data(louis, 'move_thing', {
      location_id: home.id,
      thing_id: patch.id,
      to_place_id: rack,
    });
    expect(await rackAt(patch.id)).toMatchObject({ place_id: rack, u: null });
  });

  it('names both events, so one Undo takes the gear out of the rack and puts it back', async () => {
    const rack = await rackIn('Rack M5');
    const nas = (await createThing(t, ibrahim, home, { name: 'NAS' })) as { id: string };
    const was = await placeOf(nas.id);
    const moved = await data(louis, 'move_thing', {
      location_id: home.id,
      thing_id: nas.id,
      to_place_id: rack,
      rack_units: 2,
      rack_at: { u: 4, face: 'front', full: true },
    });
    const events = await own<{ id: string; action: string }>(
      db,
      `SELECT id, action FROM public.audit_events
        WHERE entity_type = 'thing' AND entity_id = $1 ORDER BY at, id`,
      [nas.id],
    );
    expect(events.map((e) => e.action)).toEqual(['thing.create', 'thing.move', 'thing.update']);
    expect(moved.audit_event_ids).toEqual(events.slice(1).map((e) => e.id));
    expect(moved.audit_event_id).toBe(events[1]?.id);
    // What the assistant's Undo and the app's batch undo send: both, in one call.
    const res = await call(t, '/api/v1/audit/undo', {
      as: louis,
      body: { eventIds: moved.audit_event_ids },
    });
    expect(res.statusCode, res.body).toBe(200);
    const [row] = await own<{ place_id: string; rack_units: string | null; rack_at: unknown }>(
      db,
      'SELECT place_id, rack_units, rack_at FROM public.things WHERE id = $1',
      [nas.id],
    );
    expect(row).toEqual({ place_id: was, rack_units: null, rack_at: null });
  });

  it('undoing only the unit leaves the gear in the rack with no unit, stored as none', async () => {
    const rack = await rackIn('Rack M6');
    const fw = (await createThing(t, ibrahim, home, { name: 'Firewall' })) as { id: string };
    const moved = await data(louis, 'move_thing', {
      location_id: home.id,
      thing_id: fw.id,
      to_place_id: rack,
      rack_units: 1,
      rack_at: { u: 2, face: 'front', full: true },
    });
    const [, unit] = moved.audit_event_ids as string[];
    const res = await call(t, `/api/v1/audit/${unit}/undo`, { as: louis, body: {} });
    expect(res.statusCode, res.body).toBe(200);
    const [row] = await own<{ place_id: string; rack_at: unknown; rack_units: string | null }>(
      db,
      'SELECT place_id, rack_at, rack_units FROM public.things WHERE id = $1',
      [fw.id],
    );
    // Never an empty object: a position undone to none is none (#547).
    expect(row).toEqual({ place_id: rack, rack_at: null, rack_units: null });
    expect(await rackAt(fw.id)).toMatchObject({ place_id: rack, u: null, face: null });
  });

  it('refuses a taken unit, naming the gear there by id, and moves nothing', async () => {
    const rack = await rackIn('Rack M2');
    const sw = (await createThing(t, ibrahim, home, { name: 'Core switch' })) as { id: string };
    await data(louis, 'move_thing', {
      location_id: home.id,
      thing_id: sw.id,
      to_place_id: rack,
      rack_units: 2,
      rack_at: { u: 5, face: 'front', full: true },
    });
    const ap = (await createThing(t, ibrahim, home, { name: 'Access switch' })) as { id: string };
    const apWas = await placeOf(ap.id);
    const refused = await tool(louis, 'move_thing', {
      location_id: home.id,
      thing_id: ap.id,
      to_place_id: rack,
      rack_units: 1,
      rack_at: { u: 6, face: 'front', full: true },
    });
    expect(isToolError(refused) && refused).toMatchObject({
      error: 'conflict',
      hint: `Check rack_at.u: U6 (front) is taken by gear (id ${sw.id}).`,
    });
    expect(isToolError(refused) && refused.hint).not.toContain('Core switch');
    expect(await placeOf(ap.id)).toBe(apWas);
  });

  it('refuses a unit outside a rack, and a unit past its top, moving nothing', async () => {
    const shelf = await place(db, home, 'Plain shelf');
    const lamp = (await createThing(t, ibrahim, home, { name: 'Desk lamp' })) as { id: string };
    const unplaced = await placeOf(lamp.id);
    const notRack = await tool(louis, 'move_thing', {
      location_id: home.id,
      thing_id: lamp.id,
      to_place_id: shelf,
      rack_at: { u: 1, face: 'front', full: true },
    });
    expect(isToolError(notRack) && notRack.error).toBe('validation');
    expect(await placeOf(lamp.id)).toBe(unplaced);

    const rack = await rackIn('Rack M3');
    const ups = (await createThing(t, ibrahim, home, { name: 'UPS' })) as { id: string };
    const past = await tool(louis, 'move_thing', {
      location_id: home.id,
      thing_id: ups.id,
      to_place_id: rack,
      rack_units: 2,
      rack_at: { u: 12, face: 'front', full: true },
    });
    expect(isToolError(past) && past.error).toBe('validation');
    expect(await placeOf(ups.id)).toBe(unplaced);
    const zero = await tool(louis, 'move_thing', {
      location_id: home.id,
      thing_id: ups.id,
      to_place_id: rack,
      rack_at: { u: 0, face: 'front', full: true },
    });
    expect(isToolError(zero) && zero.hint).toBe('Check rack_at.u: a unit from 1 to 60.');
  });

  it('puts the part a quantity splits off at the unit', async () => {
    const rack = await rackIn('Rack M4');
    const blanks = (await createThing(t, ibrahim, home, { name: 'Blank panel', quantity: 4 })) as {
      id: string;
    };
    const moved = await data(louis, 'move_thing', {
      location_id: home.id,
      thing_id: blanks.id,
      to_place_id: rack,
      quantity: 1,
      rack_units: 1,
      rack_at: { u: 1, face: 'front', full: false },
    });
    expect(moved.split_from).toBe(blanks.id);
    expect(await rackAt(moved.thing.id)).toMatchObject({ u: 1, face: 'front', full: false });
    // The rest stay where they were, outside the rack.
    expect(await placeOf(blanks.id)).not.toBe(rack);
  });
});
