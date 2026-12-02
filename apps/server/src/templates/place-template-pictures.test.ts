import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { type TestFiles, testFiles, uniqueJpeg, upload } from '../../test/files.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, type Loc, ok, own } from '../../test/things.js';
import { withScope } from '../db/scope.js';

// Furniture templates (#432, 1.14.9): a product link, an outer size and a picture on a template;
// furniture made from it shows the picture until it has a photo of its own; a copy keeps the
// picture; a template's create and update are undoable; compartment names may use the
// furniture's code and name. Through the front door, in the web contract's shapes
// (apps/web/src/api/inventory/types.ts "place templates").
//
// Ibrahim owns Home and Garage. In Home, Bruce is an admin, Louis a member and Talia a viewer;
// the Garage is Ibrahim's alone. Alfred has his own household, بيت العائلة.

let db: TestDb;
let t: TestApp;
let files: TestFiles;
let ibrahim: Person;
let bruce: Person;
let louis: Person;
let talia: Person;
let alfred: Person;
let home: Loc;
let garage: Loc;
let family: Loc;

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  files = await testFiles();
  t = await peopleApp(db, { files });
  ibrahim = await person(t, db, 'ibrahim');
  bruce = await person(t, db, 'bruce');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'household', 'Home');
  garage = await createLocation(t, db, ibrahim, 'household', 'Garage');
  family = await createLocation(t, db, alfred, 'household', 'بيت العائلة');
  await join(db, home.id, bruce.userId, 'admin');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

afterAll(async () => {
  await t.app.close();
  await files.cleanup();
});

type Picture = { fileId: string; thumbUrl: string | null; displayUrl: string | null };
type Template = {
  id: string;
  name: string;
  rowVersion: number;
  productUrl: string | null;
  outerSize: { widthCm?: number; depthCm?: number; heightCm?: number } | null;
  picture: Picture | null;
  compartmentName: string;
};

const ALEX = {
  name: 'Alex, 9 drawers',
  layout: { kind: 'drawers', count: 9 },
  kindKey: 'furniture',
  compartmentKindKey: 'drawer',
  compartmentName: 'S{n:02}',
  codePattern: '{parent}-S{n:02}',
};

const createTemplate = (as: Person, body: Record<string, unknown>, accountId = home.accountId) =>
  call(t, `/api/v1/accounts/${accountId}/place-templates`, { as, body });

async function template(over: Record<string, unknown> = {}, locations: Loc[] = [home]) {
  const res = await createTemplate(ibrahim, {
    ...ALEX,
    ...over,
    locationIds: locations.map((l) => l.id),
  });
  return ok(res, 201) as unknown as Template;
}

const patch = (as: Person, tpl: { id: string; rowVersion: number }, body: object) =>
  call(t, `/api/v1/place-templates/${tpl.id}`, {
    as,
    method: 'PATCH',
    headers: { 'if-match': String(tpl.rowVersion) },
    body,
  });

async function photo(as: Person, loc: Loc = home): Promise<string> {
  const up = await upload(t, as, loc.id, await uniqueJpeg());
  expect(up.statusCode, up.body).toBe(201);
  return (up.json() as { id: string }).id;
}

const usable = async (as: Person, loc: Loc = home) =>
  (
    ok(await call(t, `/api/v1/place-templates?locationId=${loc.id}`, { as })) as unknown as {
      items: Template[];
    }
  ).items;

const accountList = async (as: Person) =>
  (
    ok(await call(t, `/api/v1/accounts/${home.accountId}/place-templates`, { as })) as unknown as {
      items: Template[];
    }
  ).items;

async function furniture(as: Person, tplId: string, name: string, code?: string) {
  const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
    as,
    body: { template: { id: tplId }, name, ...(code ? { code } : {}) },
  });
  return ok(res, 201) as unknown as {
    place: { id: string };
    compartments: { name: string; code: string | null }[];
  };
}

type PlaceView = {
  templatePicture: { templateId: string; thumbUrl: string | null } | null;
  attachments: { id: string }[];
};
const placeView = async (as: Person, id: string) =>
  ok(await call(t, `/api/v1/places/${id}`, { as })) as unknown as PlaceView;

