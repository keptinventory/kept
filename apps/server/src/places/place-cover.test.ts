import { newId } from '@kept/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { type TestFiles, testFiles, uniqueJpeg, upload } from '../../test/files.js';
import { auditOf, call, join, type Person, peopleApp, person } from '../../test/people.js';
import { ownerTx } from '../../test/tenancy.js';

// A place's cover photo (#435): rooms, furniture and compartments get one, as a thing has. The
// cover is the place's first photo (by `attachments.sort`) that has a thumbnail and is not a room
// photo still under review; PUT /api/v1/places/:id/photo-order puts the photos it names first, as
// the thing's route does (D393). The cover shows on the place's page (`coverId`), in its parent's
// contents and the location's tree (`thumbUrl`), and in search.

let db: TestDb;
let t: TestApp;
let files: TestFiles;
let ann: Person; // owner
let bob: Person; // member
let vic: Person; // viewer
let home: string;

type AttachmentView = { id: string; sort: number; role: string; file: { id: string } | null };
type PlaceView = { id: string; coverId: string | null; attachments: AttachmentView[] };
type PlaceNode = { id: string; thumbUrl?: string | null };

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

/** A live place in `home`, under `parentId` when given, inserted as kept_owner. */
async function seedPlace(name: string, parentId: string | null = null): Promise<string> {
  const id = newId();
  await own(
    `INSERT INTO public.places (id, location_id, parent_id, name, kind_key)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, home, parentId, name, parentId ? 'furniture' : 'room'],
  );
  return id;
}

async function uploadPhoto(app: TestApp, as: Person): Promise<string> {
  const up = await upload(app, as, home, await uniqueJpeg());
  expect(up.statusCode, up.body).toBe(201);
  return (up.json() as { id: string }).id;
}

async function attachPhoto(
  app: TestApp,
  as: Person,
  placeId: string,
  fileId: string,
): Promise<AttachmentView> {
  const res = await call(app, '/api/v1/attachments', {
    as,
    body: { locationId: home, fileId, subject: { placeId }, role: 'photo' },
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as AttachmentView;
}

async function addPhoto(app: TestApp, as: Person, placeId: string): Promise<AttachmentView> {
  return attachPhoto(app, as, placeId, await uploadPhoto(app, as));
}

const putOrder = (as: Person, placeId: string, order: string[], expected?: string[]) =>
  call(t, `/api/v1/places/${placeId}/photo-order`, {
    as,
    method: 'PUT',
    body: expected ? { order, expected } : { order },
  });

async function placeView(placeId: string, as: Person = vic): Promise<PlaceView> {
  const res = await call(t, `/api/v1/places/${placeId}`, { as });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as PlaceView;
}

async function photoIds(placeId: string): Promise<string[]> {
  return (await placeView(placeId)).attachments.filter((a) => a.role === 'photo').map((a) => a.id);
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

describe('PUT /api/v1/places/:id/photo-order', () => {
  // catalogue: PUT /api/v1/places/:id/photo-order
  it('puts the photos in a new order, makes the first the cover, and audits place.photo_order', async () => {
    const study = await seedPlace('Study');
    const a = await addPhoto(t, ann, study);
    const b = await addPhoto(t, bob, study);
    const c = await addPhoto(t, ann, study);
    expect(await photoIds(study)).toEqual([a.id, b.id, c.id]);
    expect((await placeView(study)).coverId).toBe(a.id);

    // A member reorders photos someone else added too: the order is the place's.
    const res = await putOrder(bob, study, [c.id, a.id, b.id]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ order: [c.id, a.id, b.id] });
    expect(await photoIds(study)).toEqual([c.id, a.id, b.id]);
    expect((await placeView(study)).coverId).toBe(c.id);

    const [event] = (await auditOf(db, home))
      .filter((e) => e.action === 'place.photo_order')
      .slice(-1);
    expect(event?.actor_id).toBe(bob.userId);
    expect(event?.diff).toMatchObject({
      order: { before: [a.id, b.id, c.id], after: [c.id, a.id, b.id] },
    });
  });

  it('makes one photo the cover, keeps the others in order, and adds a later one at the end', async () => {
    const hall = await seedPlace('Hall');
    const a = await addPhoto(t, ann, hall);
    const b = await addPhoto(t, ann, hall);
    const c = await addPhoto(t, ann, hall);
    const res = await putOrder(ann, hall, [c.id]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ order: [c.id, a.id, b.id] });
    const d = await addPhoto(t, ann, hall);
    expect(await photoIds(hall)).toEqual([c.id, a.id, b.id, d.id]);
    expect((await placeView(hall)).coverId).toBe(c.id);
  });

  it('refuses a viewer, a photo of another place, a repeat, an unknown place and one in the Trash', async () => {
    const attic = await seedPlace('Attic');
    const cellar = await seedPlace('Cellar');
    const a = await addPhoto(t, ann, attic);
    const b = await addPhoto(t, ann, attic);
    const other = await addPhoto(t, ann, cellar);
    expect((await putOrder(vic, attic, [b.id, a.id])).statusCode).toBe(403);
    expect((await putOrder(ann, attic, [other.id, a.id])).statusCode).toBe(409);
    expect((await putOrder(ann, attic, [a.id, a.id])).statusCode).toBe(400);
    expect((await putOrder(ann, attic, [])).statusCode).toBe(400);
    expect((await putOrder(ann, newId(), [a.id])).statusCode).toBe(404);
    // A stale order: the caller saw b first, but it isn't any more.
    expect((await putOrder(ann, attic, [a.id], [b.id, a.id])).statusCode).toBe(409);
    expect(await photoIds(attic)).toEqual([a.id, b.id]);
    await own('UPDATE public.places SET deleted_at = now() WHERE id = $1', [cellar]);
    expect((await putOrder(ann, cellar, [other.id])).statusCode).toBe(404);
  });

  /**
   * Runs `request` while another transaction holds the place's row (FOR NO KEY UPDATE, what a
   * reorder and a place photo's upload take): it must wait until that transaction ends.
   */
  async function waitsForThePlace<T>(placeId: string, request: () => Promise<T>): Promise<T> {
    let pending: Promise<T> | undefined;
    await ownerTx(db, async (c) => {
      await c.query('SELECT 1 FROM public.places WHERE id = $1 FOR NO KEY UPDATE', [placeId]);
      let done = false;
      pending = request().finally(() => {
        done = true;
      });
      await new Promise((r) => setTimeout(r, 500));
      expect(done, 'it went ahead while the place was locked').toBe(false);
    });
    return pending as Promise<T>;
  }

  it('locks the place before reading its photos, so reorders and uploads take turns', async () => {
    const den = await seedPlace('Den');
    const a = await addPhoto(t, ann, den);
    const b = await addPhoto(t, ann, den);
    const moved = await waitsForThePlace(den, () => putOrder(ann, den, [a.id, b.id]));
    expect(moved.statusCode, moved.body).toBe(200);
    const fileId = await uploadPhoto(t, ann);
    const added = await waitsForThePlace(den, () => attachPhoto(t, ann, den, fileId));
    expect(await photoIds(den)).toEqual([a.id, b.id, added.id]);
  });
});

describe("a place's cover", () => {
  it('shows in its parent’s contents, the location’s tree and search, and never as a room photo under review', async () => {
    const lounge = await seedPlace('Lounge');
    const bookcase = await seedPlace('Walnut bookcase', lounge);
    const plain = await seedPlace('Plain cabinet', lounge);

    const nodeOf = async (id: string, as: Person = vic) => {
      const tree = await call(t, `/api/v1/locations/${home}/places`, { as });
      expect(tree.statusCode, tree.body).toBe(200);
      return (tree.json() as { places: PlaceNode[] }).places.find((p) => p.id === id);
    };
    const childOf = async (id: string, as: Person = vic) => {
      const res = await call(t, `/api/v1/places/${lounge}/contents`, { as });
      expect(res.statusCode, res.body).toBe(200);
      return (res.json() as { places: PlaceNode[] }).places.find((p) => p.id === id);
    };
    const hitOf = async (q: string, id: string) => {
      const res = await call(t, `/api/v1/search?q=${encodeURIComponent(q)}&kind=places`, {
        as: vic,
      });
      expect(res.statusCode, res.body).toBe(200);
      return (res.json() as { places: PlaceNode[] }).places.find((p) => p.id === id);
    };

    // No photo: no cover anywhere.
    expect((await childOf(bookcase))?.thumbUrl).toBeNull();
    expect((await nodeOf(bookcase))?.thumbUrl).toBeNull();
    expect((await hitOf('walnut', bookcase))?.thumbUrl).toBeNull();
    expect((await placeView(bookcase)).coverId).toBeNull();

    // A room photo still under review (a Room card is open) is never the cover, even to members.
    const reviewFile = await uploadPhoto(t, ann);
    const [review] = await own<{ id: string }>(
      `INSERT INTO public.attachments (location_id, file_id, place_id, role, sort, in_review,
                                       created_by)
       VALUES ($1, $2, $3, 'photo', -1, true, $4) RETURNING id`,
      [home, reviewFile, bookcase, ann.userId],
    );
    // Nor is a link-only photo, which has no thumbnail.
    const [link] = await own<{ id: string }>(
      `INSERT INTO public.attachments (location_id, url, place_id, role, sort, created_by)
       VALUES ($1, 'https://example.com/bookcase.jpg', $2, 'photo', 0, $3) RETURNING id`,
      [home, bookcase, ann.userId],
    );
    expect((await childOf(bookcase, bob))?.thumbUrl).toBeNull();
    expect((await placeView(bookcase, bob)).coverId).toBeNull();

    const photo = await addPhoto(t, bob, bookcase);
    const view = await placeView(bookcase);
    expect(view.coverId).toBe(photo.id);
    // Its reviewers see the room photo marked, and can't make it the cover until it is reviewed.
    const forBob = await placeView(bookcase, bob);
    expect(forBob.attachments.find((a) => a.id === review?.id)).toMatchObject({ inReview: true });
    expect(forBob.attachments.find((a) => a.id === photo.id)).not.toHaveProperty('inReview');
    const r = review?.id as string;
    const l = link?.id as string;
    // With the room photo first (a fresh room capture's are), the others still move.
    const moved = await putOrder(bob, bookcase, [r, photo.id, l], [r, l, photo.id]);
    expect(moved.statusCode, moved.body).toBe(200);
    // Making an ordinary photo first is fine; making the room photo first again is not.
    expect((await putOrder(bob, bookcase, [photo.id])).statusCode).toBe(200);
    const refused = await putOrder(bob, bookcase, [r]);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(
      (await placeView(bookcase, bob)).attachments
        .filter((a) => a.role === 'photo')
        .map((a) => a.id),
    ).toEqual([photo.id, r, l]);
    expect((await placeView(bookcase)).coverId).toBe(photo.id);
    const thumb = (photo as unknown as { file: { thumbUrl: string } }).file.thumbUrl;
    expect(thumb).toMatch(/^\/f\//);
    for (const node of [
      await childOf(bookcase),
      await nodeOf(bookcase),
      await hitOf('walnut', bookcase),
    ]) {
      expect(node?.thumbUrl).toMatch(/^\/f\//);
    }
    // The same file's thumbnail: a viewer opens it.
    const fromContents = (await childOf(bookcase))?.thumbUrl as string;
    const opened = await call(t, fromContents, { as: vic, method: 'GET' });
    expect(opened.statusCode, opened.body).toBe(200);

    // A place with no photo stays without one beside it.
    expect((await childOf(plain))?.thumbUrl).toBeNull();
  });
});

describe('the photo order with a personal token', () => {
  let secure: TestApp;

  beforeAll(async () => {
    secure = await peopleApp(db, { files, publicUrl: 'https://kept.example' });
  });
  afterAll(() => secure.app.close());

  it('is refused: "do this in Kept"', async () => {
    const lena = await person(secure, db, 'lena');
    await join(db, home, lena.userId, 'admin');
    const porch = await seedPlace('Porch');
    const a = await addPhoto(secure, lena, porch);
    const b = await addPhoto(secure, lena, porch);
    const made = await call(secure, '/api/v1/tokens', {
      as: lena,
      body: { name: 'Places', scope: 'write', locationIds: [home] },
    });
    expect(made.statusCode, made.body).toBe(201);
    const res = await call(secure, `/api/v1/places/${porch}/photo-order`, {
      method: 'PUT',
      body: { order: [b.id, a.id] },
      headers: { authorization: `Bearer ${(made.json() as { secret: string }).secret}` },
    });
    expect(res.statusCode, res.body).toBe(403);
    expect(res.json()).toMatchObject({
      code: 'token_scope',
      hint: 'This route is not open to tokens; do this in Kept.',
    });
    expect(await photoIds(porch)).toEqual([a.id, b.id]);
  });
});
