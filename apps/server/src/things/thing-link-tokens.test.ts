import type { LightMyRequestResponse } from 'fastify';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Json, type Loc, ok, own } from '../../test/things.js';

// #631 (part 2): a write token links a thing to another (POST /api/v1/things/:id/links) and
// removes a link (DELETE /api/v1/thing-links/:linkId), the thing page's Links: the same checks
// as the app (`things.edit`, both things live and in one location), each change audited as the
// token and undoable for 7 days, in the app too. A read token changes nothing, and a token
// reaches only its own locations. Paperless links stay with the app (D248). Ibrahim owns Home
// and the Garage; Talia is a viewer of Home.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let talia: Person;
let home: Loc;
let garage: Loc;
let mower: Json;
let module: Json;

type Made = { token: { id: string }; secret: string };

async function tokenOf(who: Person, scope: 'read' | 'write', locationIds: string[]) {
  const res = await call(t, '/api/v1/tokens', {
    as: who,
    body: {
      name: `${scope} links`,
      scope,
      locationIds,
      // Home and the Garage have different members: say it is meant.
      ...(locationIds.length > 1 ? { confirmCrossLocation: true } : {}),
    },
  });
  return ok(res, 201) as unknown as Made;
}

function bearer(
  secret: string,
  url: string,
  opts: { method?: 'DELETE'; body?: unknown } = {},
): Promise<LightMyRequestResponse> {
  return call(t, url, { ...opts, headers: { authorization: `Bearer ${secret}` } });
}

