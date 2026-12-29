import { customStockKey } from '@kept/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, createThing, type Json, type Loc, ok, own } from '../../test/things.js';
import { tokenAccessOf } from '../tokens/access.js';

// Sheet templates and printer profiles (#389): an account's own, read by whoever sees one of its
// locations, made and changed by whoever prints labels there, deleted by its owners and admins,
// audited at the account; a batch prints on a template of its location's account only.

let db: TestDb;
let t: TestApp;
let ibrahim: Person; // owner of Home
let louis: Person; // member of Home
let talia: Person; // viewer of Home
let alfred: Person; // another household
let home: Loc;
let family: Loc;

// A made-up A4 layout of 4 × 12 labels that adds up (not a maker's template).
const SHEET = {
  name: 'Hall cupboard sheet',
  page: { w: 210, h: 297 },
  cols: 4,
  rows: 12,
  cell: { w: 45.7, h: 21.2 },
  gap: { x: 2.5, y: 0 },
  margin: { top: 21.3, bottom: 21.3, left: 9.85, right: 9.85 },
};

const templates = (accountId: string) => `/api/v1/accounts/${accountId}/label-templates`;
const printers = (accountId: string) => `/api/v1/accounts/${accountId}/printer-profiles`;

const accountAudit = async (accountId: string, action: string) =>
  own<{ entity_id: string | null; actor_id: string | null; diff: Json }>(
    db,
    `SELECT entity_id, actor_id, diff FROM public.audit_events
      WHERE owner_account_id = $1 AND location_id IS NULL AND action = $2 ORDER BY at, id`,
    [accountId, action],
  );

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'household');
  family = await createLocation(t, db, alfred, 'household', 'Family home');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

afterAll(async () => {
  await t.app.close();
});

describe('sheet templates', () => {
  // catalogue: POST /api/v1/accounts/:accountId/label-templates
  it('a member makes one for the account, audited; everyone who sees the account reads it', async () => {
    const res = await call(t, templates(home.accountId), { as: louis, body: SHEET });
    const made = ok(res, 201);
    expect(made).toMatchObject({ ...SHEET, accountId: home.accountId, rowVersion: 1 });
    const audit = await accountAudit(home.accountId, 'label_template.create');
    expect(audit.map((a) => [a.entity_id, a.actor_id])).toEqual([[made.id, louis.userId]]);

    const list = ok(await call(t, templates(home.accountId), { as: talia })) as unknown as {
      items: Json[];
    };
    expect(list.items.map((i) => i.id)).toEqual([made.id]);
    // Another household sees nothing of it: the account is not theirs to see.
    expect((await call(t, templates(home.accountId), { as: alfred })).statusCode).toBe(404);
  });

  it('refuses figures that do not add up, with the mismatch, and a viewer', async () => {
    const off = await call(t, templates(home.accountId), {
      as: ibrahim,
      body: { ...SHEET, margin: { ...SHEET.margin, right: 11.85 } },
    });
    expect(off.statusCode, off.body).toBe(400);
    const body = off.json() as { code: string; problems: string[]; across: number };
    expect(body.code).toBe('validation');
    expect(body.problems).toEqual(['across']);
    expect(body.across).toBeCloseTo(-2, 6);

    const viewer = await call(t, templates(home.accountId), { as: talia, body: SHEET });
    expect(viewer.statusCode).toBe(403);
    const stranger = await call(t, templates(home.accountId), { as: alfred, body: SHEET });
    expect(stranger.statusCode).toBe(404);
  });

  // catalogue: PATCH /api/v1/label-templates/:id
  it('a member changes one with If-Match, audited before and after; a stale version is a 412', async () => {
    const made = ok(await call(t, templates(home.accountId), { as: ibrahim, body: SHEET }), 201);
    const res = await call(t, `/api/v1/label-templates/${made.id}`, {
      as: louis,
      method: 'PATCH',
      headers: { 'if-match': '1' },
      body: { name: 'Hall sheet', margin: { top: 21.5, bottom: 21.1, left: 9.85, right: 9.85 } },
    });
    expect(ok(res)).toMatchObject({ name: 'Hall sheet', rowVersion: 2 });
    const audit = await accountAudit(home.accountId, 'label_template.update');
    expect(audit.at(-1)?.entity_id).toBe(made.id);
    expect(audit.at(-1)?.diff).toMatchObject({
      name: { before: 'Hall cupboard sheet', after: 'Hall sheet' },
      margin_top: { before: 21.3, after: 21.5 },
    });
    const stale = await call(t, `/api/v1/label-templates/${made.id}`, {
      as: louis,
      method: 'PATCH',
      headers: { 'if-match': '1' },
      body: { name: 'Again' },
    });
    expect(stale.statusCode).toBe(412);
    // A change that breaks the sums is refused like a new one.
    const broken = await call(t, `/api/v1/label-templates/${made.id}`, {
      as: louis,
      method: 'PATCH',
      headers: { 'if-match': '2' },
      body: { rows: 13 },
    });
    expect(broken.statusCode).toBe(400);
  });

  // catalogue: DELETE /api/v1/label-templates/:id
  it('only owners and admins delete one, audited', async () => {
    const made = ok(await call(t, templates(home.accountId), { as: louis, body: SHEET }), 201);
    const url = `/api/v1/label-templates/${made.id}`;
    expect((await call(t, url, { as: louis, method: 'DELETE' })).statusCode).toBe(403);
    expect((await call(t, url, { as: alfred, method: 'DELETE' })).statusCode).toBe(404);
    expect((await call(t, url, { as: ibrahim, method: 'DELETE' })).statusCode).toBe(204);
    const audit = await accountAudit(home.accountId, 'label_template.delete');
    expect(audit.at(-1)?.entity_id).toBe(made.id);
    expect((await call(t, url, { as: ibrahim, method: 'DELETE' })).statusCode).toBe(404);
  });

  it('a batch prints on a template of its own account, never another household’s', async () => {
    const mine = ok(await call(t, templates(home.accountId), { as: louis, body: SHEET }), 201);
    const theirs = ok(await call(t, templates(family.accountId), { as: alfred, body: SHEET }), 201);
    const thing = await createThing(t, ibrahim, home, { name: 'Drill' });
    const printOn = (stock: string, startCell = 1) =>
      call(t, '/api/v1/labels/batches', {
        as: louis,
        body: { locationId: home.id, kind: 'things', thingIds: [thing.id], stock, startCell },
      });
    const res = await printOn(customStockKey(mine.id as string), 48);
    expect((ok(res, 201).batch as Json).stock).toBe(customStockKey(mine.id as string));
    // 48 cells on the sheet: cell 49 is not on it.
    expect((await printOn(customStockKey(mine.id as string), 49)).statusCode).toBe(400);
    expect((await printOn(customStockKey(theirs.id as string))).statusCode).toBe(400);
    expect((await printOn('custom_00000000000000000000000000000000')).statusCode).toBe(400);
  });
});