const lastEvent = async (id: string) =>
  (
    await own<{
      id: string;
      action: string;
      diff: Record<string, { before?: unknown; after?: unknown }>;
      undoable_until: Date | null;
    }>(
      db,
      `SELECT id, action, diff, undoable_until FROM public.audit_events
        WHERE entity_type = 'template' AND entity_id = $1 ORDER BY at DESC, id DESC LIMIT 1`,
      [id],
    )
  )[0];

const undo = (as: Person, eventId: string) =>
  call(t, `/api/v1/audit/${eventId}/undo`, { as, body: {} });

describe('a template’s product link and outer size', () => {
  it('are kept, shown, changed and cleared, and a link that is no web page is refused', async () => {
    const tpl = await template({
      productUrl: 'https://www.ikea.com/de/de/p/alex-schubladenelement-weiss-00473546/',
      outerSize: { widthCm: 36, depthCm: 58, heightCm: 70 },
    });
    expect(tpl).toMatchObject({
      productUrl: 'https://www.ikea.com/de/de/p/alex-schubladenelement-weiss-00473546/',
      outerSize: { widthCm: 36, depthCm: 58, heightCm: 70 },
      picture: null,
    });
    const [listed] = (await usable(louis)).filter((x) => x.id === tpl.id);
    expect(listed).toMatchObject({ outerSize: { widthCm: 36, depthCm: 58, heightCm: 70 } });

    const changed = ok(
      await patch(ibrahim, tpl, { outerSize: { heightCm: 147 }, productUrl: null }),
    ) as unknown as Template;
    expect(changed).toMatchObject({ productUrl: null, outerSize: { heightCm: 147 } });
    const event = await lastEvent(tpl.id);
    expect(event?.diff.outer_size).toMatchObject({ after: { heightCm: 147 } });

    for (const bad of [
      { productUrl: 'javascript:alert(1)' },
      { productUrl: 'ftp://example.com/alex' },
      { outerSize: {} },
      { outerSize: { widthCm: 0 } },
      { outerSize: { widthCm: 36.5 } },
    ]) {
      const res = await createTemplate(ibrahim, { ...ALEX, ...bad, locationIds: [home.id] });
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
    }
  });
});

