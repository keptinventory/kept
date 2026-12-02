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
