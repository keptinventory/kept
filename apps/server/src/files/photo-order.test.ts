import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { seedThing, type TestFiles, testFiles, uniqueJpeg, upload } from '../../test/files.js';
import { auditOf, call, join, type Person, peopleApp, person } from '../../test/people.js';
import { ownerTx } from '../../test/tenancy.js';
import { attachFiles } from '../capture/service.js';

// A thing's photo order (#503): the first photo is its cover, the one lists and its page show.
// PUT /api/v1/things/:id/photo-order puts the photos it names first, in that order, and the rest
// after them as they were. Making a photo the cover is that route with the one photo.

let db: TestDb;
let t: TestApp;
let files: TestFiles;
let ann: Person; // owner
let bob: Person; // member
let vic: Person; // viewer
let home: string;

type AttachmentView = { id: string; sort: number; file: { id: string } | null };
type ThingView = { photos: AttachmentView[] };

const own = <T>(text: string, values: unknown[] = []) =>
  ownerTx(db, async (c) => (await c.query(text, values)).rows as T[]);

async function newLocation(as: Person, name: string): Promise<string> {
  const res = await call(t, '/api/v1/locations', {
    as,
    body: {
      name,
      kind: 'home',
      preset: 'household',
      timezone: 'Africa/Cairo',
      currency: 'EGP',
      rooms: [],
    },
  });
  expect(res.statusCode, res.body).toBe(201);
  return (res.json() as { id: string }).id;
}

/** A new photo's file, uploaded by `as`: its id. */
async function uploadPhoto(app: TestApp, as: Person): Promise<string> {
  const up = await upload(app, as, home, await uniqueJpeg());
  expect(up.statusCode, up.body).toBe(201);
  return (up.json() as { id: string }).id;
}

/** `fileId` attached to `thingId` as a photo by `as`. */
async function attachPhoto(
  app: TestApp,
  as: Person,
  thingId: string,
  fileId: string,
): Promise<AttachmentView> {
  const res = await call(app, '/api/v1/attachments', {
    as,
    body: { locationId: home, fileId, subject: { thingId }, role: 'photo' },
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as AttachmentView;
}

/** A new photo on `thingId`, uploaded and attached by `as`. */
async function addPhoto(app: TestApp, as: Person, thingId: string): Promise<AttachmentView> {
  return attachPhoto(app, as, thingId, await uploadPhoto(app, as));
}

const putOrder = (as: Person, thingId: string, order: string[], expected?: string[]) =>
  call(t, `/api/v1/things/${thingId}/photo-order`, {
    as,
    method: 'PUT',
    body: expected ? { order, expected } : { order },
  });

async function photoIds(thingId: string): Promise<string[]> {
  const res = await call(t, `/api/v1/things/${thingId}`, { as: vic });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as ThingView).photos.map((p) => p.id);
}

async function coverOf(thingId: string): Promise<string | null> {
  const [row] = await own<{ cover_file_id: string | null }>(
    'SELECT cover_file_id FROM public.things WHERE id = $1',
    [thingId],
  );
  return row?.cover_file_id ?? null;
}

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  files = await testFiles();
  t = await peopleApp(db, { files });
  ann = await person(t, db, 'ann');
  bob = await person(t, db, 'bob');
  vic = await person(t, db, 'vic');
  home = await newLocation(ann, 'Home');
  await join(db, home, bob.userId, 'member');
  await join(db, home, vic.userId, 'viewer');
});

afterAll(async () => {
  await t.app.close();
  await files.cleanup();
});