describe('a template’s picture', () => {
  it('is a photo from one of its locations, shown on the furniture until it has its own', async () => {
    const fileId = await photo(ibrahim);
    const tpl = await template({ name: 'Alex with a picture', pictureFileId: fileId });
    expect(tpl.picture?.fileId).toBe(fileId);
    expect(tpl.picture?.thumbUrl).toEqual(expect.any(String));
    const [listed] = (await usable(louis)).filter((x) => x.id === tpl.id);
    expect(listed?.picture?.fileId).toBe(fileId);
    const event = await lastEvent(tpl.id);
    expect(event?.action).toBe('template.create');
    expect(event?.diff.picture).toMatchObject({ after: { file_id: fileId } });

    // Louis makes one; even Talia, a viewer (who can't use templates), sees the placeholder.
    const made = await furniture(louis, tpl.id, 'Alex by the desk', 'AL02');
    const asViewer = await placeView(talia, made.place.id);
    expect(asViewer.templatePicture).toMatchObject({
      templateId: tpl.id,
      thumbUrl: expect.any(String),
    });
    // Its compartments are no furniture: no placeholder.
    const [drawer] = await own<{ id: string }>(
      db,
      'SELECT id FROM public.places WHERE parent_id = $1 ORDER BY sort LIMIT 1',
      [made.place.id],
    );
    expect((await placeView(talia, drawer?.id as string)).templatePicture).toBeNull();
    // Built-in furniture has none either.
    const builtin = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: { template: { builtin: 'chest' }, name: 'Chest' },
      }),
      201,
    ) as unknown as { place: { id: string } };
    expect((await placeView(louis, builtin.place.id)).templatePicture).toBeNull();

    // A real photo of the piece wins.
    const ownPhoto = await photo(louis);
    ok(
      await call(t, '/api/v1/attachments', {
        as: louis,
        body: {
          locationId: home.id,
          fileId: ownPhoto,
          subject: { placeId: made.place.id },
          role: 'photo',
        },
      }),
      201,
    );
    expect((await placeView(talia, made.place.id)).templatePicture).toBeNull();
  });

  it('is refused from elsewhere, and is no document of the location nor any attachment route’s', async () => {
    const inGarage = await photo(ibrahim, garage);
    const fromGarage = await createTemplate(ibrahim, {
      ...ALEX,
      name: 'Garage picture',
      pictureFileId: inGarage,
      locationIds: [home.id],
    });
    expect(fromGarage.statusCode).toBe(400);
    const alfreds = await photo(alfred, family);
    const notHis = await createTemplate(ibrahim, {
      ...ALEX,
      name: 'Alfred’s picture',
      pictureFileId: alfreds,
      locationIds: [home.id],
    });
    expect(notHis.statusCode).toBe(400);
    // Nothing was made.
    expect(
      await own(
        db,
        `SELECT 1 FROM public.templates WHERE name IN ('Garage picture', 'Alfred’s picture')`,
      ),
    ).toEqual([]);

    const fileId = await photo(ibrahim);
    const tpl = await template({ name: 'Alex, its own picture', pictureFileId: fileId });
    const [att] = await own<{ id: string }>(
      db,
      'SELECT id FROM public.attachments WHERE place_template_id = $1',
      [tpl.id],
    );
    const docs = ok(
      await call(t, `/api/v1/locations/${home.id}/attachments`, { as: ibrahim }),
    ) as unknown as { items: { id: string }[] };
    expect(docs.items.map((d) => d.id)).not.toContain(att?.id);
    // Not changed or removed through the attachment routes, even by an admin of the location.
    const del = await call(t, `/api/v1/attachments/${att?.id}`, { as: bruce, method: 'DELETE' });
    expect(del.statusCode).toBe(404);
    const rename = await call(t, `/api/v1/attachments/${att?.id}`, {
      as: ibrahim,
      method: 'PATCH',
      headers: { 'if-match': '1' },
      body: { name: 'Renamed' },
    });
    expect(rename.statusCode).toBe(404);
    // Members can't set one: only the template's admins change a template.
    const asLouis = await patch(louis, tpl, { pictureFileId: null });
    expect(asLouis.statusCode).toBe(403);
  });

  it('is replaced and removed by its admins; deleting the template deletes it', async () => {
    const first = await photo(ibrahim);
    const tpl = await template({ name: 'Alex, pictures', pictureFileId: first });
    const second = await photo(ibrahim);
    const replaced = ok(
      await patch(ibrahim, tpl, { pictureFileId: second }),
    ) as unknown as Template;
    expect(replaced.picture?.fileId).toBe(second);
    expect((await lastEvent(tpl.id))?.diff.picture).toMatchObject({
      before: { file_id: first },
      after: { file_id: second },
    });
    const removed = ok(
      await patch(ibrahim, replaced, { pictureFileId: null }),
    ) as unknown as Template;
    expect(removed.picture).toBeNull();
    const again = ok(
      await patch(ibrahim, removed, { pictureFileId: first }),
    ) as unknown as Template;
    expect(again.picture?.fileId).toBe(first);
    const gone = await call(t, `/api/v1/place-templates/${tpl.id}`, {
      as: ibrahim,
      method: 'DELETE',
    });
    expect(gone.statusCode).toBe(204);
    expect(
      await own(db, 'SELECT 1 FROM public.attachments WHERE place_template_id = $1', [tpl.id]),
    ).toEqual([]);
  });

  it('is kept by a copy, which stands on its own', async () => {
    const fileId = await photo(ibrahim);
    const source = await template({ name: 'Alex, 5 drawers', pictureFileId: fileId });
    const copy = ok(
      await createTemplate(ibrahim, {
        ...ALEX,
        name: 'Alex, 5 drawers (copy)',
        layout: { kind: 'drawers', count: 9 },
        pictureFileId: source.picture?.fileId,
        locationIds: [home.id],
      }),
      201,
    ) as unknown as Template;
    expect(copy.picture?.fileId).toBe(fileId);
    const gone = await call(t, `/api/v1/place-templates/${source.id}`, {
      as: ibrahim,
      method: 'DELETE',
    });
    expect(gone.statusCode).toBe(204);
    const [listed] = (await accountList(ibrahim)).filter((x) => x.id === copy.id);
    expect(listed?.picture?.fileId).toBe(fileId);
  });
});

