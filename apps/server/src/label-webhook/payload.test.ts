import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { type Person, peopleApp, person } from '../../test/people.js';
import {
  builtinType,
  createLocation,
  createThing,
  type Loc,
  own,
  place,
} from '../../test/things.js';
import { withScope } from '../db/scope.js';
import { AppError } from '../http/errors.js';
import { pathSql } from '../search/query.js';
import { pathOf } from '../tools/output.js';
import {
  LabelCodePendingError,
  type LabelPayload,
  LabelPayloadSchema,
  type LabelTarget,
  labelPayload,
  labelPayloadSample,
} from './payload.js';

// The label webhook's payload (kept#624, the shape approved in kept#421), read from the database
// as the caller. The raw JSON string is what the receiver gets, so it is what these tests read.

let db: TestDb;
let t: TestApp;
let ivy: Person;
let otto: Person;
let home: Loc;
let ottoHome: Loc;
let garage: string;
let shelf: string;
let drill: string;
let crate: string;
let loose: string;
let brandId: string;

const PUBLIC_URL = 'https://kept.example.invalid';
const NOW = new Date('2026-12-02T10:11:12.345Z');
const PARAMS = { printer: 'ql-820nwb', media: '62mm' };

const shortCodeOf = (id: string, col: 'thing_id' | 'place_id') =>
  own<{ code: string }>(
    db,
    `SELECT code FROM public.short_ids WHERE ${col} = $1 AND state = 'assigned' AND is_primary`,
    [id],
  ).then((r) => r[0]?.code as string);

/** The payload as the receiver would get it: the raw JSON text, and the parsed object. */
async function raw(
  target: LabelTarget,
  as: Person = ivy,
  copies = 2,
  params: Record<string, string> = PARAMS,
) {
  const payload = await withScope(db.pools.app, { userId: as.userId, mfa: true }, (_tx, c) =>
    labelPayload(c, { target, copies, publicUrl: PUBLIC_URL, params, now: NOW }),
  );
  const text = JSON.stringify(payload);
  return { text, json: JSON.parse(text) as Record<string, unknown>, payload };
}

const keysOf = (o: unknown) => Object.keys(o as object).sort();

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ivy = await person(t, db, 'ivy');
  otto = await person(t, db, 'otto');
  home = await createLocation(t, db, ivy, 'complete', 'Home');
  ottoHome = await createLocation(t, db, otto, 'complete', 'Otto Home');
  garage = await place(db, home, 'Garage');
  shelf = await place(db, home, 'Shelf 2', garage);
  await own(db, `UPDATE public.places SET kind_key = 'shelf' WHERE id = $1`, [shelf]);

  brandId = (
    await own<{ id: string }>(
      db,
      `INSERT INTO public.brands (owner_account_id, name) VALUES ($1, 'ExampleBrand') RETURNING id`,
      [home.accountId],
    )
  )[0]?.id as string;
  const tools = (
    await own<{ id: string }>(
      db,
      `INSERT INTO public.tags (owner_account_id, name) VALUES ($1, 'tools'), ($1, 'garage')
       RETURNING id`,
      [home.accountId],
    )
  ).map((r) => r.id);

  drill = (
    await createThing(t, ivy, home, {
      name: 'Cordless drill',
      placeId: shelf,
      typeId: await builtinType(db, 'tool'),
      brandId,
      model: 'X200',
      serial: 'SN-0000-EXAMPLE',
      condition: 'good',
      notes: 'SECRET-NOTE',
      tagIds: tools,
      purchase: { purchasedOn: '2026-01-15', currency: 'EUR', price: '123.45' },
    })
  ).id;
  await own(
    db,
    `INSERT INTO public.attachments (location_id, thing_id, role, url, created_by)
     VALUES ($1, $2, 'receipt', 'https://files.example.invalid/RECEIPT-FILE-9.pdf', $3)`,
    [home.id, drill, ivy.userId],
  );
  crate = (await createThing(t, ivy, home, { name: 'Crate', placeId: shelf })).id;
  await createThing(t, ivy, home, { name: 'Bolts', containerId: crate });
  await createThing(t, ivy, home, { name: 'Nuts', containerId: crate });
  loose = (await createThing(t, ivy, home, { name: 'Loose screw' })).id;
});