describe('PUT /api/v1/things/:id/photo-order', () => {
  // catalogue: PUT /api/v1/things/:id/photo-order
  it('puts the photos in a new order, makes the first the cover, and audits thing.photo_order', async () => {
    const drill = await seedThing(db, home, 'Drill');
    const a = await addPhoto(t, ann, drill);
    const b = await addPhoto(t, bob, drill);
    const c = await addPhoto(t, ann, drill);
    expect(await photoIds(drill)).toEqual([a.id, b.id, c.id]);
    expect(await coverOf(drill)).toBe(a.file?.id);

    // A member reorders photos someone else added too: the order is the thing's.
    const res = await putOrder(bob, drill, [c.id, a.id, b.id]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ order: [c.id, a.id, b.id] });
    expect(await photoIds(drill)).toEqual([c.id, a.id, b.id]);
    expect(await coverOf(drill)).toBe(c.file?.id);

    const [event] = (await auditOf(db, home))
      .filter((e) => e.action === 'thing.photo_order')
      .slice(-1);
    expect(event?.actor_id).toBe(bob.userId);
    expect(event?.diff).toMatchObject({
      order: { before: [a.id, b.id, c.id], after: [c.id, a.id, b.id] },
    });
  });

  it('makes one photo the cover and keeps the others in their order', async () => {
    const saw = await seedThing(db, home, 'Saw');
    const a = await addPhoto(t, ann, saw);
    const b = await addPhoto(t, ann, saw);
    const c = await addPhoto(t, ann, saw);
    const res = await putOrder(ann, saw, [c.id]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ order: [c.id, a.id, b.id] });
    expect(await coverOf(saw)).toBe(c.file?.id);
  });

  it('adds a later photo at the end, after a reorder', async () => {
    const lamp = await seedThing(db, home, 'Lamp');
    const a = await addPhoto(t, ann, lamp);
    const b = await addPhoto(t, ann, lamp);
    expect((await putOrder(ann, lamp, [b.id, a.id])).statusCode).toBe(200);
    const c = await addPhoto(t, ann, lamp);
    expect(await photoIds(lamp)).toEqual([b.id, a.id, c.id]);
    expect(await coverOf(lamp)).toBe(b.file?.id);
  });

  it('leaves the order as it is when nothing moves, and writes no audit row', async () => {
    const kettle = await seedThing(db, home, 'Kettle');
    const a = await addPhoto(t, ann, kettle);
    const b = await addPhoto(t, ann, kettle);
    const before = (await auditOf(db, home)).filter((e) => e.action === 'thing.photo_order');
    const res = await putOrder(ann, kettle, [a.id, b.id]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ order: [a.id, b.id] });
    const after = (await auditOf(db, home)).filter((e) => e.action === 'thing.photo_order');
    expect(after).toHaveLength(before.length);
  });

  it('refuses a viewer, a photo of another thing, a repeated photo, and an unknown thing', async () => {
    const fan = await seedThing(db, home, 'Fan');
    const heater = await seedThing(db, home, 'Heater');
    const a = await addPhoto(t, ann, fan);
    const b = await addPhoto(t, ann, fan);
    const other = await addPhoto(t, ann, heater);
    expect((await putOrder(vic, fan, [b.id, a.id])).statusCode).toBe(403);
    // A photo that isn't (or no longer is) one of this thing's: the page reloads and tries again.
    const stale = await putOrder(ann, fan, [other.id, a.id]);
    expect(stale.statusCode, stale.body).toBe(409);
    expect((await putOrder(ann, fan, [a.id, a.id])).statusCode).toBe(400);
    expect((await putOrder(ann, fan, [])).statusCode).toBe(400);
    const unknown = '00000000-0000-4000-8000-000000000000';
    expect((await putOrder(ann, unknown, [a.id])).statusCode).toBe(404);
    expect(await photoIds(fan)).toEqual([a.id, b.id]);
  });

  // The thing's page shows its first 50 photos, so the sheet moves those and sends those as the
  // order it saw; the photos after them stay where they are. Link-only photos keep it quick.
  it.each([51, 250])(
    'moves the photos of a thing with %i, more than its page shows',
    async (count) => {
      const album = await seedThing(db, home, 'Album');
      const all = (
        await own<{ id: string }>(
          `INSERT INTO public.attachments (location_id, url, thing_id, role, sort, created_by)
         SELECT $1, 'https://example.com/photo-' || n || '.jpg', $2, 'photo', n, $3
           FROM generate_series(0, $4::int - 1) AS n
         RETURNING id`,
          [home, album, ann.userId, count],
        )
      ).map((r) => r.id);
      const shown = await photoIds(album);
      expect(shown).toEqual(all.slice(0, 50));

      // Move photo 2 earlier, as the sheet does it: the order it made, and the order it saw.
      const [first = '', second = ''] = shown;
      const moved = [second, first, ...shown.slice(2)];
      const res = await putOrder(bob, album, moved, shown);
      expect(res.statusCode, res.body).toBe(200);
      const after = [...moved, ...all.slice(50)];
      expect(res.json()).toEqual({ order: after });
      const sorts = await own<{ id: string }>(
        `SELECT id FROM public.attachments WHERE thing_id = $1 AND role = 'photo'
        ORDER BY sort, created_at, id`,
        [album],
      );
      expect(sorts.map((r) => r.id)).toEqual(after);

      // A move made from the 50 the caller saw is still refused once one of those has moved.
      const stale = await putOrder(ann, album, shown, shown);
      expect(stale.statusCode, stale.body).toBe(409);
    },
  );
});