describe('the template’s picture as a cover (#435’s covers)', () => {
  type Node = { id: string; thumbUrl: string | null; thumbFromTemplate?: true };
  it('stands in, marked, in the parent’s contents, the tree and search, until a real photo wins', async () => {
    const fileId = await photo(ibrahim);
    const tpl = await template({ name: 'Alex for the hall', pictureFileId: fileId });
    const hall = ok(
      await call(t, `/api/v1/locations/${home.id}/places`, {
        as: ibrahim,
        body: { name: 'Hall', kindKey: 'room' },
      }),
      201,
    ).id as string;
    const made = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: louis,
        body: { template: { id: tpl.id }, name: 'Zebrawood chest', code: 'ZW01', parentId: hall },
      }),
      201,
    ) as unknown as { place: { id: string } };
    const id = made.place.id;
    const child = async () =>
      (
        ok(await call(t, `/api/v1/places/${hall}/contents`, { as: talia })) as unknown as {
          places: Node[];
        }
      ).places.find((x) => x.id === id);
    const node = async () =>
      (
        ok(await call(t, `/api/v1/locations/${home.id}/places`, { as: talia })) as unknown as {
          places: Node[];
        }
      ).places.find((x) => x.id === id);
    const hit = async () =>
      (
        ok(await call(t, '/api/v1/search?q=zebrawood&kind=places', { as: talia })) as unknown as {
          places: Node[];
        }
      ).places.find((x) => x.id === id);
    for (const n of [await child(), await node(), await hit()]) {
      expect(n).toMatchObject({ thumbUrl: expect.any(String), thumbFromTemplate: true });
    }
    // Its compartments have no picture of their own and are no furniture: none.
    const tree = (
      ok(await call(t, `/api/v1/locations/${home.id}/places`, { as: talia })) as unknown as {
        places: (Node & { parentId: string | null })[];
      }
    ).places.filter((x) => x.parentId === id);
    expect(tree.length).toBeGreaterThan(0);
    for (const c of tree) expect(c.thumbUrl).toBeNull();

    // A real photo wins everywhere.
    const realPhoto = await photo(louis);
    ok(
      await call(t, '/api/v1/attachments', {
        as: louis,
        body: { locationId: home.id, fileId: realPhoto, subject: { placeId: id }, role: 'photo' },
      }),
      201,
    );
    for (const n of [await child(), await node(), await hit()]) {
      expect(n?.thumbUrl).toEqual(expect.any(String));
      expect(n).not.toHaveProperty('thumbFromTemplate');
    }
    const view = await placeView(talia, id);
    expect(view.templatePicture).toBeNull();
  });
});

describe('who sets a template’s picture (D177, D399)', () => {
  it('only an admin of every location it is shared with, through the route or straight in SQL', async () => {
    const tpl = await template({ name: 'Alex, two places' }, [home, garage]);
    const bruces = await photo(bruce);
    const asBruce = await patch(bruce, tpl, { pictureFileId: bruces });
    expect(asBruce.statusCode).toBe(403);
    // Bruce administers Home only: the database refuses the row itself.
    const direct = await withScope(db.pools.app, { userId: bruce.userId, mfa: true }, (_tx, c) =>
      c.query(
        `INSERT INTO public.attachments (location_id, file_id, place_template_id, role, created_by)
         VALUES ($1, $2, $3, 'photo', $4)`,
        [home.id, bruces, tpl.id, bruce.userId],
      ),
    ).catch((err: { code?: string }) => err);
    expect((direct as { code?: string }).code).toBe('42501');
    expect(
      await own(db, 'SELECT 1 FROM public.attachments WHERE place_template_id = $1', [tpl.id]),
    ).toEqual([]);
    // Ibrahim, who administers both, can.
    const mine = await photo(ibrahim, garage);
    const set = ok(await patch(ibrahim, tpl, { pictureFileId: mine })) as unknown as Template;
    expect(set.picture?.fileId).toBe(mine);
  });

  it('stops showing once its location is no longer one the template is shared with', async () => {
    const inGarage = await photo(ibrahim, garage);
    const tpl = await template({ name: 'Alex, picture in the Garage', pictureFileId: inGarage }, [
      home,
      garage,
    ]);
    const made = await furniture(louis, tpl.id, 'Alex in the hall', 'AL05');
    expect((await placeView(talia, made.place.id)).templatePicture?.thumbUrl).toEqual(
      expect.any(String),
    );
    const unshared = ok(
      await patch(ibrahim, tpl, { locationIds: [home.id] }),
    ) as unknown as Template;
    expect(unshared.picture).toBeNull();
    expect(
      await own(db, 'SELECT 1 FROM public.attachments WHERE place_template_id = $1', [tpl.id]),
    ).toEqual([]);
    expect((await placeView(talia, made.place.id)).templatePicture).toBeNull();
  });
});

