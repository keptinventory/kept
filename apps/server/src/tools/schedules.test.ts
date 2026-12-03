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
import {
  builtinType,
  createLocation,
  createThing,
  eventsOf,
  type Json,
  type Loc,
  own,
  place,
} from '../../test/things.js';
import { registerScheduleUndo } from '../schedules/undo.js';
import { runTool } from './context.js';
import type { ToolContext, ToolVia } from './types.js';

// The schedule tools (#620): create_schedule and update_schedule, the schedule sheet's Add and
// Edit (POST /schedules, PATCH /schedules/:id) over MCP: the sheet's fields, the service's own
// checks, `schedules-claims.manage` (members and up), the Schedules module, each change an
// undoable `schedule.create` / `schedule.update`. Nothing deletes one: `active: false` turns it
// off. Ibrahim owns Home (Complete) and the Garage (Essentials: no Schedules); Louis is a member
// of Home, Talia a viewer. Alfred owns بيت العائلة.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let talia: Person;
let alfred: Person;
let home: Loc;
let garage: Loc;
let family: Loc;
let car: { id: string; meterId: string };
let kettle: Json;
let pantry: string;

// biome-ignore lint/suspicious/noExplicitAny: the envelope was validated against its zod schema
type Answer = Record<string, any>;

let seq = 0;
const ctx = (
  who: Person,
  { scope = 'write', via = 'mcp' }: { scope?: 'read' | 'write'; via?: ToolVia } = {},
): ToolContext => {
  seq += 1;
  return {
    deps: { pools: db.pools, jobs: null, files: null, providerResolved: async () => true },
    principal: { userId: who.userId, mfa: false, scope },
    locale: 'en',
    requestId: `schedule-tool-${seq}`,
    via,
  };
};

async function tool(who: Person | ToolContext, name: ToolName, args: Record<string, unknown>) {
  const env = (await runTool('deps' in who ? who : ctx(who), name, args)) as Envelope<Answer>;
  const parsed = envelopeSchema(TOOL_DEFS[name].output).safeParse(env);
  expect(parsed.success, `${name}: ${JSON.stringify(parsed.error?.issues?.slice(0, 3))}`).toBe(
    true,
  );
  expect(byteLength(env)).toBeLessThanOrEqual(OUTPUT_LIMIT_BYTES);
  return env;
}

async function data(who: Person | ToolContext, name: ToolName, args: Record<string, unknown>) {
  const env = await tool(who, name, args);
  if (isToolError(env)) throw new Error(`${name}: ${env.error} (${env.hint})`);
  return env.data;
}

async function refused(who: Person | ToolContext, name: ToolName, args: Record<string, unknown>) {
  const env = await tool(who, name, args);
  if (!isToolError(env)) throw new Error(`${name} answered ${JSON.stringify(env.data)}`);
  return { error: env.error, hint: env.hint ?? '' };
}

const today = async () =>
  (await own<{ d: string }>(db, `SELECT (now() AT TIME ZONE 'Africa/Cairo')::date::text AS d`))[0]
    ?.d as string;

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  registerScheduleUndo();
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  garage = await createLocation(t, db, ibrahim, 'essentials', 'Garage');
  family = await createLocation(t, db, alfred, 'complete', 'بيت العائلة');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
  const corolla = await createThing(t, ibrahim, home, {
    name: 'Toyota Corolla',
    typeId: await builtinType(db, 'car'),
  });
  car = { id: corolla.id, meterId: (corolla.meters as { id: string }[])[0]?.id as string };
  kettle = await createThing(t, ibrahim, home, { name: 'Kettle' });
  pantry = await place(db, home, 'Pantry');
});

afterAll(async () => {
  await t?.app.close();
});

