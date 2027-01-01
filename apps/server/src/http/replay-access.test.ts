import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Json, type Loc, ok, own } from '../../test/things.js';
import { withScope } from '../db/scope.js';
import { storedResponse, withIdempotency } from './conventions.js';
import { type Access, replayRefusal } from './replay-access.js';

// A repeated request (the same Idempotency-Key) gets its stored answer only while the person can
// still see what they could then. Ibrahim owns Home and Garage; Louis is a member of both.

const db: TestDb = await testDb();
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let home: Loc;
let garage: Loc;
let drill: Json;
/** Louis's membership of Home. */
let membership: string;
let n = 0;

beforeAll(async () => {
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  home = await createLocation(t, db, ibrahim, 'complete');
  garage = await createLocation(t, db, ibrahim, 'complete', 'Garage');
});
afterAll(async () => {
  await t.app.close();
});

beforeEach(async () => {
  await own(db, 'DELETE FROM public.memberships WHERE user_id = $1 AND location_id = ANY ($2)', [
    louis.userId,
    [home.id, garage.id],
  ]);
  await setMoney(true);
  membership = await join(db, home.id, louis.userId, 'member');
  await join(db, garage.id, louis.userId, 'member');
  drill = await createThing(t, ibrahim, home, { name: 'Drill' });
});

function setMoney(on: boolean) {
  return own(
    db,
    `INSERT INTO public.location_modules (location_id, module, enabled) VALUES ($1, 'money', $2)
     ON CONFLICT (location_id, module) DO UPDATE SET enabled = excluded.enabled`,
    [home.id, on],
  );
}

/** Louis writes the drill's serial and notes; the function sends that very request again. */
async function written(): Promise<() => Promise<LightMyRequestResponse>> {
  const key = `drill-${++n}`;
  const send = () =>
    call(t, `/api/v1/things/${drill.id}`, {
      method: 'PATCH',
      as: louis,
      headers: { 'if-match': String(drill.rowVersion), 'idempotency-key': key },
      body: { serial: 'SN-4711', notes: 'Behind the paint' },
    });
  const first = await send();
  expect(ok(first)).toMatchObject({ serial: 'SN-4711' });
  const again = await send();
  expect(again.headers['idempotent-replayed']).toBe('true');
  expect(again.json()).toEqual(first.json());
  return send;
}

function refused(res: LightMyRequestResponse, status: number): void {
  expect(res.statusCode, res.body).toBe(status);
  expect(res.headers['idempotent-replayed']).toBeUndefined();
  expect(res.headers['x-kept-audit-event']).toBeUndefined();
  expect(res.body).not.toContain('SN-4711');
  expect(res.body).not.toContain('Behind the paint');
}

describe('a repeated request', () => {
  it('is a 404 for someone removed from the location, as the thing itself is', async () => {
    const send = await written();
    const removed = await call(t, `/api/v1/locations/${home.id}/members/${membership}`, {
      method: 'DELETE',
      as: ibrahim,
    });
    expect(removed.statusCode, removed.body).toBe(204);
    expect((await call(t, `/api/v1/things/${drill.id}`, { as: louis })).statusCode).toBe(404);
    refused(await send(), 404);
    // Nothing was written by asking, and it is answered again once they are back.
    await join(db, home.id, louis.userId, 'member');
    const back = await send();
    expect(back.headers['idempotent-replayed']).toBe('true');
    expect(ok(back)).toMatchObject({ serial: 'SN-4711' });
    expect(ok(await call(t, `/api/v1/things/${drill.id}`, { as: ibrahim })).rowVersion).toBe(
      Number(drill.rowVersion) + 1,
    );
  });

  it('is a 404 once the membership has run out', async () => {
    const send = await written();
    await own(
      db,
      `UPDATE public.memberships SET expires_at = now() - interval '1 minute' WHERE id = $1`,
      [membership],
    );
    refused(await send(), 404);
  });

  it('is a 403 for someone who is now a viewer, as the write itself would be', async () => {
    const send = await written();
    await own(db, `UPDATE public.memberships SET role = 'viewer' WHERE id = $1`, [membership]);
    refused(await send(), 403);
  });

  it('is a 403 once the location no longer shows them money', async () => {
    const send = await written();
    await setMoney(false);
    refused(await send(), 403);
    await setMoney(true);
    expect((await send()).headers['idempotent-replayed']).toBe('true');
  });

  it('is answered when they can see more than they could', async () => {
    const send = await written();
    await own(db, `UPDATE public.memberships SET role = 'admin' WHERE id = $1`, [membership]);
    const attic = await createLocation(t, db, ibrahim, 'essentials', 'Attic');
    await join(db, attic.id, louis.userId, 'viewer');
    expect((await send()).headers['idempotent-replayed']).toBe('true');
  });

  it('of leaving a location is answered to the person who left', async () => {
    const leave = () =>
      call(t, `/api/v1/locations/${home.id}/members/${membership}`, {
        method: 'DELETE',
        as: louis,
        headers: { 'idempotency-key': `leave-${membership}` },
      });
    expect((await leave()).statusCode).toBe(204);
    const again = await leave();
    expect(again.statusCode, again.body).toBe(204);
    expect(again.headers['idempotent-replayed']).toBe('true');
  });
});

describe('the store itself', () => {
  const asLouis = <T>(fn: Parameters<typeof withScope<T>>[2]) =>
    withScope(db.pools.app, { userId: louis.userId, mfa: false }, fn);

  it('refuses through storedResponse() too, which a route asks before it acts', async () => {
    const key = `store-${++n}`;
    const answer = { status: 200, body: { ok: true } };
    await asLouis((tx) => withIdempotency(tx, louis.userId, key, 'h', async () => answer));
    const ask = () => asLouis((tx) => storedResponse(tx, louis.userId, key, 'h'));
    expect(await ask()).toEqual(answer);
    await own(db, 'DELETE FROM public.memberships WHERE id = $1', [membership]);
    await expect(ask()).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });

  it('does not repeat an answer kept before access was recorded with it', async () => {
    const key = `old-${++n}`;
    await own(
      db,
      `INSERT INTO public.idempotency_keys (user_id, key, request_hash, response)
       VALUES ($1, $2, 'h', '{"status": 200, "body": {"serial": "SN-4711"}}')`,
      [louis.userId, key],
    );
    const again = asLouis((tx) =>
      withIdempotency(tx, louis.userId, key, 'h', async () => {
        throw new Error('must not run again');
      }),
    );
    await expect(again).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });
});

describe('replayRefusal()', () => {
  const at = (locations: Access['locations'], admin = false): Access => ({ admin, locations });
  const member = { role: 'member', money: true } as const;

  it('passes the same access, and more', () => {
    expect(replayRefusal(at({}), at({ a: member }))).toBeNull();
    expect(replayRefusal(at({ a: member }), at({ a: { role: 'owner', money: true } }))).toBeNull();
    expect(
      replayRefusal(at({ a: { role: 'viewer', money: false } }), at({ a: member }, true)),
    ).toBeNull();
  });

  it('is 404 for a lost location before it is 403 for a lesser role', () => {
    const then = at({ a: { role: 'admin', money: true }, b: member });
    expect(replayRefusal(then, at({ a: member }))?.status).toBe(404);
    expect(replayRefusal(then, at({ a: member, b: member }))?.status).toBe(403);
  });

  it('is 403 for someone who is no longer an instance admin', () => {
    expect(replayRefusal(at({}, true), at({}))?.status).toBe(403);
  });
});