describe('printer profiles', () => {
  // catalogue: POST /api/v1/accounts/:accountId/printer-profiles
  it('a member makes one, audited; a viewer reads it and may not make one', async () => {
    const body = { name: 'Hall laser printer', offsetX: -1.25, offsetY: 0.5, scaleX: 100.5 };
    const made = ok(await call(t, printers(home.accountId), { as: louis, body }), 201);
    expect(made).toMatchObject({ ...body, scaleY: 100, accountId: home.accountId });
    const audit = await accountAudit(home.accountId, 'printer_profile.create');
    expect(audit.map((a) => a.entity_id)).toEqual([made.id]);
    const list = ok(await call(t, printers(home.accountId), { as: talia })) as unknown as {
      items: Json[];
    };
    expect(list.items.map((i) => i.id)).toContain(made.id);
    expect((await call(t, printers(home.accountId), { as: talia, body })).statusCode).toBe(403);
    expect((await call(t, printers(home.accountId), { as: alfred })).statusCode).toBe(404);
  });

  it('refuses an offset past 20 mm and a scale outside 90 to 110 %', async () => {
    for (const bad of [{ offsetX: 21 }, { offsetY: -20.5 }, { scaleX: 89 }, { scaleY: 111 }]) {
      const res = await call(t, printers(home.accountId), {
        as: ibrahim,
        body: { name: 'Off', ...bad },
      });
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
    }
  });

  // catalogue: PATCH /api/v1/printer-profiles/:id
  it('a member changes the calibration after a test page, audited', async () => {
    const made = ok(
      await call(t, printers(home.accountId), { as: ibrahim, body: { name: 'Study inkjet' } }),
      201,
    );
    const res = await call(t, `/api/v1/printer-profiles/${made.id}`, {
      as: louis,
      method: 'PATCH',
      headers: { 'if-match': String(made.rowVersion) },
      body: { offsetX: 1.5, scaleY: 99.2 },
    });
    expect(ok(res)).toMatchObject({ offsetX: 1.5, offsetY: 0, scaleX: 100, scaleY: 99.2 });
    const audit = await accountAudit(home.accountId, 'printer_profile.update');
    expect(audit.at(-1)?.diff).toMatchObject({ offset_x: { before: 0, after: 1.5 } });
  });

  // catalogue: DELETE /api/v1/printer-profiles/:id
  it('only owners and admins delete one, audited', async () => {
    const made = ok(
      await call(t, printers(home.accountId), { as: louis, body: { name: 'Old printer' } }),
      201,
    );
    const url = `/api/v1/printer-profiles/${made.id}`;
    expect((await call(t, url, { as: louis, method: 'DELETE' })).statusCode).toBe(403);
    expect((await call(t, url, { as: ibrahim, method: 'DELETE' })).statusCode).toBe(204);
    const audit = await accountAudit(home.accountId, 'printer_profile.delete');
    expect(audit.at(-1)?.entity_id).toBe(made.id);
  });
});

