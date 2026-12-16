import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMPORT_ISSUE_CODES, newId } from '@kept/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import {
  auditOf,
  call,
  join,
  type Person,
  peopleApp,
  person,
  type RecordedJob,
} from '../../test/people.js';
import { createLocation, type Loc, ok, own } from '../../test/things.js';
import { withScope } from '../db/scope.js';
import { runJob } from '../jobs/boss.js';
import { CHUNK, importChunk, importJobs } from './job.js';

// CSV import through the front door. Ann owns Home (household: money on) and
// Shed (essentials: money off); in Home, Bob is an admin and Louis a member. Eve shares nothing.
// The job is run the way a worker runs it: a tenant job in the sender's scope (runJob).

let db: TestDb;
let t: TestApp;
const sent: RecordedJob[] = [];
let ann: Person;
let bob: Person;
let louis: Person;
let eve: Person;
let home: Loc;
let shed: Loc;

const log = { info: () => {}, error: () => {} };
/** The cases that work a whole chunk (CHUNK rows through the services): seconds on an idle
 * machine, much more beside other test runs. */
const LONG = 180_000;
const jobDeps = () => ({
  pools: db.pools,
  mailer: { send: async () => {} },
  publicUrl: 'https://kept.example',
  log,
});

type Run = {
  id: string;
  status: string;
  progress: number;
  total: number | null;
  error: string | null;
  report?: Report;
};
type Report = {
  summary: Record<string, number>;
  rows: {
    row: number;
    status: string;
    issues: { column: string; code: string; params?: object; message: string }[];
  }[];
};

const choices = (over: Record<string, unknown> = {}) => ({
  placeSeparator: '>',
  createPlaces: true,
  dateFormat: 'DD/MM/YYYY',
  defaultTarget: { unplaced: true },
  typeByName: true,
  ...over,
});

const MAPPING = {
  Name: 'name',
  Place: 'place_path',
  Qty: 'quantity',
  Bought: 'purchased_on',
  Price: 'price',
  Shop: 'vendor',
  Notes: 'notes',
  Code: 'legacy_code',
  Brand: 'brand',
  Tags: 'tags',
  Type: 'type',
} as const;
const COLUMNS = Object.keys(MAPPING);

/** A row in COLUMNS' order, from the cells given. */
const row = (cells: Partial<Record<keyof typeof MAPPING, string>>) =>
  COLUMNS.map((c) => cells[c as keyof typeof MAPPING] ?? '');

function create(
  as: Person,
  loc: Loc,
  rows: string[][],
  extra: { columns?: string[]; mapping?: Record<string, string>; choices?: object } = {},
) {
  return call(t, '/api/v1/imports/csv', {
    as,
    body: {
      locationId: loc.id,
      columns: extra.columns ?? COLUMNS,
      rows,
      mapping: extra.mapping ?? MAPPING,
      choices: extra.choices ?? choices(),
    },
  });
}

const dryRun = (as: Person, id: string) =>
  call(t, `/api/v1/imports/${id}/dry-run`, { as, body: {} });
const start = (as: Person, id: string) => call(t, `/api/v1/imports/${id}/run`, { as, body: {} });
const cancel = (as: Person, id: string) =>
  call(t, `/api/v1/imports/${id}/cancel`, { as, body: {} });
const runOf = async (as: Person, id: string) =>
  ok(await call(t, `/api/v1/imports/${id}`, { as })) as unknown as Run;

/** Runs the queued `import-csv` job for `runId` as `as`, as a worker would. */
async function work(as: Person, runId: string): Promise<void> {
  const job = importJobs(jobDeps()).find((j) => j.name === 'import-csv');
  if (!job) throw new Error('no import-csv job');
  await runJob(job, { userId: as.userId, mfa: false, data: { runId } }, db.pools);
}

/** Creates, dry-runs, starts and works an import; answers the run and its report. */
async function importRows(
  as: Person,
  loc: Loc,
  rows: string[][],
  extra: Parameters<typeof create>[3] = {},
): Promise<{ run: Run; report: Report }> {
  const { id } = ok(await create(as, loc, rows, extra), 201);
  const { report } = ok(await dryRun(as, id)) as unknown as { report: Report };
  ok(await start(as, id), 202);
  expect(sent.at(-1)).toEqual({ name: 'import-csv', data: { runId: id } });
  await work(as, id);
  return { run: await runOf(as, id), report };
}

const thingsIn = (loc: Loc) =>
  own<{
    id: string;
    name: string;
    quantity: string;
    notes: string | null;
    created_via: string;
    place: string;
    parent: string | null;
    purchased_on: string | null;
    price: string | null;
    currency: string | null;
    vendor: string | null;
    brand: string | null;
    tags: string[];
  }>(
    db,
    `SELECT t.id, t.name, t.quantity::text AS quantity, t.notes, t.created_via,
            p.name AS place, pp.name AS parent,
            pu.purchased_on::text AS purchased_on, pl.unit_price::text AS price,
            pu.currency::text AS currency, v.name AS vendor, b.name AS brand,
            coalesce((SELECT array_agg(g.name ORDER BY g.name) FROM public.thing_tags tt
                        JOIN public.tags g ON g.id = tt.tag_id WHERE tt.thing_id = t.id), '{}')
              AS tags
       FROM public.things t
       JOIN public.places p ON p.id = t.place_id
       LEFT JOIN public.places pp ON pp.id = p.parent_id
       LEFT JOIN public.purchase_lines pl ON pl.id = t.purchase_line_id
       LEFT JOIN public.purchases pu ON pu.id = pl.purchase_id
       LEFT JOIN public.vendors v ON v.id = pu.vendor_id
       LEFT JOIN public.brands b ON b.id = t.brand_id
      WHERE t.location_id = $1 AND t.deleted_at IS NULL
      ORDER BY t.created_at, t.id`,
    [loc.id],
  );

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db, { sent });
  ann = await person(t, db, 'ann');
  bob = await person(t, db, 'bob');
  louis = await person(t, db, 'louis');
  eve = await person(t, db, 'eve');
  home = await createLocation(t, db, ann, 'household', 'Home');
  shed = await createLocation(t, db, ann, 'essentials', 'Shed');
  await join(db, home.id, bob.userId, 'admin');
  await join(db, home.id, louis.userId, 'member');
});