describe('create_schedule', () => {
  it('adds one with the sheet’s fields, its meter the thing’s only one, as one undoable schedule.create', async () => {
    const made = await data(louis, 'create_schedule', {
      thing_id: car.id,
      name: 'Oil change',
      every_months: 12,
      every_units: 10000,
      lead_days: 30,
      lead_units: 500,
      anchor_value: 42150.5,
    });
    expect(made.schedule).toMatchObject({
      location_id: home.id,
      kind: 'task',
      subject: { type: 'thing', id: car.id, untrusted: { name: 'Toyota Corolla' } },
      every_months: 12,
      every_units: 10000,
      meter_id: car.meterId,
      due_on: null,
      lead_days: 30,
      lead_units: 500,
      anchor_on: await today(),
      anchor_value: 42150.5,
      active: true,
      next: { state: 'upcoming', due_value: 52150.5 },
      untrusted: { name: 'Oil change' },
    });
    expect(made.undo_until).toBeTruthy();
    const events = await eventsOf(db, home.id, made.schedule.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      id: made.audit_event_id,
      action: 'schedule.create',
      actor_id: louis.userId,
    });
    expect(events[0]?.undoable_until).not.toBeNull();
  });

  it('adds a one-off on a place, and a planned count of a place', async () => {
    const once = await data(ibrahim, 'create_schedule', {
      place_id: pantry,
      name: 'Check the expiry dates',
      due_on: '2030-03-01',
      lead_days: 7,
    });
    expect(once.schedule).toMatchObject({
      subject: { type: 'place', id: pantry },
      every_months: null,
      due_on: '2030-03-01',
      next: { state: 'upcoming', due_on: '2030-03-01' },
    });
    const count = await data(ibrahim, 'create_schedule', {
      place_id: pantry,
      kind: 'count',
      name: 'Count the pantry',
      every_months: 3,
    });
    expect(count.schedule).toMatchObject({ kind: 'count', every_months: 3 });
    // One planned count a place, and every 1 to 24 months, as the app has it.
    const twice = await refused(ibrahim, 'create_schedule', {
      place_id: pantry,
      kind: 'count',
      name: 'Count it again',
      every_months: 3,
    });
    expect(twice.error).toBe('conflict');
    const long = await refused(ibrahim, 'create_schedule', {
      place_id: pantry,
      kind: 'count',
      name: 'Count rarely',
      every_months: 36,
    });
    expect(long).toMatchObject({ error: 'validation' });
    expect(long.hint).toContain('every_months');
  });

  it('meets the form’s checks, naming the tool’s fields', async () => {
    // A thing by its short ID, as every tool takes one.
    const [code] = await own<{ code: string }>(
      db,
      `SELECT code FROM public.short_ids WHERE thing_id = $1 AND state = 'assigned'`,
      [kettle.id],
    );
    expect(code?.code).toBeTruthy();
    const none = await refused(ibrahim, 'create_schedule', {
      thing_id: code?.code,
      name: 'Descale',
    });
    expect(none.error).toBe('schedule_interval_required');
    const both = await refused(ibrahim, 'create_schedule', {
      thing_id: kettle.id,
      name: 'Descale',
      every_months: 3,
      due_on: '2030-01-01',
    });
    expect(both).toMatchObject({ error: 'validation' });
    expect(both.hint).toContain('due_on');
    // A thing with no meter has nothing to count units on.
    const units = await refused(ibrahim, 'create_schedule', {
      thing_id: kettle.id,
      name: 'Descale',
      every_units: 100,
    });
    expect(units).toMatchObject({ error: 'validation' });
    expect(units.hint).toContain('meter_id');
    const future = await refused(ibrahim, 'create_schedule', {
      thing_id: kettle.id,
      name: 'Descale',
      every_months: 3,
      anchor_on: '2099-01-01',
    });
    expect(future.hint).toContain('anchor_on');
    expect(
      await own(db, 'SELECT 1 FROM public.schedules WHERE thing_id = $1', [kettle.id]),
    ).toHaveLength(0);
  });

  it('refuses a meter of another thing, here or in another location', async () => {
    const van = await createThing(t, ibrahim, home, {
      name: 'Van',
      typeId: await builtinType(db, 'car'),
    });
    const vanMeter = (van.meters as { id: string }[])[0]?.id;
    expect(
      (
        await refused(ibrahim, 'create_schedule', {
          thing_id: car.id,
          name: 'Service',
          every_units: 1000,
          meter_id: vanMeter,
        })
      ).error,
    ).toBe('not_found');
    const truck = await createThing(t, alfred, family, {
      name: 'Truck',
      typeId: await builtinType(db, 'car'),
    });
    const truckMeter = (truck.meters as { id: string }[])[0]?.id;
    expect(
      (
        await refused(ibrahim, 'create_schedule', {
          thing_id: car.id,
          name: 'Service',
          every_units: 1000,
          meter_id: truckMeter,
        })
      ).error,
    ).toBe('not_found');
    expect(await own(db, `SELECT 1 FROM public.schedules WHERE name = 'Service'`)).toHaveLength(0);
  });

  it('is refused to a viewer, a read-only connection, the assistant, where Schedules is off and in another household', async () => {
    const args = { location_id: home.id, thing_id: kettle.id, name: 'Descale', every_months: 3 };
    expect((await refused(talia, 'create_schedule', args)).error).toBe('forbidden');
    expect((await refused(ctx(ibrahim, { scope: 'read' }), 'create_schedule', args)).error).toBe(
      'token_scope',
    );
    expect((await refused(ctx(ibrahim, { via: 'assistant' }), 'create_schedule', args)).error).toBe(
      'tool_unavailable',
    );
    const bench = await createThing(t, ibrahim, garage, { name: 'Workbench' });
    expect(
      (
        await refused(ibrahim, 'create_schedule', {
          location_id: garage.id,
          thing_id: bench.id,
          name: 'Oil the vice',
          every_months: 6,
        })
      ).error,
    ).toBe('tool_unavailable');
    expect((await refused(alfred, 'create_schedule', args)).error).toBe('tool_unavailable');
    // Alfred's own location: Ibrahim's kettle is not there.
    expect(
      (
        await refused(alfred, 'create_schedule', {
          location_id: family.id,
          thing_id: kettle.id,
          name: 'Descale',
          every_months: 3,
        })
      ).error,
    ).toBe('not_found');
    expect(
      await own(db, 'SELECT 1 FROM public.schedules WHERE thing_id = $1', [kettle.id]),
    ).toHaveLength(0);
  });
});

