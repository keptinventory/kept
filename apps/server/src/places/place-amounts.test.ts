import { newId } from '@kept/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, eventsOf, type Json, type Loc, ok, own } from '../../test/things.js';

// An amount on a place follows the money rule whatever its field says now. A place's `custom`
// keeps its values when the place gets another kind, so an amount can sit under a key the new
// kind has as text, or doesn't have at all. As on a thing: it is shown, written over, cleared and
// undone only by someone who sees money there, and its history is a money entry.

let db: TestDb;
let t: TestApp;
let ola: Person; // owner: sees money
let ada: Person; // admin: sees money
let max: Person; // member: sees money
let vic: Person; // viewer: doesn't
let home: Loc;

const WORTH = { amount: '1200', currency: 'EGP' };

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db, {});
  ola = await person(t, db, 'ola');
  ada = await person(t, db, 'ada');
  max = await person(t, db, 'max');
  vic = await person(t, db, 'vic');
  home = await createLocation(t, db, ola, 'complete');
  await join(db, home.id, ada.userId, 'admin');
  await join(db, home.id, max.userId, 'member');
  await join(db, home.id, vic.userId, 'viewer');
  for (const [key, worth] of [
    ['vault_room', 'money'],
    ['plain_room', 'text'],
    ['bare_room', null],
  ] as const) {
    const kind = newId();
    await own(
      db,
      `INSERT INTO public.place_kinds (id, owner_account_id, key, name, icon)
       VALUES ($1, $2, $3, $3, 'lucide:warehouse')`,
      [kind, home.accountId, key],
    );
    await own(
      db,
      `INSERT INTO public.type_fields (owner_account_id, place_kind_id, key, label, kind, sort)
       VALUES ($1, $2, 'paint', 'Paint', 'text', 1)`,
      [home.accountId, kind],
    );
    if (worth) {
      await own(
        db,
        `INSERT INTO public.type_fields (owner_account_id, place_kind_id, key, label, kind, sort)
         VALUES ($1, $2, 'worth', 'Worth', $3, 2)`,
        [home.accountId, kind, worth],
      );
    }
  }
});

const view = async (as: Person, id: string) => ok(await call(t, `/api/v1/places/${id}`, { as }));

async function send(as: Person, id: string, body: object) {
  const current = await view(ola, id);
  return call(t, `/api/v1/places/${id}`, {
    method: 'PATCH',
    as,
    headers: { 'if-match': String(current.rowVersion) },
    body,
  });
}

const history = async (as: Person, id: string) =>
  ok(await call(t, `/api/v1/places/${id}/history`, { as }));

/** A place whose amount was given while its kind had a Money field, then moved to `kindKey`. */
async function movedTo(kindKey: string): Promise<string> {
  const id = newId();
  await own(
    db,
    `INSERT INTO public.places (id, location_id, name, kind_key, custom)
     VALUES ($1, $2, 'Strongroom', 'vault_room', '{"paint":"white"}')`,
    [id, home.id],
  );
  ok(await send(ola, id, { custom: { worth: WORTH } }));
  ok(await send(ola, id, { kindKey }));
  return id;
}

/** Money off for the location while `run` goes on: then nobody there sees amounts. */
async function withMoneyOff(run: () => Promise<void>): Promise<void> {
  const set = (enabled: boolean) =>
    call(t, `/api/v1/locations/${home.id}/modules`, {
      as: ola,
      body: { module: 'money', enabled },
    });
  ok(await set(false));
  try {
    await run();
  } finally {
    ok(await set(true));
  }
}

describe('an amount whose field is no longer Money', () => {
  it('is on the page of someone who sees money, and not on a viewer’s', async () => {
    const id = await movedTo('plain_room');
    expect((await view(max, id)).custom).toEqual({ paint: 'white', worth: WORTH });
    expect((await view(vic, id)).custom).toEqual({ paint: 'white' });
  });

  it.each(['plain_room', 'bare_room'])(
    'is a money entry in history once cleared (%s)',
    async (kind) => {
      const id = await movedTo(kind);
      ok(await send(max, id, { custom: { worth: null } }));
      const [stored] = (await eventsOf(db, home.id, id)).slice(-1);
      expect(stored?.diff['custom.worth']).toEqual({ before: WORTH, after: null, class: 'money' });
      expect(JSON.stringify(await history(vic, id))).not.toContain('1200');
      expect(JSON.stringify(await history(max, id))).toContain('1200');
    },
  );

  it('is hidden in the history written before, which has it as a plain entry', async () => {
    const id = await movedTo('plain_room');
    ok(await send(max, id, { custom: { worth: null } }));
    const [stored] = (await eventsOf(db, home.id, id)).slice(-1);
    await own(
      db,
      `UPDATE public.audit_events
          SET diff = jsonb_set(diff, '{custom.worth,class}', '"plain"') WHERE id = $1`,
      [stored?.id],
    );
    expect(JSON.stringify(await history(vic, id))).not.toContain('1200');
    expect(JSON.stringify(await history(max, id))).toContain('1200');
  });

  it.each([
    ['plain_room', 'Sold'],
    ['plain_room', null],
    ['bare_room', null],
  ])(
    'is not written over or cleared by someone it is hidden from (%s, %s)',
    async (kind, worth) => {
      const id = await movedTo(kind);
      await withMoneyOff(async () => {
        const res = await send(max, id, { custom: { worth } });
        expect(res.statusCode).toBe(409);
        expect(res.json()).toMatchObject({ code: 'module_off' });
        // Another field is still theirs to change, and the amount stays.
        ok(await send(max, id, { custom: { paint: 'Sage' } }));
      });
      expect(
        (await own<{ custom: Json }>(db, 'SELECT custom FROM public.places WHERE id = $1', [id]))[0]
          ?.custom,
      ).toEqual({
        paint: 'Sage',
        worth: WORTH,
      });
    },
  );

  it.each(['Sold', null])('nor in the same save that changes the kind (%s)', async (worth) => {
    const id = await movedTo('vault_room');
    await withMoneyOff(async () => {
      const res = await send(max, id, { kindKey: 'plain_room', custom: { worth } });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'module_off' });
    });
    const now = await view(max, id);
    expect(now).toMatchObject({ kindKey: 'vault_room', custom: { worth: WORTH } });
  });

  it('is put back by Undo only for someone who sees money, as a money entry again', async () => {
    const id = await movedTo('plain_room');
    ok(await send(max, id, { custom: { worth: 'Sold' } }));
    const [edit] = (await eventsOf(db, home.id, id)).slice(-1);
    // As an entry from before is stored.
    await own(
      db,
      `UPDATE public.audit_events
          SET diff = jsonb_set(diff, '{custom.worth,class}', '"plain"') WHERE id = $1`,
      [edit?.id],
    );
    const undo = () => call(t, `/api/v1/audit/${edit?.id}/undo`, { as: max, body: {} });
    await withMoneyOff(async () => {
      const res = await undo();
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'module_off' });
    });
    ok(await undo());
    expect((await view(max, id)).custom).toEqual({ paint: 'white', worth: WORTH });
    const [back] = (await eventsOf(db, home.id, id)).slice(-1);
    expect(back?.diff['custom.worth']).toEqual({ before: 'Sold', after: WORTH, class: 'money' });
  });
});