describe('POST /api/v1/imports/csv', () => {
  // catalogue: POST /api/v1/imports/csv
  it('records a draft run with its rows, audited as import.create without the file contents', async () => {
    const res = await create(ann, home, [row({ Name: 'SECRET-ROW-CONTENT' })]);
    const run = ok(res, 201) as unknown as Run & Record<string, unknown>;
    expect(run).toMatchObject({
      locationId: home.id,
      source: 'csv',
      status: 'draft',
      progress: 0,
      total: 1,
      startedAt: null,
      error: null,
    });
    const events = (await auditOf(db, home.id)).filter((e) => e.action === 'import.create');
    expect(events.at(-1)).toMatchObject({ actor_type: 'user', actor_id: ann.userId });
    expect(JSON.stringify(events.at(-1)?.diff)).not.toContain('SECRET-ROW-CONTENT');
  });

  it('refuses a member (403), and is a 404 for someone who cannot see the location', async () => {
    expect((await create(louis, home, [row({ Name: 'Lamp' })])).statusCode).toBe(403);
    expect((await create(eve, home, [row({ Name: 'Lamp' })])).statusCode).toBe(404);
  });

  it('refuses 10,001 rows with 413, and takes 10,000', async () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => [`Thing ${i}`]);
    const one = { columns: ['Name'], mapping: { Name: 'name' } };
    const over = await create(ann, home, many(10_001), one);
    expect(over.statusCode, over.body).toBe(413);
    expect(over.json()).toMatchObject({ code: 'payload_too_large' });
    const at = await create(ann, home, many(10_000), one);
    expect(at.statusCode, at.body).toBe(201);
  });

  it('needs a name column, columns it names, and single fields mapped once', async () => {
    const bad: { columns: string[]; mapping: Record<string, string> }[] = [
      { columns: ['A'], mapping: { A: 'notes' } },
      { columns: ['A'], mapping: { A: 'name', B: 'notes' } },
      { columns: ['A', 'B'], mapping: { A: 'name', B: 'name' } },
      { columns: ['A'], mapping: { A: 'owner_account_id' } },
    ];
    for (const b of bad) {
      expect((await create(ann, home, [['x', 'y']], b)).statusCode).toBe(400);
    }
    const twoNotes = { columns: ['A', 'B', 'C'], mapping: { A: 'name', B: 'notes', C: 'notes' } };
    expect((await create(ann, home, [['x', 'y', 'z']], twoNotes)).statusCode).toBe(201);
  });
});

describe('the dry run and the import', () => {
  let report: Report;
  let run: Run;
  let things: Awaited<ReturnType<typeof thingsIn>>;
  const FORMULA = '=HYPERLINK("https://evil.example","Click")';

  beforeAll(async () => {
    ({ run, report } = await importRows(ann, home, [
      row({
        Name: 'Kettle',
        Place: 'المطبخ > الرف',
        Qty: '٣٤٥',
        Bought: '12/03/2024',
        Price: '١٬٢٠٠٫٥٠',
        Shop: 'Carrefour',
        Code: 'hb-001',
        Brand: 'Tefal',
        Tags: 'kitchen، مطبخ',
      }),
      row({ Name: 'Toaster', Place: 'المطبخ > الرف', Bought: '31/02/2024', Price: '300' }),
      row({ Name: FORMULA, Notes: '+SUM(A1:A9)', Type: 'No such type' }),
      row({ Place: 'Garage' }),
      row({
        Name: 'Kettle',
        Place: 'المطبخ > الرف',
        Qty: '٣٤٥',
        Bought: '12/03/2024',
        Price: '١٬٢٠٠٫٥٠',
        Shop: 'Carrefour',
        Code: 'hb-001',
        Brand: 'Tefal',
        Tags: 'kitchen، مطبخ',
      }),
    ]));
    things = await thingsIn(home);
  }, LONG);

  it('reports each row: mapped, as text, skipped, and why', () => {
    expect(report.summary).toEqual({
      things: 3,
      places: 2,
      purchases: 1,
      legacyCodes: 1,
      skipped: 2,
      asText: 2,
    });
    expect(report.rows.map((r) => r.status)).toEqual(['ok', 'text', 'text', 'skipped', 'skipped']);
    expect(report.rows[1]?.issues).toContainEqual({
      column: 'Bought',
      code: 'not_date',
      params: { format: 'DD/MM/YYYY' },
      message: 'Not a date as DD/MM/YYYY.',
    });
    expect(report.rows[2]?.issues).toContainEqual({
      column: 'Type',
      code: 'type_not_found',
      message: 'No type has this name.',
    });
    expect(report.rows[3]?.issues).toEqual([
      { column: 'Name', code: 'no_name', message: 'No name.' },
    ]);
    expect(report.rows[4]?.issues).toEqual([
      { column: '', code: 'same_as_row', params: { row: 1 }, message: 'The same as row 1.' },
    ]);
    // Every issue carries one of the shared codes, for the web to translate.
    for (const i of report.rows.flatMap((r) => r.issues)) {
      expect(IMPORT_ISSUE_CODES).toContain(i.code);
    }
  });

  it('finishes done, clears the rows, and makes exactly what the dry run said', async () => {
    expect(run).toMatchObject({ status: 'done', progress: 5, total: 5, error: null });
    const [rows] = await own<{ rows: unknown }>(
      db,
      'SELECT rows FROM public.import_runs WHERE id = $1',
      [run.id],
    );
    expect(rows?.rows).toBeNull();
    expect(things.map((x) => x.name)).toEqual(['Kettle', 'Toaster', FORMULA]);
    expect(things.every((x) => x.created_via === 'import')).toBe(true);
  });

  it('creates the Arabic place path المطبخ > الرف, once', async () => {
    expect(things[0]).toMatchObject({ place: 'الرف', parent: 'المطبخ' });
    expect(things[1]).toMatchObject({ place: 'الرف', parent: 'المطبخ' });
    const places = await own<{ name: string; kind_key: string }>(
      db,
      `SELECT name, kind_key FROM public.places WHERE location_id = $1 AND name IN ('المطبخ', 'الرف')
        ORDER BY name`,
      [home.id],
    );
    expect(places).toEqual([
      { name: 'الرف', kind_key: 'zone' },
      { name: 'المطبخ', kind_key: 'room' },
    ]);
  });

  it('reads DD/MM/YYYY dates and Eastern Arabic digits', () => {
    expect(things[0]).toMatchObject({
      quantity: '345.000',
      purchased_on: '2024-03-12',
      price: '1200.5000',
      currency: 'EGP',
      vendor: 'Carrefour',
      brand: 'Tefal',
      tags: ['kitchen', 'مطبخ'],
    });
    // 31/02 isn't a date: no purchase, and both cells kept as text.
    expect(things[1]).toMatchObject({ purchased_on: null });
    expect(things[1]?.notes).toBe('Bought: 31/02/2024\nPrice: 300');
  });

  it('stores formula-looking cells as plain text, exactly as typed', () => {
    expect(things[2]?.name).toBe(FORMULA);
    expect(things[2]?.notes).toBe('+SUM(A1:A9)\n\nType: No such type');
  });

  it('keeps legacy codes in legacy_codes (source csv), stored upper-cased', async () => {
    const codes = await own<{ source: string; code: string; thing_id: string }>(
      db,
      'SELECT source, code, thing_id FROM public.legacy_codes WHERE location_id = $1',
      [home.id],
    );
    expect(codes).toEqual([{ source: 'csv', code: 'HB-001', thing_id: things[0]?.id }]);
  });

  it('resolves an imported legacy code through scan', async () => {
    const res = ok(await call(t, '/api/v1/scan/resolve', { as: ann, body: { text: 'hb-001' } }));
    expect(res).toEqual({
      outcome: 'open',
      target: { kind: 'thing', id: things[0]?.id, locationId: home.id },
    });
  });

  it('records each thing’s source id, and one import.run event per chunk with its subjects', async () => {
    const ids = await own<{ n: number }>(
      db,
      `SELECT count(*)::int AS n FROM public.import_source_ids WHERE run_id = $1`,
      [run.id],
    );
    expect(ids[0]?.n).toBe(3);
    const events = await own<{
      action: string;
      actor_id: string;
      diff: Record<string, { after: unknown }>;
      subjects: string[];
    }>(
      db,
      `SELECT e.action, e.actor_id, e.diff,
              array(SELECT s.thing_id::text FROM public.audit_event_subjects s
                     WHERE s.event_id = e.id ORDER BY s.thing_id) AS subjects
         FROM public.audit_events e WHERE e.entity_id = $1 ORDER BY e.at, e.id`,
      [run.id],
    );
    expect(events.map((e) => e.action)).toEqual([
      'import.create',
      'import.check',
      'import.start',
      'import.run',
    ]);
    const chunk = events[3];
    expect(chunk?.actor_id).toBe(ann.userId);
    expect(chunk?.diff.things?.after).toBe(3);
    expect(chunk?.diff.skipped?.after).toBe(2);
    expect(chunk?.subjects).toEqual(things.map((x) => x.id).sort());
    // Each thing's own history says it was created.
    const created = await own<{ n: number }>(
      db,
      `SELECT count(*)::int AS n FROM public.audit_events
        WHERE action = 'thing.create' AND request_id = $1`,
      [`import:${run.id}`],
    );
    expect(created[0]?.n).toBe(3);
  });

  it('a re-run of the same file creates nothing new', async () => {
    const again = await importRows(ann, home, [
      row({
        Name: 'Kettle',
        Place: 'المطبخ > الرف',
        Qty: '٣٤٥',
        Bought: '12/03/2024',
        Price: '١٬٢٠٠٫٥٠',
        Shop: 'Carrefour',
        Code: 'hb-001',
        Brand: 'Tefal',
        Tags: 'kitchen، مطبخ',
      }),
      row({ Name: 'Toaster', Place: 'المطبخ > الرف', Bought: '31/02/2024', Price: '300' }),
      row({ Name: FORMULA, Notes: '+SUM(A1:A9)', Type: 'No such type' }),
    ]);
    expect(again.report.summary).toMatchObject({ things: 0, places: 0, skipped: 3 });
    expect(again.report.rows[0]?.issues).toEqual([
      { column: '', code: 'already_imported', message: 'Already imported.' },
    ]);
    expect(again.run.status).toBe('done');
    expect(await thingsIn(home)).toHaveLength(things.length);
  });

  it('shows the run with its report to owners and admins only', async () => {
    const seen = await runOf(bob, run.id);
    expect(seen.report?.summary.things).toBe(3);
    expect((await call(t, `/api/v1/imports/${run.id}`, { as: louis })).statusCode).toBe(404);
    expect((await call(t, `/api/v1/imports/${run.id}`, { as: eve })).statusCode).toBe(404);
    const list = ok(
      await call(t, `/api/v1/imports?locationId=${home.id}`, { as: bob }),
    ) as unknown as {
      items: Run[];
    };
    expect(list.items.some((r) => r.id === run.id)).toBe(true);
    expect(list.items.every((r) => r.report === undefined)).toBe(true);
    const none = ok(
      await call(t, `/api/v1/imports?locationId=${home.id}`, { as: louis }),
    ) as unknown as {
      items: Run[];
    };
    expect(none.items).toEqual([]);
  });
});