describe('turning furniture named with its code and name (#432)', () => {
  it('renumbers names that use {parent} and {parent_name} by where they now stand', async () => {
    const tpl = await template({
      name: 'Alex 2 × 3',
      layout: { kind: 'grid', across: 2, up: 3 },
      compartmentKindKey: 'cube',
      compartmentName: '{parent_name} {parent}-{n}',
      codePattern: null,
    });
    const made = await furniture(louis, tpl.id, 'Alex', 'AL09');
    const before = new Map(made.compartments.map((c) => [c.name, c]));
    expect([...before.keys()]).toEqual([
      'Alex AL09-1',
      'Alex AL09-2',
      'Alex AL09-3',
      'Alex AL09-4',
      'Alex AL09-5',
      'Alex AL09-6',
    ]);
    const turned = ok(
      await call(t, `/api/v1/places/${made.place.id}/turn`, {
        as: louis,
        body: { direction: 'right', renumber: true },
      }),
    ) as unknown as { place: { furniture: { compartments: { n: number; name: string }[] } } };
    for (const c of turned.place.furniture.compartments) {
      expect(c.name).toBe(`Alex AL09-${c.n}`);
    }
  });
});

describe('undo', () => {
  it('takes back a template’s create, for the account’s owners and admins', async () => {
    const tpl = await template({ name: 'Undo me' });
    const event = await lastEvent(tpl.id);
    expect(event?.undoable_until).not.toBeNull();
    const asLouis = await undo(louis, event?.id as string);
    expect([403, 404]).toContain(asLouis.statusCode);
    ok(await undo(ibrahim, event?.id as string));
    expect(await own(db, 'SELECT 1 FROM public.templates WHERE id = $1', [tpl.id])).toEqual([]);
  });

  it('puts an update back, picture and all, and refuses once it changed since', async () => {
    const first = await photo(ibrahim);
    const tpl = await template({
      name: 'Before',
      pictureFileId: first,
      outerSize: { widthCm: 36 },
    });
    const second = await photo(ibrahim);
    const changed = ok(
      await patch(ibrahim, tpl, {
        name: 'After',
        pictureFileId: second,
        outerSize: { widthCm: 40 },
      }),
    ) as unknown as Template;
    const event = await lastEvent(tpl.id);
    ok(await undo(ibrahim, event?.id as string));
    const [back] = (await accountList(ibrahim)).filter((x) => x.id === tpl.id);
    expect(back).toMatchObject({ name: 'Before', outerSize: { widthCm: 36 } });
    expect(back?.picture?.fileId).toBe(first);

    // Changed since: refused, nothing changed.
    const again = ok(
      await patch(ibrahim, back as Template, { name: 'Third' }),
    ) as unknown as Template;
    const second2 = await lastEvent(tpl.id);
    ok(await patch(ibrahim, again, { name: 'Fourth' }));
    const refused = await undo(ibrahim, second2?.id as string);
    expect(refused.statusCode).toBe(409);
    expect(changed.name).toBe('After');
  });
});

describe('compartment names with the furniture’s code and name (strausmann, #432)', () => {
  it('fills {parent} and {parent_name} in names, and needs the code when a name uses it', async () => {
    const tpl = await template({
      name: 'Kallax 2 × 2',
      layout: { kind: 'grid', across: 2, up: 2 },
      compartmentKindKey: 'cube',
      compartmentName: '{parent}-F{row:02}{col:02}',
      codePattern: null,
    });
    const made = await furniture(louis, tpl.id, 'Kallax by the door', 'HH-AK-KX06');
    expect(made.compartments.map((c) => c.name)).toEqual([
      'HH-AK-KX06-F0101',
      'HH-AK-KX06-F0102',
      'HH-AK-KX06-F0201',
      'HH-AK-KX06-F0202',
    ]);
    const noCode = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: louis,
      body: { template: { id: tpl.id }, name: 'Kallax, no code' },
    });
    expect(noCode.statusCode).toBe(400);

    const named = await template({ name: 'Alex, named', compartmentName: '{parent_name} {n}' });
    const alex = await furniture(louis, named.id, 'Alex', 'AL01');
    expect(alex.compartments[0]?.name).toBe('Alex 1');
    expect(alex.compartments[8]?.name).toBe('Alex 9');
  });
});