describe('the lists (the list standard)', () => {
  it('page, search, filter by what a label prints and by paper, group and sort', async () => {
    const bruce = await person(t, db, 'bruce');
    const garage = await createLocation(t, db, bruce, 'household', 'Garage');
    const make = async (body: Record<string, unknown>) =>
      ok(await call(t, templates(garage.accountId), { as: bruce, body }), 201);
    const hall = await make(SHEET);
    // 7 × 27 cells of 25.4 × 10 mm: the short ID only.
    const tiny = await make({
      ...SHEET,
      name: 'Tiny cupboard labels',
      cols: 7,
      rows: 27,
      cell: { w: 25.4, h: 10 },
      margin: { top: 13.5, bottom: 13.5, left: 8.35, right: 8.35 },
    });
    // A Letter page: 3 × 10 of 66.675 × 25.4 mm (full labels).
    const letter = await make({
      name: 'Box labels',
      page: { w: 215.9, h: 279.4 },
      cols: 3,
      rows: 10,
      cell: { w: 66.675, h: 25.4 },
      gap: { x: 3.175, y: 0 },
      margin: { top: 12.7, bottom: 12.7, left: 4.7625, right: 4.7625 },
    });
    type Page = { items: { id: string }[]; next_cursor: string | null };
    const list = async (qs: string) =>
      ok(await call(t, `${templates(garage.accountId)}?${qs}`, { as: bruce })) as unknown as Page;
    const ids = (page: Page) => page.items.map((i) => i.id);

    // By name, a page at a time.
    const first = await list('limit=2');
    expect(ids(first)).toEqual([letter.id, hall.id]);
    expect(first.next_cursor).not.toBeNull();
    const second = await list(`limit=2&cursor=${first.next_cursor}`);
    expect(ids(second)).toEqual([tiny.id]);
    expect(second.next_cursor).toBeNull();

    expect(ids(await list('q=cupboard'))).toEqual([hall.id, tiny.id]);
    expect(ids(await list('content=code'))).toEqual([tiny.id]);
    expect(ids(await list('content=code&content=compact'))).toEqual([hall.id, tiny.id]);
    expect(ids(await list('content=code&not=content'))).toEqual([letter.id, hall.id]);
    expect(ids(await list('page=letter'))).toEqual([letter.id]);
    expect(ids(await list('page=a4&content=full'))).toEqual([]);
    // Grouped by paper: A4 (210 × 297) before Letter (215.9 × 279.4), by name inside.
    expect(ids(await list('group=page'))).toEqual([hall.id, tiny.id, letter.id]);
    // Grouped by what prints: code, compact, full (the key's order).
    expect(ids(await list('group=content'))).toEqual([tiny.id, hall.id, letter.id]);
    // The newest change first.
    await own(db, `UPDATE public.label_templates SET name = name WHERE id = $1`, [hall.id]);
    expect(ids(await list('sort=updated'))[0]).toBe(hall.id);
    expect(ids(await list('sort=name&dir=desc'))).toEqual([tiny.id, hall.id, letter.id]);

    const p1 = ok(
      await call(t, printers(garage.accountId), { as: bruce, body: { name: 'Garage laser' } }),
      201,
    );
    const p2 = ok(
      await call(t, printers(garage.accountId), {
        as: bruce,
        body: { name: 'Workshop inkjet', offsetY: 1 },
      }),
      201,
    );
    const plist = async (qs: string) =>
      ids(
        ok(await call(t, `${printers(garage.accountId)}?${qs}`, { as: bruce })) as unknown as Page,
      );
    expect(await plist('corrected=yes')).toEqual([p2.id]);
    expect(await plist('corrected=no')).toEqual([p1.id]);
    expect(await plist('q=inkjet')).toEqual([p2.id]);
    const paged = ok(
      await call(t, `${printers(garage.accountId)}?limit=1`, { as: bruce }),
    ) as unknown as Page;
    expect(ids(paged)).toEqual([p1.id]);
    expect(paged.next_cursor).not.toBeNull();
  });
});