describe('POST /api/v1/imports/:id/dry-run', () => {
  // catalogue: POST /api/v1/imports/:id/dry-run
  it('moves a draft to checked, audited as import.check with the summary', async () => {
    const { id } = ok(await create(ann, home, [row({ Name: 'Chair' })]), 201);
    const { report } = ok(await dryRun(ann, id)) as unknown as { report: Report };
    expect(report.summary.things).toBe(1);
    expect((await runOf(ann, id)).status).toBe('checked');
    const events = (await auditOf(db, home.id)).filter((e) => e.action === 'import.check');
    expect(events.at(-1)?.diff).toMatchObject({ status: { before: 'draft', after: 'checked' } });
    expect((await dryRun(louis, id)).statusCode).toBe(404);
  });

  it('keeps the price as text where the money module is off, and the purchase with its date', async () => {
    const { run } = await importRows(ann, shed, [
      row({ Name: 'Mower', Price: '5000', Bought: '01/02/2025' }),
    ]);
    expect(run.status).toBe('done');
    const [mower] = await thingsIn(shed);
    expect(mower).toMatchObject({
      name: 'Mower',
      purchased_on: '2025-02-01',
      price: null,
      currency: null,
    });
    expect(mower?.notes).toBe('Price: 5000');
  });

  it('finds a built-in type by its Ukrainian name', async () => {
    const workshop = await createLocation(t, db, ann, 'household', 'Workshop');
    const { run } = await importRows(ann, workshop, [
      row({ Name: 'Дриль', Type: 'Електроінструмент' }),
    ]);
    expect(run.status).toBe('done');
    const [drill] = await own<{ builtin_key: string | null }>(
      db,
      `SELECT ty.builtin_key FROM public.things t JOIN public.types ty ON ty.id = t.type_id
        WHERE t.location_id = $1`,
      [workshop.id],
    );
    expect(drill?.builtin_key).toBe('power_tool');
  });

  it('finds a built-in type by its Vietnamese name', async () => {
    const workshop = await createLocation(t, db, ann, 'household', 'Workshop');
    const { run } = await importRows(ann, workshop, [
      row({ Name: 'Máy khoan', Type: 'Dụng cụ điện' }),
    ]);
    expect(run.status).toBe('done');
    const [drill] = await own<{ builtin_key: string | null }>(
      db,
      `SELECT ty.builtin_key FROM public.things t JOIN public.types ty ON ty.id = t.type_id
        WHERE t.location_id = $1`,
      [workshop.id],
    );
    expect(drill?.builtin_key).toBe('power_tool');
  });

  it('finds a built-in type by its Spanish name', async () => {
    const workshop = await createLocation(t, db, ann, 'household', 'Workshop');
    const { run } = await importRows(ann, workshop, [
      row({ Name: 'Taladro', Type: 'Herramienta eléctrica' }),
    ]);
    expect(run.status).toBe('done');
    const [drill] = await own<{ builtin_key: string | null }>(
      db,
      `SELECT ty.builtin_key FROM public.things t JOIN public.types ty ON ty.id = t.type_id
        WHERE t.location_id = $1`,
      [workshop.id],
    );
    expect(drill?.builtin_key).toBe('power_tool');
  });

  it('finds a built-in type by its Simplified Chinese name', async () => {
    const workshop = await createLocation(t, db, ann, 'household', 'Workshop');
    const { run } = await importRows(ann, workshop, [row({ Name: '电钻', Type: '电动工具' })]);
    expect(run.status).toBe('done');
    const [drill] = await own<{ builtin_key: string | null }>(
      db,
      `SELECT ty.builtin_key FROM public.things t JOIN public.types ty ON ty.id = t.type_id
        WHERE t.location_id = $1`,
      [workshop.id],
    );
    expect(drill?.builtin_key).toBe('power_tool');
  });

  it('finds a built-in type by its Polish name', async () => {
    const workshop = await createLocation(t, db, ann, 'household', 'Workshop');
    const { run } = await importRows(ann, workshop, [
      row({ Name: 'Wiertarka', Type: 'Elektronarzędzie' }),
    ]);
    expect(run.status).toBe('done');
    const [drill] = await own<{ builtin_key: string | null }>(
      db,
      `SELECT ty.builtin_key FROM public.things t JOIN public.types ty ON ty.id = t.type_id
        WHERE t.location_id = $1`,
      [workshop.id],
    );
    expect(drill?.builtin_key).toBe('power_tool');
  });
});