describe('PUT /api/v1/things/:id/photo-order, racing', () => {
  it('refuses a move made from an order that has changed since (409), and takes a current one', async () => {
    const shelf = await seedThing(db, home, 'Shelf');
    const a = await addPhoto(t, ann, shelf);
    const b = await addPhoto(t, ann, shelf);
    const c = await addPhoto(t, ann, shelf);
    const seen = [a.id, b.id, c.id];
    // Someone else made c the cover meanwhile.
    expect((await putOrder(bob, shelf, [c.id])).statusCode).toBe(200);
    const stale = await putOrder(ann, shelf, [b.id, a.id, c.id], seen);
    expect(stale.statusCode, stale.body).toBe(409);
    expect(await photoIds(shelf)).toEqual([c.id, a.id, b.id]);
    // A photo added since goes after the ones the caller saw: their move still goes ahead.
    const d = await addPhoto(t, ann, shelf);
    const now = [c.id, a.id, b.id];
    const fresh = await putOrder(ann, shelf, [a.id, c.id, b.id], now);
    expect(fresh.statusCode, fresh.body).toBe(200);
    expect(await photoIds(shelf)).toEqual([a.id, c.id, b.id, d.id]);
    // One of the photos the caller saw, removed since: stale.
    const gone = await call(t, `/api/v1/attachments/${b.id}`, { as: ann, method: 'DELETE' });
    expect(gone.statusCode, gone.body).toBe(204);
    const seenB = [a.id, c.id, b.id, d.id];
    expect((await putOrder(ann, shelf, [c.id, a.id], seenB)).statusCode).toBe(409);
    expect(await photoIds(shelf)).toEqual([a.id, c.id, d.id]);
  });

  /**
   * Runs `request` while another transaction holds the thing's row (FOR NO KEY UPDATE, what a
   * reorder and a thing photo's upload take): it must wait until that transaction ends.
   */
  async function waitsForTheThing<T>(thingId: string, request: () => Promise<T>): Promise<T> {
    let pending: Promise<T> | undefined;
    await ownerTx(db, async (c) => {
      await c.query('SELECT 1 FROM public.things WHERE id = $1 FOR NO KEY UPDATE', [thingId]);
      let done = false;
      pending = request().finally(() => {
        done = true;
      });
      await new Promise((r) => setTimeout(r, 500));
      expect(done, 'it went ahead while the thing was locked').toBe(false);
    });
    return pending as Promise<T>;
  }

  it('locks the thing before reading its photos, so reorders and uploads take turns', async () => {
    const desk = await seedThing(db, home, 'Desk');
    const a = await addPhoto(t, ann, desk);
    const b = await addPhoto(t, ann, desk);
    const c = await addPhoto(t, ann, desk);
    // The cover stays a, so nothing but the lock under test touches the thing's row.
    const moved = await waitsForTheThing(desk, () => putOrder(ann, desk, [a.id, c.id, b.id]));
    expect(moved.statusCode, moved.body).toBe(200);
    // Uploaded first: only attaching it takes the thing's lock, and the upload alone could
    // outlast the wait on a slow runner and pass without the lock.
    const fileId = await uploadPhoto(t, ann);
    const added = await waitsForTheThing(desk, () => attachPhoto(t, ann, desk, fileId));
    expect(await photoIds(desk)).toEqual([a.id, c.id, b.id, added.id]);
  });

  // D393: a photo's change and removal take the thing's lock first, as a reorder does, so the
  // two can't each hold a lock the other waits for (removing the cover writes the thing's row).
  it('locks the thing before a photo is changed or removed, so they wait for a reorder', async () => {
    const lamp = await seedThing(db, home, 'Desk lamp');
    const a = await addPhoto(t, ann, lamp);
    const b = await addPhoto(t, ann, lamp);
    const c = await addPhoto(t, ann, lamp);
    // Neither touches the cover, so only the lock under test can make them wait.
    const renamed = await waitsForTheThing(lamp, () =>
      call(t, `/api/v1/attachments/${b.id}`, {
        as: ann,
        method: 'PATCH',
        body: { name: 'Back' },
        headers: { 'if-match': '1' },
      }),
    );
    expect(renamed.statusCode, renamed.body).toBe(200);
    const removed = await waitsForTheThing(lamp, () =>
      call(t, `/api/v1/attachments/${c.id}`, { as: ann, method: 'DELETE' }),
    );
    expect(removed.statusCode, removed.body).toBe(204);
    expect(await photoIds(lamp)).toEqual([a.id, b.id]);
  });

  // The #606 review: the thing locked is the one the photo was on when it was read. A photo that
  // moved to another thing while the change waited for that lock is refused, not changed under a
  // lock on the wrong thing. The change names the version the move left (2), so the version
  // check alone can't refuse it.
  it('refuses a photo change (409) when the photo moved to another thing while it waited', async () => {
    const lamp = await seedThing(db, home, 'Floor lamp');
    const shade = await seedThing(db, home, 'Lamp shade');
    const a = await addPhoto(t, ann, lamp);
    let pending: Promise<Awaited<ReturnType<typeof call>>> | undefined;
    await ownerTx(db, async (c) => {
      await c.query('SELECT 1 FROM public.things WHERE id = $1 FOR NO KEY UPDATE', [lamp]);
      pending = call(t, `/api/v1/attachments/${a.id}`, {
        as: ann,
        method: 'PATCH',
        body: { name: 'Front' },
        headers: { 'if-match': '2' },
      });
      await new Promise((r) => setTimeout(r, 500));
      await c.query('UPDATE public.attachments SET thing_id = $2 WHERE id = $1', [a.id, shade]);
    });
    const res = await (pending as NonNullable<typeof pending>);
    expect(res.statusCode, res.body).toBe(409);
    const [row] = await own<{ name: string | null; thing_id: string }>(
      'SELECT name, thing_id FROM public.attachments WHERE id = $1',
      [a.id],
    );
    expect(row).toEqual({ name: null, thing_id: shade });
  });

  it('locks the thing before a capture numbers the photos it attaches', async () => {
    const tent = await seedThing(db, home, 'Tent');
    const a = await addPhoto(t, ann, tent);
    const fileId = await uploadPhoto(t, ann);
    const [added] = await waitsForTheThing(tent, () =>
      ownerTx(db, async (c) => {
        await c.query(`SELECT set_config('app.user_id', $1, true)`, [ann.userId]);
        return attachFiles(c, home, { thingId: tent }, 'photo', [fileId]);
      }),
    );
    expect(await photoIds(tent)).toEqual([a.id, added]);
  });

  it('is a 404 for a thing in the Trash', async () => {
    const chair = await seedThing(db, home, 'Chair');
    const a = await addPhoto(t, ann, chair);
    const b = await addPhoto(t, ann, chair);
    const trashed = await call(t, `/api/v1/things/${chair}/trash`, { as: ann, body: {} });
    expect(trashed.statusCode, trashed.body).toBe(200);
    expect((await putOrder(ann, chair, [b.id, a.id])).statusCode).toBe(404);
  });
});