afterAll(async () => {
  await t.app.close();
});

describe('label payload', () => {
  it('thing_payload_matches_approved_shape', async () => {
    const { json } = await raw({ kind: 'thing', id: drill });
    expect(keysOf(json)).toEqual(
      [
        'event',
        'kind',
        'id',
        'short_code',
        'label_url',
        'url',
        'own_codes',
        'name',
        'path',
        'location',
        'quantity',
        'copies',
        'details',
        'params',
        'sent_at',
        'test',
      ].sort(),
    );
    expect(keysOf(json.details)).toEqual(
      [
        'type',
        'brand',
        'model',
        'serial',
        'lifecycle',
        'condition',
        'container',
        'tags',
        'purchase',
      ].sort(),
    );
    expect(keysOf((json.details as { purchase: unknown }).purchase)).toEqual(['purchased_on']);
    expect(keysOf(json.location)).toEqual(['id', 'name']);
    expect(json).toMatchObject({
      event: 'label.print',
      kind: 'thing',
      id: drill,
      name: 'Cordless drill',
      quantity: 1,
      copies: 2,
      location: { id: home.id, name: 'Home' },
      params: PARAMS,
      sent_at: '2026-12-02T10:11:12.345Z',
      test: false,
      details: {
        brand: 'ExampleBrand',
        model: 'X200',
        serial: 'SN-0000-EXAMPLE',
        lifecycle: 'in_use',
        condition: 'good',
        container: false,
        tags: ['garage', 'tools'],
        purchase: { purchased_on: '2026-01-15' },
      },
    });
    expect(typeof (json.details as { type: unknown }).type).toBe('string');
    // The schema describes exactly what the function sends.
    expect(LabelPayloadSchema.safeParse(json).success).toBe(true);
  });

  it('excludes_notes_prices_receipts', async () => {
    const { text, json } = await raw({ kind: 'thing', id: drill });
    expect(text).not.toContain('SECRET-NOTE');
    expect(text).not.toContain('123.45');
    expect(text).not.toContain('EUR');
    expect(text).not.toContain('RECEIPT-FILE-9');
    expect(text).not.toMatch(/notes|price|currency|receipt|vendor/i);
    expect((json.details as { purchase: object }).purchase).toEqual({ purchased_on: '2026-01-15' });
  });

  it('path_equals_pathof_with_location_first', async () => {
    const { json } = await raw({ kind: 'thing', id: drill });
    expect(json.path).toEqual(['Home', 'Garage', 'Shelf 2']);
    // pathOf over the steps Kept's own path query gives the thing: location first, then the places.
    const steps = await own<{ path: Parameters<typeof pathOf>[1] }>(
      db,
      `SELECT ${pathSql('t.place_id', 't.container_id')} AS path FROM public.things t WHERE t.id = $1`,
      [drill],
    );
    expect(json.path).toEqual(pathOf('Home', steps[0]?.path ?? []));
    const unplaced = await raw({ kind: 'thing', id: loose });
    expect(unplaced.json.path).toEqual(['Home', 'Unplaced']);
  });

  it('container_payload_has_contents', async () => {
    const { json } = await raw({ kind: 'thing', id: crate });
    expect(json.kind).toBe('container');
    expect(keysOf(json.details)).toContain('contents');
    expect(json.details).toMatchObject({ container: true, contents: 2 });
    expect(json.path).toEqual(['Home', 'Garage', 'Shelf 2']);
    expect(LabelPayloadSchema.safeParse(json).success).toBe(true);
  });

  it('place_payload_counts_and_no_thing_fields', async () => {
    await own(
      db,
      `INSERT INTO public.short_ids (code, location_id, place_id) VALUES ('P3H8WN', $1, $2)`,
      [home.id, shelf],
    );
    const { json } = await raw({ kind: 'place', id: shelf });
    expect(keysOf(json)).toEqual(
      [
        'event',
        'kind',
        'id',
        'short_code',
        'label_url',
        'url',
        'own_codes',
        'name',
        'path',
        'location',
        'copies',
        'details',
        'params',
        'sent_at',
        'test',
      ].sort(),
    );
    expect(json).toMatchObject({
      kind: 'place',
      name: 'Shelf 2',
      path: ['Home', 'Garage'],
      short_code: 'P3H8WN',
      details: { place_kind: 'shelf', children: 0, things: 2 },
    });
    expect(keysOf(json.details)).toEqual(['children', 'place_kind', 'things']);
    expect(json).not.toHaveProperty('quantity');
    expect(LabelPayloadSchema.safeParse(json).success).toBe(true);
    const parent = await raw({ kind: 'place', id: garage }).catch((e) => e);
    // The garage has no short code yet: its label can't be printed.
    expect(parent).toBeInstanceOf(LabelCodePendingError);
  });

  it('a_place_directly_under_the_location_has_only_the_location_in_its_path', async () => {
    const attic = await place(db, home, 'Attic');
    await own(
      db,
      `INSERT INTO public.short_ids (code, location_id, place_id) VALUES ('A7T1CW', $1, $2)`,
      [home.id, attic],
    );
    const { json } = await raw({ kind: 'place', id: attic });
    expect(json.path).toEqual(['Home']);
    expect(json).toMatchObject({ kind: 'place', name: 'Attic', short_code: 'A7T1CW' });
    expect(LabelPayloadSchema.safeParse(json).success).toBe(true);
  });

  it('a_thing_in_a_container_has_the_container_in_its_path', async () => {
    const bolts = (await createThing(t, ivy, home, { name: 'Washers', containerId: crate })).id;
    const { json } = await raw({ kind: 'thing', id: bolts });
    expect(json.path).toEqual(['Home', 'Garage', 'Shelf 2', 'Crate']);
    expect(json.kind).toBe('thing');
  });

  it('a_places_own_kind_is_sent_by_its_key', async () => {
    await own(
      db,
      `INSERT INTO public.place_kinds (owner_account_id, key, name, icon)
       VALUES ($1, 'wine_cellar', 'Wine cellar', 'lucide:wine')`,
      [home.accountId],
    );
    const cellar = await place(db, home, 'Cellar');
    await own(db, `UPDATE public.places SET kind_key = 'wine_cellar' WHERE id = $1`, [cellar]);
    await own(
      db,
      `INSERT INTO public.short_ids (code, location_id, place_id) VALUES ('C3M7RA', $1, $2)`,
      [home.id, cellar],
    );
    const { json } = await raw({ kind: 'place', id: cellar });
    expect(json.details).toMatchObject({ place_kind: 'wine_cellar' });
  });

  it('own_codes_follow_ownCodesOf', async () => {
    const code = await shortCodeOf(drill, 'thing_id');
    expect(code).toBeTruthy();
    // Created in the reverse of their sorted order, plus a code that is not the household's own.
    for (const [source, c] of [
      ['own', 'G-10'],
      ['own', 'G-03'],
      ['homebox', '000-012'],
    ] as const) {
      await own(
        db,
        `INSERT INTO public.legacy_codes (location_id, source, code, thing_id)
         VALUES ($1, $2, $3, $4)`,
        [home.id, source, c, drill],
      );
    }
    expect((await raw({ kind: 'thing', id: drill })).json.own_codes).toEqual(['G-03', 'G-10']);
    expect((await raw({ kind: 'thing', id: crate })).json.own_codes).toEqual([]);
  });

  it('urls_use_public_url', async () => {
    const thing = (await raw({ kind: 'thing', id: drill })).json;
    const code = thing.short_code as string;
    expect(thing.label_url).toBe(`${PUBLIC_URL}/l/${code}`);
    expect(thing.url).toBe(`${PUBLIC_URL}/t/${code}`);
    const pl = (await raw({ kind: 'place', id: shelf })).json;
    expect(pl.label_url).toBe(`${PUBLIC_URL}/l/P3H8WN`);
    expect(pl.url).toBe(`${PUBLIC_URL}/p/P3H8WN`);
    // A trailing slash on the public URL does not double up.
    const slashed = await withScope(db.pools.app, { userId: ivy.userId, mfa: true }, (_tx, c) =>
      labelPayload(c, {
        target: { kind: 'thing', id: drill },
        copies: 1,
        publicUrl: `${PUBLIC_URL}/`,
        params: {},
        now: NOW,
      }),
    );
    expect(slashed.url).toBe(`${PUBLIC_URL}/t/${code}`);
  });

  it('no_short_code_is_its_own_error', async () => {
    const bare = (await createThing(t, ivy, home, { name: 'Bare', placeId: shelf })).id;
    await own(db, `UPDATE public.short_ids SET state = 'retired' WHERE thing_id = $1`, [bare]);
    const err = await raw({ kind: 'thing', id: bare }).catch((e) => e);
    expect(err).toBeInstanceOf(LabelCodePendingError);
    expect(err).not.toBeInstanceOf(AppError);
  });

  it('trashed_and_foreign_are_404', async () => {
    const gone = (await createThing(t, ivy, home, { name: 'Gone', placeId: shelf })).id;
    await own(db, `UPDATE public.things SET deleted_at = now() WHERE id = $1`, [gone]);
    for (const target of [
      { kind: 'thing', id: gone },
      { kind: 'thing', id: crypto.randomUUID() },
      { kind: 'place', id: crypto.randomUUID() },
      { kind: 'place', id: home.unplacedId },
    ] as const) {
      const err = await raw(target).catch((e) => e);
      expect(err, JSON.stringify(target)).toBeInstanceOf(AppError);
      expect((err as AppError).status).toBe(404);
    }
    // Another household's thing and place, read by a caller who can't see that location.
    const theirs = (await createThing(t, otto, ottoHome, { name: 'Theirs' })).id;
    const err = await raw({ kind: 'thing', id: theirs }).catch((e) => e);
    expect((err as AppError).status).toBe(404);
    const err2 = await raw({ kind: 'thing', id: drill }, otto).catch((e) => e);
    expect((err2 as AppError).status).toBe(404);
    const err3 = await raw({ kind: 'place', id: shelf }, otto).catch((e) => e);
    expect((err3 as AppError).status).toBe(404);
  });

  it('unicode_and_quotes_survive', async () => {
    // 200 is the longest a thing's name can be.
    const name = `"Bohrer" "ü" \n 🔧${'x'.repeat(300)}`.slice(0, 200);
    const odd = (await createThing(t, ivy, home, { name, placeId: shelf })).id;
    const { text, json } = await raw({ kind: 'thing', id: odd });
    expect(json.name).toBe(name);
    expect(text.includes('\n')).toBe(false); // escaped, so the JSON stays on one line
    expect((json.name as string).length).toBe(200);
  });

  it('the_sample_sent_at_has_the_same_form_as_a_real_one', async () => {
    const real = (await raw({ kind: 'thing', id: drill })).json.sent_at as string;
    const sample = labelPayloadSample(PUBLIC_URL, PARAMS).sent_at;
    // Both are a UTC `toISOString()` with milliseconds, as the documentation's examples show.
    expect(sample).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(real).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(new Date(sample).toISOString()).toBe(sample);
  });

  it('sent_at_is_utc_iso', async () => {
    const { json } = await raw({ kind: 'thing', id: drill });
    expect(json.sent_at).toMatch(/Z$/);
    expect(new Date(json.sent_at as string).toISOString()).toBe(json.sent_at);
  });

  it('params_are_copied_not_shared', async () => {
    const params = { printer: 'a' };
    const { payload } = await raw({ kind: 'thing', id: drill }, ivy, 1, params);
    expect(payload.params).toEqual({ printer: 'a' });
    expect(payload.params).not.toBe(params);
  });
});

describe('label payload sample', () => {
  it('sample_has_the_real_shape_and_no_real_data', () => {
    const sample = labelPayloadSample(PUBLIC_URL, PARAMS) as LabelPayload;
    expect(LabelPayloadSchema.safeParse(sample).success).toBe(true);
    expect(sample.params).toEqual(PARAMS);
    expect(JSON.stringify(sample)).toContain('example.invalid');
  });

  it('only the sample says test: true, a real label says test: false', async () => {
    const real = (await raw({ kind: 'thing', id: drill })).json;
    expect(real.test).toBe(false);
    expect(labelPayloadSample(PUBLIC_URL, PARAMS).test).toBe(true);
  });

  it('sample_keys_equal_a_real_thing_payloads_keys', async () => {
    const real = (await raw({ kind: 'thing', id: drill })).json;
    const sample = JSON.parse(JSON.stringify(labelPayloadSample(PUBLIC_URL, PARAMS)));
    expect(keysOf(sample)).toEqual(keysOf(real));
    expect(keysOf(sample.details)).toEqual(keysOf(real.details));
  });
});