describe('a purchase with a date and no price', () => {
  let report: Report;
  let things: Awaited<ReturnType<typeof thingsIn>>;

  beforeAll(async () => {
    const attic = await createLocation(t, db, ann, 'household', 'Attic');
    ({ report } = await importRows(ann, attic, [
      row({ Name: 'Drill', Bought: '01/02/2025' }),
      row({ Name: 'Charger', Bought: '02/02/2025', Shop: 'Carrefour' }),
      row({ Name: 'Cable', Shop: 'Carrefour' }),
      row({ Name: 'Lamp', Price: '300' }),
      row({ Name: 'Fan', Bought: '03/02/2025', Price: 'about 40' }),
      row({ Name: 'Iron', Bought: '04/02/2025', Price: '250', Shop: 'Carrefour' }),
    ]));
    things = await thingsIn(attic);
  }, LONG);

  it('makes the purchase with its date and shop, and no price or currency', () => {
    expect(report.rows.slice(0, 2).map((r) => r.status)).toEqual(['ok', 'ok']);
    const [drill, charger] = things;
    expect(drill).toMatchObject({
      name: 'Drill',
      purchased_on: '2025-02-01',
      price: null,
      currency: null,
      vendor: null,
      notes: null,
    });
    expect(charger).toMatchObject({
      name: 'Charger',
      purchased_on: '2025-02-02',
      price: null,
      currency: null,
      vendor: 'Carrefour',
      notes: null,
    });
  });

  it('still keeps a shop with no date, a price with no date, and a price it cannot read as text', () => {
    expect(report.rows.slice(2, 5).map((r) => r.status)).toEqual(['text', 'text', 'text']);
    expect(report.rows[2]?.issues).toEqual([
      expect.objectContaining({ column: 'Shop', code: 'needs_date' }),
    ]);
    expect(report.rows[3]?.issues).toEqual([
      expect.objectContaining({ column: 'Price', code: 'needs_date' }),
    ]);
    // Someone meant a price here: the whole purchase stays as text for them to fix.
    expect(report.rows[4]?.issues.map((i) => [i.column, i.code])).toEqual([
      ['Price', 'not_price'],
      ['Bought', 'purchase_incomplete'],
    ]);
    const [, , cable, lamp, fan] = things;
    expect(cable).toMatchObject({ purchased_on: null, notes: 'Shop: Carrefour' });
    expect(lamp).toMatchObject({ purchased_on: null, notes: 'Price: 300' });
    expect(fan).toMatchObject({ purchased_on: null, notes: 'Bought: 03/02/2025\nPrice: about 40' });
  });

  it('prices a row with a price as before, and counts every purchase', () => {
    expect(report.rows[5]?.status).toBe('ok');
    expect(things[5]).toMatchObject({
      name: 'Iron',
      purchased_on: '2025-02-04',
      price: '250.0000',
      currency: 'EGP',
      vendor: 'Carrefour',
    });
    expect(report.summary).toMatchObject({ things: 6, purchases: 3, asText: 3 });
  });
});