describe('room photos under review on a box (#435)', () => {
  it('lets the others move while one is first, never puts one first, and marks them', async () => {
    // As a member: a viewer doesn't see photos under review at all.
    const asAnn = async (id: string) =>
      ((await call(t, `/api/v1/things/${id}`, { as: ann })).json() as ThingView).photos.map(
        (p) => p.id,
      );
    const box = await seedThing(db, home, 'Archive box');
    const [r0, r1] = (
      await own<{ id: string }>(
        `INSERT INTO public.attachments (location_id, url, thing_id, role, sort, in_review,
                                         created_by)
         SELECT $1, 'https://example.com/room-' || n || '.jpg', $2, 'photo', n, true, $3
           FROM generate_series(0, 1) AS n
         RETURNING id`,
        [home, box, ann.userId],
      )
    ).map((r) => r.id) as [string, string];
    const plain = await addPhoto(t, ann, box);
    expect(await asAnn(box)).toEqual([r0, r1, plain.id]);
    // The room photo already first doesn't stop the others moving.
    const moved = await putOrder(bob, box, [r0, plain.id, r1], [r0, r1, plain.id]);
    expect(moved.statusCode, moved.body).toBe(200);
    // An ordinary photo first is fine; a room photo becoming first is refused.
    expect((await putOrder(bob, box, [plain.id])).statusCode).toBe(200);
    const refused = await putOrder(bob, box, [r1]);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(await asAnn(box)).toEqual([plain.id, r0, r1]);
    // Its page marks them for the members who review them, so the app never offers them.
    const view = await call(t, `/api/v1/things/${box}`, { as: ann });
    const photos = (view.json() as { photos: { id: string; inReview?: true }[] }).photos;
    expect(photos.filter((p) => p.inReview).map((p) => p.id)).toEqual([r0, r1]);
  });
});