describe('writes that race or reach too far', () => {
  it('two changes from the same version: one lands, the other is a 412', async () => {
    const made = ok(await call(t, templates(home.accountId), { as: ibrahim, body: SHEET }), 201);
    const printer = ok(
      await call(t, printers(home.accountId), { as: ibrahim, body: { name: 'Race printer' } }),
      201,
    );
    for (const [url, a, b] of [
      [`/api/v1/label-templates/${made.id}`, { name: 'Left one' }, { name: 'Right one' }],
      [`/api/v1/printer-profiles/${printer.id}`, { offsetX: 1 }, { offsetX: -1 }],
    ] as const) {
      const both = await Promise.all(
        [a, b].map((body) =>
          call(t, url, { as: louis, method: 'PATCH', headers: { 'if-match': '1' }, body }),
        ),
      );
      expect(both.map((r) => r.statusCode).sort()).toEqual([200, 412]);
    }
  });

  it('another household can neither change nor delete them; a viewer can’t change them', async () => {
    const sheet = ok(await call(t, templates(home.accountId), { as: ibrahim, body: SHEET }), 201);
    const printer = ok(
      await call(t, printers(home.accountId), { as: ibrahim, body: { name: 'Study printer' } }),
      201,
    );
    const patch = (as: Person, url: string, body: Record<string, unknown>) =>
      call(t, url, { as, method: 'PATCH', headers: { 'if-match': '1' }, body });
    const sheetUrl = `/api/v1/label-templates/${sheet.id}`;
    const printerUrl = `/api/v1/printer-profiles/${printer.id}`;
    expect((await patch(alfred, sheetUrl, { name: 'Mine now' })).statusCode).toBe(404);
    expect((await patch(alfred, printerUrl, { offsetX: 5 })).statusCode).toBe(404);
    expect((await call(t, printerUrl, { as: alfred, method: 'DELETE' })).statusCode).toBe(404);
    expect((await patch(talia, sheetUrl, { name: 'Viewer was here' })).statusCode).toBe(403);
    expect((await patch(talia, printerUrl, { offsetX: 5 })).statusCode).toBe(403);
    const rows = await own<{ name: string; offset_x: number }>(
      db,
      `SELECT t.name, p.offset_x FROM public.label_templates t, public.printer_profiles p
        WHERE t.id = $1 AND p.id = $2`,
      [sheet.id, printer.id],
    );
    expect(rows).toEqual([{ name: SHEET.name, offset_x: 0 }]);
  });

  it('a batch can’t print on a template the caller sees in another account', async () => {
    // Louis is a member of Alfred's household too: he sees its sheets, but Home's batches print
    // on Home's account's sheets only.
    await join(db, family.id, louis.userId, 'member');
    const theirs = ok(await call(t, templates(family.accountId), { as: louis, body: SHEET }), 201);
    const thing = await createThing(t, ibrahim, home, { name: 'Ladder' });
    const res = await call(t, '/api/v1/labels/batches', {
      as: louis,
      body: {
        locationId: home.id,
        kind: 'things',
        thingIds: [thing.id],
        stock: customStockKey(theirs.id as string),
      },
    });
    expect(res.statusCode, res.body).toBe(400);
  });
});

describe('tokens', () => {
  it('stay closed: label printing is not an MCP form, and making a batch is closed to them', () => {
    for (const [method, url] of [
      ['GET', '/api/v1/accounts/:accountId/label-templates'],
      ['POST', '/api/v1/accounts/:accountId/label-templates'],
      ['PATCH', '/api/v1/label-templates/:id'],
      ['DELETE', '/api/v1/label-templates/:id'],
      ['GET', '/api/v1/accounts/:accountId/printer-profiles'],
      ['POST', '/api/v1/accounts/:accountId/printer-profiles'],
      ['PATCH', '/api/v1/printer-profiles/:id'],
      ['DELETE', '/api/v1/printer-profiles/:id'],
    ] as const) {
      expect(tokenAccessOf(method, url), `${method} ${url}`).toBe('none');
    }
  });
});