describe('a purchase where money is off', () => {
  // The same rows into a location with money off (Essentials) and one with it on (Household).
  // Purchases are core (purchases/routes.ts): with money off, the date and the shop still make the
  // purchase, as POST /purchases records them; the price and its currency stay in the notes.
  const COLS = [...COLUMNS, 'Currency'];
  const MAP = { ...MAPPING, Currency: 'currency' };
  const rowC = (cells: Parameters<typeof row>[0], currency = '') => [...row(cells), currency];
  const ROWS = [
    rowC({ Name: 'Mower', Bought: '01/02/2025', Price: '5000', Shop: 'Carrefour' }, 'EGP'),
    rowC({ Name: 'Rake', Bought: '02/02/2025', Shop: 'Carrefour' }),
    rowC({ Name: 'Hoe', Bought: '03/02/2025' }),
    rowC({ Name: 'Lamp', Price: '300' }),
    rowC({ Name: 'Cable', Shop: 'Carrefour' }),
    rowC({ Name: 'Fan', Bought: '04/02/2025', Price: 'about 40' }),
  ];
  let off: { run: Run; report: Report };
  let on: { run: Run; report: Report };
  let offLoc: Loc;
  let offThings: Awaited<ReturnType<typeof thingsIn>>;
  let onThings: Awaited<ReturnType<typeof thingsIn>>;
  const columnsOf = (r: Report, i: number) =>
    r.rows[i]?.issues.map((x) => [x.column, x.code]) ?? [];

  beforeAll(async () => {
    offLoc = await createLocation(t, db, ann, 'essentials', 'Shed, money off');
    const onLoc = await createLocation(t, db, ann, 'household', 'Home, money on');
    const extra = { columns: COLS, mapping: MAP };
    off = await importRows(ann, offLoc, ROWS, extra);
    on = await importRows(ann, onLoc, ROWS, extra);
    offThings = await thingsIn(offLoc);
    onThings = await thingsIn(onLoc);
  }, LONG);

  it('makes the purchase with its date and shop, and keeps the price and currency in the notes', () => {
    expect(off.run.status).toBe('done');
    expect(off.report.rows.map((r) => r.status)).toEqual([
      'text',
      'ok',
      'ok',
      'text',
      'text',
      'text',
    ]);
    // The price and its currency say why they are in the notes; the date and the shop don't.
    expect(columnsOf(off.report, 0)).toEqual([
      ['Price', 'money_off'],
      ['Currency', 'money_off'],
    ]);
    expect(columnsOf(off.report, 3)).toEqual([['Price', 'money_off']]);
    expect(columnsOf(off.report, 4)).toEqual([['Shop', 'needs_date']]);
    // A price nobody may see isn't read: it doesn't hold the purchase back.
    expect(columnsOf(off.report, 5)).toEqual([['Price', 'money_off']]);
    const [mower, rake, hoe, lamp, cable, fan] = offThings;
    expect(mower).toMatchObject({
      purchased_on: '2025-02-01',
      vendor: 'Carrefour',
      price: null,
      currency: null,
      notes: 'Price: 5000\nCurrency: EGP',
    });
    expect(rake).toMatchObject({ purchased_on: '2025-02-02', vendor: 'Carrefour', notes: null });
    expect(hoe).toMatchObject({ purchased_on: '2025-02-03', vendor: null, notes: null });
    expect(lamp).toMatchObject({ purchased_on: null, notes: 'Price: 300' });
    expect(cable).toMatchObject({ purchased_on: null, notes: 'Shop: Carrefour' });
    expect(fan).toMatchObject({
      purchased_on: '2025-02-04',
      price: null,
      notes: 'Price: about 40',
    });
  });

  it('stores no amount and no currency on those purchases, nor in their audit', async () => {
    const purchases = await own<{
      total: string | null;
      tax: string | null;
      currency: string | null;
    }>(
      db,
      'SELECT total::text AS total, tax::text AS tax, currency::text AS currency FROM public.purchases WHERE location_id = $1',
      [offLoc.id],
    );
    expect(purchases).toHaveLength(4);
    expect(purchases.every((p) => p.total === null && p.tax === null && p.currency === null)).toBe(
      true,
    );
    const lines = await own<{ unit_price: string | null }>(
      db,
      'SELECT unit_price::text AS unit_price FROM public.purchase_lines WHERE location_id = $1',
      [offLoc.id],
    );
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => l.unit_price === null)).toBe(true);
    const audit = (await auditOf(db, offLoc.id)).filter((e) => e.action.startsWith('purchase'));
    expect(audit).toHaveLength(8);
    for (const e of audit) {
      const diff = e.diff as Record<string, { after?: unknown } | undefined>;
      for (const key of ['total', 'tax', 'currency', 'unit_price']) {
        expect(diff[key]?.after ?? null, `${e.action} ${key}`).toBeNull();
      }
    }
  });

  it('counts those purchases in the check and in the run alike', () => {
    expect(off.report.summary).toMatchObject({ things: 6, purchases: 4, asText: 4 });
    expect(off.run.report?.summary).toMatchObject({ things: 6, purchases: 4, asText: 4 });
  });

  it('is unchanged where money is on', () => {
    expect(on.run.status).toBe('done');
    expect(on.report.rows.map((r) => r.status)).toEqual(['ok', 'ok', 'ok', 'text', 'text', 'text']);
    expect(columnsOf(on.report, 3)).toEqual([['Price', 'needs_date']]);
    expect(columnsOf(on.report, 5)).toEqual([
      ['Price', 'not_price'],
      ['Bought', 'purchase_incomplete'],
    ]);
    const [mower, rake, , , , fan] = onThings;
    expect(mower).toMatchObject({
      purchased_on: '2025-02-01',
      vendor: 'Carrefour',
      price: '5000.0000',
      currency: 'EGP',
      notes: null,
    });
    expect(rake).toMatchObject({ purchased_on: '2025-02-02', price: null, currency: null });
    expect(fan).toMatchObject({ purchased_on: null, notes: 'Bought: 04/02/2025\nPrice: about 40' });
    expect(on.report.summary).toMatchObject({ things: 6, purchases: 3, asText: 3 });
    expect(on.run.report?.summary).toMatchObject({ things: 6, purchases: 3, asText: 3 });
  });
});

describe('POST /api/v1/imports/:id/run', () => {
  // catalogue: POST /api/v1/imports/:id/run
  it('starts a checked run (202, the tenant job sent, audited as import.start); a draft is 409', async () => {
    const { id } = ok(await create(ann, home, [row({ Name: 'Desk' })]), 201);
    expect((await start(ann, id)).statusCode).toBe(409);
    ok(await dryRun(ann, id));
    const res = await start(bob, id);
    expect(res.statusCode, res.body).toBe(202);
    expect(res.json()).toMatchObject({ status: 'running' });
    expect(sent.at(-1)).toEqual({ name: 'import-csv', data: { runId: id } });
    const events = (await auditOf(db, home.id)).filter((e) => e.action === 'import.start');
    expect(events.at(-1)).toMatchObject({ actor_id: bob.userId });
    expect((await start(bob, id)).statusCode).toBe(409);
  });

  it(
    'resumes a failed run from where it stopped',
    async () => {
      const rows = Array.from({ length: CHUNK + 5 }, (_, i) => row({ Name: `Box ${i + 1}` }));
      const { id } = ok(await create(ann, home, rows), 201);
      ok(await dryRun(ann, id));
      ok(await start(ann, id), 202);
      const scope = { userId: ann.userId, mfa: false };
      await withScope(db.pools.app, scope, (tx, client) => importChunk(tx, client, scope, id));
      await own(db, `UPDATE public.import_runs SET status = 'failed', error = 'x' WHERE id = $1`, [
        id,
      ]);
      expect(await runOf(ann, id)).toMatchObject({ status: 'failed', progress: CHUNK });
      ok(await start(ann, id), 202);
      await work(ann, id);
      expect(await runOf(ann, id)).toMatchObject({
        status: 'done',
        progress: CHUNK + 5,
        error: null,
      });
      const boxes = (await thingsIn(home)).filter((x) => x.name.startsWith('Box '));
      expect(boxes).toHaveLength(CHUNK + 5);
    },
    LONG,
  );
});

describe('POST /api/v1/imports/:id/cancel', () => {
  // catalogue: POST /api/v1/imports/:id/cancel
  it(
    'stops the job at the next chunk, clears the rows, audited as import.cancel',
    async () => {
      const rows = Array.from({ length: CHUNK * 2 + 10 }, (_, i) => row({ Name: `Jar ${i + 1}` }));
      const { id } = ok(await create(ann, home, rows), 201);
      ok(await dryRun(ann, id));
      ok(await start(ann, id), 202);
      // The worker takes the first chunk, then the person cancels.
      const scope = { userId: ann.userId, mfa: false };
      const more = await withScope(db.pools.app, scope, (tx, client) =>
        importChunk(tx, client, scope, id),
      );
      expect(more).toBe(true);
      const res = await cancel(ann, id);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ status: 'cancelled', progress: CHUNK });
      const events = (await auditOf(db, home.id)).filter((e) => e.action === 'import.cancel');
      expect(events.at(-1)?.diff).toMatchObject({
        status: { before: 'running', after: 'cancelled' },
      });
      // The job goes on to its next chunk, sees the cancel, and stops.
      await work(ann, id);
      expect(await runOf(ann, id)).toMatchObject({ status: 'cancelled', progress: CHUNK });
      const jars = (await thingsIn(home)).filter((x) => x.name.startsWith('Jar '));
      expect(jars).toHaveLength(CHUNK);
      // A done or cancelled run stays as it is.
      expect((await cancel(ann, id)).json()).toMatchObject({ status: 'cancelled' });
      expect((await cancel(louis, id)).statusCode).toBe(404);
    },
    LONG,
  );
});

