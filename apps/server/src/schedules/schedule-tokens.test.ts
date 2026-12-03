import type { LightMyRequestResponse } from 'fastify';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import {
  builtinType,
  createLocation,
  createThing,
  type Json,
  type Loc,
  ok,
  own,
} from '../../test/things.js';

// #620: a write token adds and changes schedules with POST /api/v1/schedules and
// PATCH /api/v1/schedules/:id, the schedule sheet's own routes: the same checks as the app's
// form, If-Match on the rowVersion the list returns, every change audited as the token and
// undoable by it. A read token adds nothing, a token reaches only its own locations, and nothing
// deletes a schedule with a token. Ibrahim owns Home and the Garage; Talia is a viewer of Home.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let talia: Person;
let home: Loc;
let garage: Loc;
let heater: Json;
let car: { id: string; meterId: string };

type Made = { token: { id: string }; secret: string };

async function tokenOf(who: Person, scope: 'read' | 'write', locationIds: string[]) {
  const res = await call(t, '/api/v1/tokens', {
    as: who,
    body: { name: `${scope} schedules`, scope, locationIds },
  });
  return ok(res, 201) as unknown as Made;
}

function bearer(
  secret: string,
  url: string,
  opts: { method?: 'PATCH' | 'DELETE'; body?: unknown; headers?: Record<string, string> } = {},
): Promise<LightMyRequestResponse> {
  return call(t, url, { ...opts, headers: { authorization: `Bearer ${secret}`, ...opts.headers } });
}

const eventsOfSchedule = (id: string) =>
  own<{
    id: string;
    action: string;
    actor_type: string;
    actor_id: string;
    undoable_until: Date | null;
    undo_of: string | null;
  }>(
    db,
    `SELECT id, action, actor_type, actor_id, undoable_until, undo_of FROM public.audit_events
      WHERE entity_type = 'schedule' AND entity_id = $1 ORDER BY at, id`,
    [id],
  );

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  // Token creation is https only.
  t = await peopleApp(db, { publicUrl: 'https://kept.example' });
  ibrahim = await person(t, db, 'ibrahim');
  talia = await person(t, db, 'talia');
  home = await createLocation(t, db, ibrahim, 'complete', 'Home');
  garage = await createLocation(t, db, ibrahim, 'complete', 'Garage');
  await join(db, home.id, talia.userId, 'viewer');
  heater = await createThing(t, ibrahim, home, { name: 'Water heater' });
  const corolla = await createThing(t, ibrahim, garage, {
    name: 'Toyota Corolla',
    typeId: await builtinType(db, 'car'),
  });
  car = { id: corolla.id as string, meterId: (corolla.meters as { id: string }[])[0]?.id ?? '' };
}, 120_000);