describe('photo edits with a personal token', () => {
  // #503: the app reorders and removes photos; a personal token does neither. Token creation is
  // https only, so this has an app of its own on the same database.
  let secure: TestApp;

  beforeAll(async () => {
    secure = await peopleApp(db, { files, publicUrl: 'https://kept.example' });
  });
  afterAll(() => secure.app.close());

  it('refuses the photo order, a photo change and a photo removal: "do this in Kept"', async () => {
    const lena = await person(secure, db, 'lena');
    await join(db, home, lena.userId, 'admin');
    const tv = await seedThing(db, home, 'TV');
    const a = await addPhoto(secure, lena, tv);
    const b = await addPhoto(secure, lena, tv);
    const made = await call(secure, '/api/v1/tokens', {
      as: lena,
      body: { name: 'Photos', scope: 'write', locationIds: [home] },
    });
    expect(made.statusCode, made.body).toBe(201);
    const auth = `Bearer ${(made.json() as { secret: string }).secret}`;
    const refused = await Promise.all([
      call(secure, `/api/v1/things/${tv}/photo-order`, {
        method: 'PUT',
        body: { order: [b.id, a.id] },
        headers: { authorization: auth },
      }),
      call(secure, `/api/v1/attachments/${b.id}`, {
        method: 'PATCH',
        body: { sort: -1 },
        headers: { authorization: auth, 'if-match': '1' },
      }),
      call(secure, `/api/v1/attachments/${b.id}`, {
        method: 'DELETE',
        headers: { authorization: auth },
      }),
    ]);
    for (const res of refused) {
      expect(res.statusCode, res.body).toBe(403);
      expect(res.json()).toMatchObject({
        code: 'token_scope',
        hint: 'This route is not open to tokens; do this in Kept.',
      });
    }
    expect(await photoIds(tv)).toEqual([a.id, b.id]);
  });
});