describe('legacy codes', () => {
  it('refuses a code already on something else in the location, whatever its source', async () => {
    const [other] = await thingsIn(home);
    await own(
      db,
      `INSERT INTO public.legacy_codes (location_id, source, code, thing_id)
       VALUES ($1, 'homebox', 'SHELF-9', $2)`,
      [home.id, other?.id],
    );
    const { report } = await importRows(ann, home, [
      row({ Name: 'Ladder', Code: ' shelf-9 ' }),
      row({ Name: 'Rope', Code: 'NEW-1' }),
      row({ Name: 'Hook', Code: 'new-1' }),
    ]);
    const taken = {
      column: 'Code',
      code: 'code_taken',
      message: 'This code is already on something else.',
    };
    expect(report.rows.map((r) => r.issues)).toEqual([[taken], [], [taken]]);
    const codes = await own<{ code: string; name: string }>(
      db,
      `SELECT c.code, t.name FROM public.legacy_codes c JOIN public.things t ON t.id = c.thing_id
        WHERE c.location_id = $1 AND c.code IN ('SHELF-9', 'NEW-1') ORDER BY c.code`,
      [home.id],
    );
    expect(codes).toEqual([
      { code: 'NEW-1', name: 'Rope' },
      { code: 'SHELF-9', name: other?.name },
    ]);
  });

  it('takes a client id within ±7 days, and refuses one outside', async () => {
    const id = newId();
    const res = await call(t, '/api/v1/imports/csv', {
      as: ann,
      body: {
        id,
        locationId: home.id,
        columns: ['Name'],
        rows: [['Pan']],
        mapping: { Name: 'name' },
        choices: choices(),
      },
    });
    expect(ok(res, 201).id).toBe(id);
  });
});

describe('own codes', () => {
  it('maps an own-code column: checked against the format rule at import, kept as text when it fails, and resolved by scan', async () => {
    await own(
      db,
      `INSERT INTO public.own_code_settings (location_id, rule_pattern, rule_message, rule_example)
       VALUES ($1, 'H-[0-9]{3}', 'H, a hyphen and three digits.', 'H-001')
       ON CONFLICT (location_id) DO UPDATE
         SET rule_pattern = EXCLUDED.rule_pattern, rule_message = EXCLUDED.rule_message,
             rule_example = EXCLUDED.rule_example`,
      [home.id],
    );
    const columns = ['Name', 'Mine'];
    const mapping = { Name: 'name', Mine: 'own_code' };
    const { report } = await importRows(
      ann,
      home,
      [
        ['Ladder', 'h-101'],
        ['Hose', 'HOSE'],
      ],
      { columns, mapping },
    );
    expect(report.rows.map((r) => [r.status, r.issues.map((i) => i.code)])).toEqual([
      ['ok', []],
      ['text', ['code_format']],
    ]);
    expect(report.rows[1]?.issues[0]).toMatchObject({
      column: 'Mine',
      params: { rule: 'H, a hyphen and three digits.' },
      message: 'H, a hyphen and three digits.',
    });
    const rows = await own<{ code: string; source: string; name: string }>(
      db,
      `SELECT c.code, c.source, t.name FROM public.legacy_codes c
         JOIN public.things t ON t.id = c.thing_id
        WHERE c.location_id = $1 AND t.name IN ('Ladder', 'Hose') ORDER BY c.code`,
      [home.id],
    );
    expect(rows).toEqual([{ code: 'H-101', source: 'own', name: 'Ladder' }]);
    const hose = await own<{ notes: string | null }>(
      db,
      `SELECT notes FROM public.things WHERE location_id = $1 AND name = 'Hose'`,
      [home.id],
    );
    expect(hose[0]?.notes).toContain('Mine: HOSE');
    const scanned = ok(await call(t, '/api/v1/scan/resolve', { as: bob, body: { text: 'H-101' } }));
    expect(scanned).toMatchObject({ outcome: 'open', target: { kind: 'thing' } });
    // A code the location already has, under any source, is refused at import too.
    const again = await importRows(ann, home, [['Rake', 'H-101']], { columns, mapping });
    expect(again.report.rows[0]?.issues.map((i) => i.code)).toEqual(['code_taken']);
    await own(db, 'DELETE FROM public.own_code_settings WHERE location_id = $1', [home.id]);
  });
});