const linkEvents = (id: string) =>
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
      WHERE entity_type = 'thing_link' AND entity_id = $1 ORDER BY at, id`,
    [id],
  );

const linkRow = async (id: string) =>
  (
    await own<{ from_thing_id: string; to_thing_id: string; kind: string }>(
      db,
      'SELECT from_thing_id, to_thing_id, kind FROM public.thing_links WHERE id = $1',
      [id],
    )
  )[0];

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
  mower = await createThing(t, ibrahim, home, { name: 'Robot mower' });
  module = await createThing(t, ibrahim, home, { name: 'Robonect module' });
}, 120_000);

describe('thing links with a personal token (#631)', () => {
  it('a read token may neither link nor unlink', async () => {
    const { secret } = await tokenOf(ibrahim, 'read', [home.id]);
    const res = await bearer(secret, `/api/v1/things/${module.id}/links`, {
      body: { toThingId: mower.id, kind: 'accessory_of' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'token_scope' });
    const link = ok(
      await call(t, `/api/v1/things/${module.id}/links`, {
        as: ibrahim,
        body: { toThingId: mower.id, kind: 'related' },
      }),
      201,
    );
    const gone = await bearer(secret, `/api/v1/thing-links/${link.id}`, { method: 'DELETE' });
    expect(gone.statusCode).toBe(403);
    expect(await linkRow(link.id)).toBeTruthy();
  });

  it('a write token links and unlinks, audited as the token, each undoable by it', async () => {
    const { token, secret } = await tokenOf(ibrahim, 'write', [home.id]);
    const link = ok(
      await bearer(secret, `/api/v1/things/${module.id}/links`, {
        body: { toThingId: mower.id, kind: 'accessory_of' },
      }),
      201,
    );
    expect(link).toMatchObject({
      kind: 'accessory_of',
      direction: 'from',
      thing: { id: mower.id },
    });
    // The app's checks: not to itself, not twice.
    const self = await bearer(secret, `/api/v1/things/${module.id}/links`, {
      body: { toThingId: module.id, kind: 'related' },
    });
    expect(self.statusCode).toBe(400);
    const twice = await bearer(secret, `/api/v1/things/${module.id}/links`, {
      body: { toThingId: mower.id, kind: 'accessory_of' },
    });
    expect(twice.statusCode).toBe(409);

    const [made] = await linkEvents(link.id);
    expect(made).toMatchObject({ action: 'thing.link', actor_type: 'token', actor_id: token.id });
    expect(made?.undoable_until).not.toBeNull();

    const removed = await bearer(secret, `/api/v1/thing-links/${link.id}`, { method: 'DELETE' });
    expect(removed.statusCode).toBe(204);
    expect(await linkRow(link.id)).toBeUndefined();
    const [, unlinked] = await linkEvents(link.id);
    expect(unlinked).toMatchObject({
      action: 'thing.unlink',
      actor_type: 'token',
      actor_id: token.id,
    });
    expect(unlinked?.undoable_until).not.toBeNull();

    // Undo the unlink: the link comes back with its id.
    ok(await bearer(secret, `/api/v1/audit/${unlinked?.id}/undo`, { body: {} }));
    expect(await linkRow(link.id)).toEqual({
      from_thing_id: module.id,
      to_thing_id: mower.id,
      kind: 'accessory_of',
    });
    // The link was removed and put back since it was made: its own undo is refused.
    const late = await bearer(secret, `/api/v1/audit/${made?.id}/undo`, { body: {} });
    expect(late.statusCode, late.body).toBe(409);
    expect(late.json()).toMatchObject({ code: 'undo_refused' });

    // A fresh link's undo removes it.
    const spare = ok(
      await bearer(secret, `/api/v1/things/${module.id}/links`, {
        body: { toThingId: mower.id, kind: 'spare_part_for' },
      }),
      201,
    );
    const [add] = await linkEvents(spare.id);
    ok(await bearer(secret, `/api/v1/audit/${add?.id}/undo`, { body: {} }));
    expect(await linkRow(spare.id)).toBeUndefined();
    const after = await linkEvents(spare.id);
    expect(after.at(-1)).toMatchObject({ action: 'thing.link', undo_of: add?.id });
  });

  it('undoing an unlink is refused once a thing is gone or the same link is back', async () => {
    const charger = await createThing(t, ibrahim, home, { name: 'Charger' });
    const link = ok(
      await call(t, `/api/v1/things/${charger.id}/links`, {
        as: ibrahim,
        body: { toThingId: mower.id, kind: 'bundled_with' },
      }),
      201,
    );
    expect(
      (await call(t, `/api/v1/thing-links/${link.id}`, { as: ibrahim, method: 'DELETE' }))
        .statusCode,
    ).toBe(204);
    const again = ok(
      await call(t, `/api/v1/things/${charger.id}/links`, {
        as: ibrahim,
        body: { toThingId: mower.id, kind: 'bundled_with' },
      }),
      201,
    );
    const [, unlinked] = await linkEvents(link.id);
    const refused = await call(t, `/api/v1/audit/${unlinked?.id}/undo`, { as: ibrahim, body: {} });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'undo_refused' });
    expect(await linkRow(again.id)).toBeTruthy();
  });

  it('reaches only its own locations, and a viewer’s token links nothing', async () => {
    const { secret } = await tokenOf(ibrahim, 'write', [garage.id]);
    const res = await bearer(secret, `/api/v1/things/${module.id}/links`, {
      body: { toThingId: mower.id, kind: 'related' },
    });
    expect(res.statusCode).toBe(404);
    const homeLink = ok(
      await call(t, `/api/v1/things/${mower.id}/links`, {
        as: ibrahim,
        body: { toThingId: module.id, kind: 'related' },
      }),
      201,
    );
    const gone = await bearer(secret, `/api/v1/thing-links/${homeLink.id}`, { method: 'DELETE' });
    expect(gone.statusCode).toBe(404);
    // Things in two locations are never linked, whichever the token reaches.
    const both = await tokenOf(ibrahim, 'write', [home.id, garage.id]);
    const trailer = await createThing(t, ibrahim, garage, { name: 'Trailer' });
    const across = await bearer(both.secret, `/api/v1/things/${mower.id}/links`, {
      body: { toThingId: trailer.id, kind: 'related' },
    });
    expect(across.statusCode).toBe(400);

    const viewer = await tokenOf(talia, 'read', [home.id]);
    const v = await bearer(viewer.secret, `/api/v1/thing-links/${homeLink.id}`, {
      method: 'DELETE',
    });
    expect(v.statusCode).toBe(403);
    expect(await linkRow(homeLink.id)).toBeTruthy();
  });
});