describe('update_schedule', () => {
  it('changes the sheet’s fields, clears with null, turns it off and on: undoable schedule.update each', async () => {
    const made = await data(ibrahim, 'create_schedule', {
      thing_id: car.id,
      name: 'Tyres',
      every_months: 24,
      every_units: 40000,
    });
    const id = made.schedule.id as string;
    const changed = await data(louis, 'update_schedule', {
      schedule_id: id,
      fields: { name: 'Rotate the tyres', every_units: null, meter_id: null, lead_days: 21 },
    });
    expect(changed.schedule).toMatchObject({
      untrusted: { name: 'Rotate the tyres' },
      every_months: 24,
      every_units: null,
      meter_id: null,
      lead_days: 21,
      active: true,
    });
    expect(changed.changed_fields.sort()).toEqual(['every_units', 'lead_days', 'meter_id', 'name']);
    // Units again, on the car's only meter when meter_id is left out.
    const units = await data(louis, 'update_schedule', {
      schedule_id: id,
      fields: { every_units: 20000 },
    });
    expect(units.schedule).toMatchObject({ every_units: 20000, meter_id: car.meterId });
    // What changed, the meter the tool filled in too; a field sent as it was is not listed.
    expect(units.changed_fields.sort()).toEqual(['every_units', 'meter_id']);
    const same = await data(louis, 'update_schedule', {
      schedule_id: id,
      fields: { name: 'Rotate the tyres', lead_days: 7 },
    });
    expect(same.changed_fields).toEqual(['lead_days']);
    const off = await data(louis, 'update_schedule', {
      schedule_id: id,
      fields: { active: false },
    });
    expect(off.schedule.active).toBe(false);
    const on = await data(louis, 'update_schedule', { schedule_id: id, fields: { active: true } });
    expect(on.schedule.active).toBe(true);

    const events = await eventsOf(db, home.id, id);
    expect(events.map((e) => e.action)).toEqual([
      'schedule.create',
      'schedule.update',
      'schedule.update',
      'schedule.update',
      'schedule.update',
      'schedule.update',
    ]);
    expect(events.every((e) => e.undoable_until !== null)).toBe(true);
    expect(on.audit_event_id).toBe(events.at(-1)?.id);

    // The last change is undone in the app, as any connection's change is.
    const res = await call(t, `/api/v1/audit/${on.audit_event_id}/undo`, { as: louis, body: {} });
    expect(res.statusCode, res.body).toBe(200);
    const [row] = await own<{ active: boolean }>(
      db,
      'SELECT active FROM public.schedules WHERE id = $1',
      [id],
    );
    expect(row?.active).toBe(false);
  });

  it('clearing every_units takes its meter off too, when meter_id is left out', async () => {
    const made = await data(ibrahim, 'create_schedule', {
      thing_id: car.id,
      name: 'Brake pads',
      every_months: 24,
      every_units: 30000,
    });
    expect(made.schedule.meter_id).toBe(car.meterId);
    const months = await data(louis, 'update_schedule', {
      schedule_id: made.schedule.id,
      fields: { every_units: null },
    });
    expect(months.schedule).toMatchObject({ every_months: 24, every_units: null, meter_id: null });
  });

  it('meets the form’s checks, and is refused to a viewer and outside its location', async () => {
    const made = await data(ibrahim, 'create_schedule', {
      thing_id: kettle.id,
      name: 'Descale',
      every_months: 3,
    });
    const id = made.schedule.id as string;
    const both = await refused(ibrahim, 'update_schedule', {
      schedule_id: id,
      fields: { due_on: '2030-01-01' },
    });
    expect(both).toMatchObject({ error: 'validation' });
    expect(both.hint).toContain('due_on');
    const nothing = await refused(ibrahim, 'update_schedule', {
      schedule_id: id,
      fields: { every_months: null },
    });
    expect(nothing.error).toBe('schedule_interval_required');
    expect(
      (await refused(talia, 'update_schedule', { schedule_id: id, fields: { active: false } }))
        .error,
    ).toBe('forbidden');
    // Another household's: the same answer as a schedule that doesn't exist.
    expect(
      (await refused(alfred, 'update_schedule', { schedule_id: id, fields: { active: false } }))
        .error,
    ).toBe('not_found');
    // Asked in another location of his, Ibrahim's schedule isn't there.
    const office = await createLocation(t, db, ibrahim, 'complete', 'Office');
    expect(
      (
        await refused(ibrahim, 'update_schedule', {
          location_id: office.id,
          schedule_id: id,
          fields: { active: false },
        })
      ).error,
    ).toBe('not_found');
    const [row] = await own<{ every_months: number; active: boolean }>(
      db,
      'SELECT every_months, active FROM public.schedules WHERE id = $1',
      [id],
    );
    expect(row).toEqual({ every_months: 3, active: true });
  });
});