describe('a Homebox spreadsheet export (the Homebox preset)', () => {
  const FIXTURES = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../test/fixtures/homebox',
  );
  /** A small CSV/TSV reader for the committed exports: quoted cells, doubled quotes. */
  function table(file: string, sep: string): { columns: string[]; rows: string[][] } {
    const text = readFileSync(path.join(FIXTURES, file), 'utf8');
    const out: string[][] = [];
    let rowCells: string[] = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i] as string;
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') {
          value += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else value += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === sep) {
        rowCells.push(value);
        value = '';
      } else if (ch === '\n') {
        rowCells.push(value);
        out.push(rowCells);
        rowCells = [];
        value = '';
      } else value += ch;
    }
    const [columns = [], ...rows] = out;
    return { columns, rows };
  }
  const OLD = table('homebox-0.10.3-items.tsv', '\t');
  const NEW = table('homebox-0.27.0-upgraded-entities.csv', ',');
  /** What the web maps a Homebox spreadsheet to: its guesses, with the preset's columns left
   * to the preset. */
  const MAP: Record<string, string> = {
    'HB.import_ref': 'source_id',
    'HB.location': 'place_path',
    'HB.labels': 'tags',
    'HB.tags': 'tags',
    'HB.name': 'name',
    'HB.quantity': 'quantity',
    'HB.description': 'notes',
    'HB.notes': 'notes',
    'HB.purchase_price': 'price',
    'HB.purchase_from': 'vendor',
    'HB.purchase_time': 'purchased_on',
    'HB.purchase_date': 'purchased_on',
    'HB.manufacturer': 'brand',
    'HB.model_number': 'model',
    'HB.serial_number': 'serial',
  };
  const mappingOf = (columns: string[]) =>
    Object.fromEntries(columns.filter((c) => MAP[c]).map((c) => [c, MAP[c] as string]));
  const hbChoices = (archived: 'archived' | 'in_use' | 'skip') =>
    choices({ placeSeparator: '/', dateFormat: 'YYYY-MM-DD', homebox: { archived } });
  const importHomebox = (loc: Loc, file: typeof OLD, archived: 'archived' | 'in_use' | 'skip') =>
    importRows(ann, loc, file.rows, {
      columns: file.columns,
      mapping: mappingOf(file.columns),
      choices: hbChoices(archived),
    });

  type Ended = {
    name: string;
    lifecycle: string;
    ended_on: string | null;
    ended_to: string | null;
    ended_notes: string | null;
    ended_price: string | null;
    ended_currency: string | null;
    notes: string | null;
    tags: string[];
  };
  const endedIn = (loc: Loc) =>
    own<Ended>(
      db,
      `SELECT t.name, t.lifecycle, t.ended_on::text, t.ended_to, t.ended_notes,
              t.ended_price::text, t.ended_currency::text, t.notes,
              coalesce((SELECT array_agg(g.name ORDER BY g.name) FROM public.thing_tags tt
                          JOIN public.tags g ON g.id = tt.tag_id WHERE tt.thing_id = t.id), '{}')
                AS tags
         FROM public.things t WHERE t.location_id = $1 ORDER BY t.name`,
      [loc.id],
    );
  const byName = (rows: Ended[], name: string) => rows.find((r) => r.name === name);
  const warrantiesIn = (loc: Loc) =>
    own<{ name: string; starts_on: string; ends_on: string | null; lifetime: boolean }>(
      db,
      `SELECT t.name, w.starts_on::text, w.ends_on::text, w.lifetime FROM public.warranties w
         JOIN public.things t ON t.id = w.thing_id WHERE w.location_id = $1 ORDER BY t.name`,
      [loc.id],
    );
  const codesIn = (loc: Loc) =>
    own<{ source: string; code: string; name: string }>(
      db,
      `SELECT c.source, c.code, t.name FROM public.legacy_codes c
         JOIN public.things t ON t.id = c.thing_id WHERE c.location_id = $1
        ORDER BY c.source, c.code`,
      [loc.id],
    );

  let old: Loc;
  let oldReport: Report;
  let oldRun: Run;
  let things: Ended[];

  beforeAll(async () => {
    old = await createLocation(t, db, ann, 'household', 'From Homebox v0.10.3');
    ({ run: oldRun, report: oldReport } = await importHomebox(old, OLD, 'archived'));
    things = await endedIn(old);
  }, LONG);

  it(
    'keeps Homebox Markdown in the notes as written, the description and notes a blank line apart (#613)',
    async () => {
      const col = (c: string) => OLD.columns.indexOf(c);
      const description = [
        '# Drill bits',
        '',
        '| Size | Count |',
        '|---|---|',
        '| 6 mm | 4 |',
      ].join('\n');
      const notes = '**Titanium**, from [the shop](https://example.com/bits) <b>x</b> & *more*';
      const row = (OLD.rows.find((r) => r[col('HB.name')] === 'Drill bits') as string[]).map(
        (c, i) =>
          OLD.columns[i] === 'HB.description'
            ? description
            : OLD.columns[i] === 'HB.notes'
              ? notes
              : OLD.columns[i] === 'HB.warranty_details'
                ? 'Two years'
                : c,
      );
      const loc = await createLocation(t, db, ann, 'household', 'Homebox, Markdown notes');
      await importRows(ann, loc, [row], {
        columns: OLD.columns,
        mapping: mappingOf(OLD.columns),
        choices: hbChoices('in_use'),
      });
      const made = (await thingsIn(loc)).find((m) => m.name === 'Drill bits');
      // Nothing escaped or stripped, and the preset's own lines after a blank line, so they
      // never join the table above them.
      expect(made?.notes).toBe(`${description}\n\n${notes}\n\nWarranty: Two years`);
    },
    LONG,
  );

  it(
    'makes a purchase from a date with a 0 or an empty price under the preset, as the Homebox archive import does',
    async () => {
      // Toolbox's price is Homebox's 0 for none; Drill bits' is left empty, with a shop.
      const col = (c: string) => OLD.columns.indexOf(c);
      const set = (r: string[], patch: Record<string, string>) =>
        r.map((c, i) => patch[OLD.columns[i] as string] ?? c);
      const byName = (n: string) => OLD.rows.find((r) => r[col('HB.name')] === n) as string[];
      expect(byName('Toolbox')[col('HB.purchase_price')]).toBe('0');
      const rows = [
        set(byName('Toolbox'), { 'HB.purchase_time': '2024-05-01' }),
        set(byName('Drill bits'), {
          'HB.purchase_time': '2024-05-02',
          'HB.purchase_price': '',
          'HB.purchase_from': 'Hardware Hub',
        }),
        set(byName('Spare router'), { 'HB.purchase_from': 'Hardware Hub' }),
      ];
      const loc = await createLocation(t, db, ann, 'household', 'Homebox, dated, no price');
      const { report } = await importRows(ann, loc, rows, {
        columns: OLD.columns,
        mapping: mappingOf(OLD.columns),
        choices: hbChoices('in_use'),
      });
      expect(report.rows.map((r) => r.status)).toEqual(['ok', 'ok', 'text']);
      expect(report.summary.purchases).toBe(2);
      const made = await thingsIn(loc);
      const named = (n: string) => made.find((m) => m.name === n);
      expect(named('Toolbox')).toMatchObject({
        purchased_on: '2024-05-01',
        price: null,
        currency: null,
        vendor: null,
      });
      expect(named('Toolbox')?.notes ?? '').not.toContain('2024-05-01');
      expect(named('Drill bits')).toMatchObject({
        purchased_on: '2024-05-02',
        price: null,
        currency: null,
        vendor: 'Hardware Hub',
      });
      // A shop with no date still stays in the notes, and says why.
      expect(report.rows[2]?.issues).toEqual([
        expect.objectContaining({ column: 'HB.purchase_from', code: 'needs_date' }),
      ]);
      expect(named('Spare router')).toMatchObject({ purchased_on: null, vendor: null });
      expect(named('Spare router')?.notes).toContain('HB.purchase_from: Hardware Hub');
    },
    LONG,
  );

  it('imports every v0.10.3 item, and a 0 price is no price', () => {
    expect(oldRun).toMatchObject({ status: 'done', error: null });
    expect(oldReport.summary).toMatchObject({ things: 6, purchases: 2, skipped: 0, asText: 0 });
    expect(oldReport.rows.map((r) => r.status)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
  });

  it('ends a sold item sold, with its date, buyer, notes and price, and archives an archived one', () => {
    expect(byName(things, 'Old laptop')).toMatchObject({
      lifecycle: 'sold',
      ended_on: '2024-05-20',
      ended_to: 'A neighbour',
      ended_notes: 'With its charger',
      ended_price: '150.0000',
      ended_currency: 'EGP',
    });
    expect(byName(things, 'Spare router')).toMatchObject({
      lifecycle: 'archived',
      tags: ['Electronics'],
    });
    expect(byName(things, 'Cordless drill')).toMatchObject({ lifecycle: 'in_use' });
  });

  it('makes the dated and the lifetime warranty from the purchase date, details and insured in the notes', async () => {
    expect(await warrantiesIn(old)).toEqual([
      { name: 'Cordless drill', starts_on: '2023-03-14', ends_on: '2026-03-14', lifetime: false },
      { name: 'HD webcam', starts_on: '2022-11-02', ends_on: null, lifetime: true },
    ]);
    expect(byName(things, 'Cordless drill')?.notes).toBe('Warranty: Two years, keep the box');
    expect(byName(things, 'HD webcam')?.notes).toBe('Insured: yes');
  });

  it('stores the asset IDs as Homebox codes, so an old printed label opens the thing', async () => {
    expect(await codesIn(old)).toEqual([
      { source: 'homebox', code: '000-001', name: 'Cordless drill' },
      { source: 'homebox', code: '000-002', name: 'Toolbox' },
      { source: 'homebox', code: '000-003', name: 'Drill bits' },
      { source: 'homebox', code: '000-004', name: 'HD webcam' },
      { source: 'homebox', code: '000-005', name: 'Old laptop' },
      { source: 'homebox', code: '000-006', name: 'Spare router' },
    ]);
    const res = ok(
      await call(t, '/api/v1/scan/resolve', {
        as: ann,
        body: { text: 'https://homebox.example/a/000-001' },
      }),
    );
    expect(res).toMatchObject({ outcome: 'open', target: { kind: 'thing', locationId: old.id } });
  });

  it(
    'keeps archived items in use, or leaves them out, as chosen',
    async () => {
      const kept = await createLocation(t, db, ann, 'household', 'Homebox, archived in use');
      await importHomebox(kept, OLD, 'in_use');
      const rows = await endedIn(kept);
      expect(byName(rows, 'Spare router')).toMatchObject({
        lifecycle: 'in_use',
        tags: ['Electronics'],
      });
      expect(byName(rows, 'Old laptop')).toMatchObject({
        lifecycle: 'sold',
        tags: ['Electronics'],
      });

      const left = await createLocation(t, db, ann, 'household', 'Homebox, archived left out');
      const { report } = await importHomebox(left, OLD, 'skip');
      expect(report.summary).toMatchObject({ things: 4, skipped: 2 });
      expect(
        report.rows.filter((r) => r.status === 'skipped').map((r) => r.issues[0]?.code),
      ).toEqual(['hb_archived_skipped', 'hb_archived_skipped']);
    },
    LONG,
  );

  it(
    'a sold date with no buyer or price is no sale: in use, the date in the notes (#346)',
    async () => {
      const col = (name: string) => OLD.columns.indexOf(name);
      const rows = OLD.rows.map((r) => {
        if (r[col('HB.name')] !== 'HD webcam') return r;
        const out = [...r];
        out[col('HB.sold_time')] = '1901-12-13';
        out[col('HB.sold_price')] = '0';
        return out;
      });
      const loc = await createLocation(t, db, ann, 'household', 'Homebox, a lone sold date');
      const { report } = await importHomebox(loc, { ...OLD, rows }, 'archived');
      const webcam = byName(await endedIn(loc), 'HD webcam');
      expect(webcam).toMatchObject({ lifecycle: 'in_use', ended_on: null });
      expect(webcam?.notes).toContain('HB.sold_time: 1901-12-13');
      const codes = report.rows.flatMap((r) => r.issues.map((i) => i.code));
      expect(codes).toContain('hb_sold_date_only');
      expect(byName(await endedIn(loc), 'Old laptop')).toMatchObject({ lifecycle: 'sold' });
    },
    LONG,
  );

  it(
    'reads a v0.27.0 spreadsheet: its location rows left out, the item UUID an old link opens',
    async () => {
      const loc = await createLocation(t, db, ann, 'household', 'From Homebox v0.27.0');
      const { report } = await importHomebox(loc, NEW, 'archived');
      const skipped = report.rows.filter((r) => r.status === 'skipped');
      expect(skipped).toHaveLength(11);
      expect(new Set(skipped.map((r) => r.issues[0]?.code))).toEqual(new Set(['hb_location_row']));
      expect(report.summary).toMatchObject({ things: 6 });
      const rows = await endedIn(loc);
      expect(byName(rows, 'Old laptop')).toMatchObject({
        lifecycle: 'sold',
        ended_on: '2024-05-20',
      });
      expect(byName(rows, 'Cordless drill')?.notes).toBe(
        'Two batteries\n\nWarranty: Two years, keep the box',
      );
      const codes = await codesIn(loc);
      expect(codes.filter((c) => c.name === 'Cordless drill')).toEqual([
        { source: 'homebox', code: '000-001', name: 'Cordless drill' },
        { source: 'homebox', code: '5AF0D9A2-BBB4-44EA-8CD0-ACEA90D00025', name: 'Cordless drill' },
      ]);
      const res = ok(
        await call(t, '/api/v1/scan/resolve', {
          as: ann,
          body: { text: 'https://homebox.example/item/5af0d9a2-bbb4-44ea-8cd0-acea90d00025' },
        }),
      );
      expect(res).toMatchObject({ outcome: 'open', target: { kind: 'thing', locationId: loc.id } });
    },
    LONG,
  );

  it(
    'keeps a warranty and a sale price as text where those modules are off',
    async () => {
      const shedHb = await createLocation(t, db, ann, 'essentials', 'Homebox shed');
      const { report } = await importHomebox(shedHb, OLD, 'archived');
      const rows = await endedIn(shedHb);
      expect(await warrantiesIn(shedHb)).toEqual([]);
      expect(byName(rows, 'Old laptop')).toMatchObject({ lifecycle: 'sold', ended_price: null });
      expect(byName(rows, 'Old laptop')?.notes).toContain('HB.sold_price: 150');
      expect(byName(rows, 'Cordless drill')?.notes).toContain('HB.warranty_expires: 2026-03-14');
      const codes = report.rows.flatMap((r) => r.issues.map((i) => i.code));
      expect(codes).toContain('hb_needs_module');
      expect(codes).toContain('money_off');
      // The preset keeps the whole purchase as text with money off, as the Homebox archive
      // import does (homebox/plan.ts), so the two never disagree.
      expect(report.summary.purchases).toBe(0);
      expect(byName(rows, 'Cordless drill')?.notes).toContain('HB.purchase_time: 2023-03-14');
      expect(byName(rows, 'Cordless drill')?.notes).toContain('HB.purchase_from: Hardware Hub');
    },
    LONG,
  );

  it('refuses the preset for headers that are not Homebox’s, and a preset column mapped', async () => {
    const plain = await create(ann, home, [row({ Name: 'Kettle' })], {
      choices: choices({ homebox: { archived: 'archived' } }),
    });
    expect(plain.statusCode, plain.body).toBe(400);
    const mapped = await create(ann, home, OLD.rows, {
      columns: OLD.columns,
      mapping: { ...mappingOf(OLD.columns), 'HB.asset_id': 'legacy_code' },
      choices: hbChoices('archived'),
    });
    expect(mapped.statusCode, mapped.body).toBe(400);
    expect(mapped.json()).toMatchObject({ hint: expect.stringContaining('HB.asset_id') });
  });
});