describe('a schedule added and changed with a personal token (#620)', () => {
  it('a read token may not add one', async () => {
    const { secret } = await tokenOf(ibrahim, 'read', [home.id]);
    const res = await bearer(secret, '/api/v1/schedules', {
      body: { subject: { thingId: heater.id }, name: 'Descale', everyMonths: 12 },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'token_scope' });
  });

  it('a write token adds one with the form’s fields and checks, audited as the token, undoable', async () => {
    const { token, secret } = await tokenOf(ibrahim, 'write', [garage.id]);
    // The form's checks: how often, and a unit interval needs its meter.
    const none = await bearer(secret, '/api/v1/schedules', {
      body: { subject: { thingId: car.id }, name: 'Oil change' },
    });
    expect(none.statusCode).toBe(400);
    expect(none.json()).toMatchObject({ code: 'schedule_interval_required' });
    const noMeter = await bearer(secret, '/api/v1/schedules', {
      body: { subject: { thingId: car.id }, name: 'Oil change', everyUnits: '10000' },
    });
    expect(noMeter.statusCode).toBe(400);

    const made = ok(
      await bearer(secret, '/api/v1/schedules', {
        body: {
          subject: { thingId: car.id },
          name: 'Oil change',
          everyMonths: 12,
          everyUnits: '10000',
          meterId: car.meterId,
          leadDays: 30,
          leadUnits: '500',
        },
      }),
      201,
    ) as Json;
    expect(made).toMatchObject({
      locationId: garage.id,
      subject: { type: 'thing', id: car.id },
      name: 'Oil change',
      everyMonths: 12,
      everyUnits: '10000',
      meter: { id: car.meterId },
      leadDays: 30,
      leadUnits: '500',
      active: true,
      rowVersion: 1,
    });
    const [event] = await eventsOfSchedule(made.id as string);
    expect(event).toMatchObject({
      action: 'schedule.create',
      actor_type: 'token',
      actor_id: token.id,
    });
    expect(event?.undoable_until).not.toBeNull();
  });

  it('a write token changes one with If-Match from the list, turns it off, and never deletes it', async () => {
    const { token, secret } = await tokenOf(ibrahim, 'write', [home.id]);
    const made = ok(
      await bearer(secret, '/api/v1/schedules', {
        body: { subject: { thingId: heater.id }, name: 'Descale', everyMonths: 12 },
      }),
      201,
    ) as Json;
    const list = ok(await bearer(secret, `/api/v1/schedules?locationId=${home.id}`)) as unknown as {
      items: { id: string; rowVersion: number }[];
    };
    const version = list.items.find((s) => s.id === made.id)?.rowVersion;
    expect(version).toBe(1);

    const changed = ok(
      await bearer(secret, `/api/v1/schedules/${made.id}`, {
        method: 'PATCH',
        body: { name: 'Descale the heater', everyMonths: 6, leadDays: 7 },
        headers: { 'if-match': String(version) },
      }),
    ) as Json;
    expect(changed).toMatchObject({ name: 'Descale the heater', everyMonths: 6, leadDays: 7 });
    expect(changed.rowVersion).toBe(2);

    // A stale version is refused (D156), as in the app.
    const stale = await bearer(secret, `/api/v1/schedules/${made.id}`, {
      method: 'PATCH',
      body: { leadDays: 3 },
      headers: { 'if-match': '1' },
    });
    expect(stale.statusCode).toBe(412);
    // The form's checks: a date is for a one-off.
    const both = await bearer(secret, `/api/v1/schedules/${made.id}`, {
      method: 'PATCH',
      body: { dueOn: '2030-01-01' },
      headers: { 'if-match': '2' },
    });
    expect(both.statusCode).toBe(400);

    const off = ok(
      await bearer(secret, `/api/v1/schedules/${made.id}`, {
        method: 'PATCH',
        body: { active: false },
        headers: { 'if-match': '2' },
      }),
    ) as Json;
    expect(off.active).toBe(false);

    const gone = await bearer(secret, `/api/v1/schedules/${made.id}`, {
      method: 'DELETE',
      headers: { 'if-match': '3' },
    });
    expect(gone.statusCode).toBe(403);
    expect(gone.json()).toMatchObject({ code: 'token_scope' });

    const events = await eventsOfSchedule(made.id as string);
    expect(events.map((e) => [e.action, e.actor_type, e.actor_id])).toEqual([
      ['schedule.create', 'token', token.id],
      ['schedule.update', 'token', token.id],
      ['schedule.update', 'token', token.id],
    ]);
    expect(events.every((e) => e.undoable_until !== null)).toBe(true);
  });

  it('the token undoes its own change, and its own add while nothing changed since', async () => {
    const { secret } = await tokenOf(ibrahim, 'write', [home.id]);
    const made = ok(
      await bearer(secret, '/api/v1/schedules', {
        body: { subject: { thingId: heater.id }, name: 'Flush the tank', everyMonths: 12 },
      }),
      201,
    ) as Json;
    ok(
      await bearer(secret, `/api/v1/schedules/${made.id}`, {
        method: 'PATCH',
        body: { leadDays: 3 },
        headers: { 'if-match': '1' },
      }),
    );
    const [created, updated] = await eventsOfSchedule(made.id as string);
    // The add has been changed since: its undo is refused, even once the change is undone.
    const early = await bearer(secret, `/api/v1/audit/${created?.id}/undo`, { body: {} });
    expect(early.statusCode).toBe(409);
    expect(early.json()).toMatchObject({ code: 'undo_refused', reason: 'changed_since' });
    ok(await bearer(secret, `/api/v1/audit/${updated?.id}/undo`, { body: {} }));
    const [row] = await own<{ lead_days: number }>(
      db,
      'SELECT lead_days FROM public.schedules WHERE id = $1',
      [made.id],
    );
    expect(row?.lead_days).toBe(14);
    // Changed and changed back is still a change since.
    const late = await bearer(secret, `/api/v1/audit/${created?.id}/undo`, { body: {} });
    expect(late.statusCode).toBe(409);

    const fresh = ok(
      await bearer(secret, '/api/v1/schedules', {
        body: { subject: { thingId: heater.id }, name: 'Check the anode', everyMonths: 24 },
      }),
      201,
    ) as Json;
    const [add] = await eventsOfSchedule(fresh.id as string);
    ok(await bearer(secret, `/api/v1/audit/${add?.id}/undo`, { body: {} }));
    expect(await own(db, 'SELECT 1 FROM public.schedules WHERE id = $1', [fresh.id])).toHaveLength(
      0,
    );
    const after = await eventsOfSchedule(fresh.id as string);
    expect(after.at(-1)).toMatchObject({ action: 'schedule.create', undo_of: add?.id });
  });

  it('reaches only its own locations, and a viewer’s token changes nothing', async () => {
    const { secret } = await tokenOf(ibrahim, 'write', [garage.id]);
    const elsewhere = await bearer(secret, '/api/v1/schedules', {
      body: { subject: { thingId: heater.id }, name: 'Descale', everyMonths: 12 },
    });
    expect(elsewhere.statusCode).toBe(404);
    const homeOne = ok(
      await call(t, '/api/v1/schedules', {
        as: ibrahim,
        body: { subject: { thingId: heater.id }, name: 'Bleed the valve', everyMonths: 12 },
      }),
      201,
    ) as Json;
    const patch = await bearer(secret, `/api/v1/schedules/${homeOne.id}`, {
      method: 'PATCH',
      body: { active: false },
      headers: { 'if-match': '1' },
    });
    expect(patch.statusCode).toBe(404);

    const viewer = await tokenOf(talia, 'read', [home.id]);
    const res = await bearer(viewer.secret, `/api/v1/schedules/${homeOne.id}`, {
      method: 'PATCH',
      body: { active: false },
      headers: { 'if-match': '1' },
    });
    expect(res.statusCode).toBe(403);
    const [row] = await own<{ active: boolean }>(
      db,
      'SELECT active FROM public.schedules WHERE id = $1',
      [homeOne.id],
    );
    expect(row?.active).toBe(true);
  });

  it('refuses a meter of another thing, here or in another location, as the form does', async () => {
    const both = ok(
      await call(t, '/api/v1/tokens', {
        as: ibrahim,
        body: {
          name: 'both',
          scope: 'write',
          locationIds: [home.id, garage.id],
          confirmCrossLocation: true,
        },
      }),
      201,
    ) as unknown as Made;
    const across = await bearer(both.secret, '/api/v1/schedules', {
      body: {
        subject: { thingId: heater.id },
        name: 'Service',
        everyUnits: '1000',
        meterId: car.meterId,
      },
    });
    expect(across.statusCode).toBe(404);
    const van = await createThing(t, ibrahim, garage, {
      name: 'Van',
      typeId: await builtinType(db, 'car'),
    });
    const vanMeter = (van.meters as { id: string }[])[0]?.id;
    const other = await bearer(both.secret, '/api/v1/schedules', {
      body: {
        subject: { thingId: car.id },
        name: 'Service',
        everyUnits: '1000',
        meterId: vanMeter,
      },
    });
    expect(other.statusCode).toBe(404);
    expect(await own(db, `SELECT 1 FROM public.schedules WHERE name = 'Service'`)).toHaveLength(0);
  });

  it('a token may not undo an add made in the app; an add snoozed since refuses its undo', async () => {
    const { secret } = await tokenOf(ibrahim, 'write', [home.id]);
    const inApp = ok(
      await call(t, '/api/v1/schedules', {
        as: ibrahim,
        body: { subject: { thingId: heater.id }, name: 'Check the valve', everyMonths: 12 },
      }),
      201,
    ) as Json;
    const [appAdd] = await eventsOfSchedule(inApp.id as string);
    const notMine = await bearer(secret, `/api/v1/audit/${appAdd?.id}/undo`, { body: {} });
    expect(notMine.statusCode).toBe(403);

    const mine = ok(
      await bearer(secret, '/api/v1/schedules', {
        body: { subject: { thingId: heater.id }, name: 'Drain the tank', everyMonths: 12 },
      }),
      201,
    ) as Json;
    // Snoozed in the app since: the add is someone's work now.
    ok(
      await call(t, `/api/v1/schedules/${mine.id}/snooze`, {
        as: ibrahim,
        body: { untilDate: '2099-01-01' },
        headers: { 'if-match': '1' },
      }),
    );
    const [add] = await eventsOfSchedule(mine.id as string);
    const late = await bearer(secret, `/api/v1/audit/${add?.id}/undo`, { body: {} });
    expect(late.statusCode).toBe(409);
    expect(late.json()).toMatchObject({ code: 'undo_refused', reason: 'changed_since' });
    expect(await own(db, 'SELECT 1 FROM public.schedules WHERE id = $1', [mine.id])).toHaveLength(
      1,
    );
  });

  it('undoing an add waits while Schedules is off, as deleting one does (409 module_off)', async () => {
    const { secret } = await tokenOf(ibrahim, 'write', [home.id]);
    const made = ok(
      await bearer(secret, '/api/v1/schedules', {
        body: { subject: { thingId: heater.id }, name: 'Flush the pipes', everyMonths: 12 },
      }),
      201,
    ) as Json;
    const [add] = await eventsOfSchedule(made.id as string);
    await own(
      db,
      `INSERT INTO public.location_modules (location_id, module, enabled)
       VALUES ($1, 'schedules', false)
       ON CONFLICT (location_id, module) DO UPDATE SET enabled = false`,
      [home.id],
    );
    try {
      const off = await bearer(secret, `/api/v1/audit/${add?.id}/undo`, { body: {} });
      expect(off.statusCode).toBe(409);
      expect(off.json()).toMatchObject({ code: 'module_off' });
      expect(await own(db, 'SELECT 1 FROM public.schedules WHERE id = $1', [made.id])).toHaveLength(
        1,
      );
    } finally {
      await own(
        db,
        `DELETE FROM public.location_modules WHERE location_id = $1 AND module = 'schedules'`,
        [home.id],
      );
    }
  });

  /** Schedules off in Home while `fn` runs. */
  async function schedulesOff(fn: () => Promise<void>): Promise<void> {
    await own(
      db,
      `INSERT INTO public.location_modules (location_id, module, enabled)
       VALUES ($1, 'schedules', false)
       ON CONFLICT (location_id, module) DO UPDATE SET enabled = false`,
      [home.id],
    );
    try {
      await fn();
    } finally {
      await own(
        db,
        `DELETE FROM public.location_modules WHERE location_id = $1 AND module = 'schedules'`,
        [home.id],
      );
    }
  }

  it('undoing a snooze waits while Schedules is off (409 module_off), and leaves it snoozed', async () => {
    const made = ok(
      await call(t, '/api/v1/schedules', {
        as: ibrahim,
        body: { subject: { thingId: heater.id }, name: 'Check the anode', everyMonths: 24 },
      }),
      201,
    ) as Json;
    ok(
      await call(t, `/api/v1/schedules/${made.id}/snooze`, {
        as: ibrahim,
        body: { untilDate: '2099-01-01' },
        headers: { 'if-match': '1' },
      }),
    );
    const snooze = (await eventsOfSchedule(made.id as string)).find(
      (e) => e.action === 'schedule.snooze',
    );
    await schedulesOff(async () => {
      const off = await call(t, `/api/v1/audit/${snooze?.id}/undo`, { as: ibrahim, body: {} });
      expect(off.statusCode, off.body).toBe(409);
      expect(off.json()).toMatchObject({ code: 'module_off' });
    });
    const [row] = await own<{ snoozed_until: unknown }>(
      db,
      'SELECT snoozed_until FROM public.schedules WHERE id = $1',
      [made.id],
    );
    expect(row?.snoozed_until).not.toBeNull();
  });

  it('undoing a delete waits while Schedules is off (409 module_off), and brings nothing back', async () => {
    const made = ok(
      await call(t, '/api/v1/schedules', {
        as: ibrahim,
        body: { subject: { thingId: heater.id }, name: 'Bleed the radiators', everyMonths: 12 },
      }),
      201,
    ) as Json;
    const gone = await call(t, `/api/v1/schedules/${made.id}`, {
      as: ibrahim,
      method: 'DELETE',
      headers: { 'if-match': '1' },
    });
    expect(gone.statusCode, gone.body).toBeLessThan(300);
    const del = (await eventsOfSchedule(made.id as string)).find(
      (e) => e.action === 'schedule.delete',
    );
    await schedulesOff(async () => {
      const off = await call(t, `/api/v1/audit/${del?.id}/undo`, { as: ibrahim, body: {} });
      expect(off.statusCode, off.body).toBe(409);
      expect(off.json()).toMatchObject({ code: 'module_off' });
    });
    expect(await own(db, 'SELECT 1 FROM public.schedules WHERE id = $1', [made.id])).toHaveLength(
      0,
    );
  });
});
