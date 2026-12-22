import { newId } from '@kept/shared';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, join, type Person, peopleApp, person, type RecordedJob } from '../../test/people.js';
import { ownerClient } from '../../test/tenancy.js';
import { createLocation, createThing, eventsOf, type Loc, ok, own } from '../../test/things.js';
import { setTimeLimitsForTests } from '../codes/format-rule.js';
import { type Scope, withScope } from '../db/scope.js';
import { requirePlace } from '../places/view.js';
import { tokenAccessOf } from '../tokens/access.js';
import {
  ADD_COMPARTMENTS_PROBLEMS,
  addCompartments,
  addCompartmentsOffer,
  type ChangeLayoutBody,
  changeFurnitureLayout,
} from './furniture.js';
import { checkAllCodes } from './place-templates.js';

// Furniture's compartments after it is made (#238, 1.14.4): turning it (Renumber or Keep the
// codes), merging compartments and splitting them, each one undoable event whose undo puts
// everything back; old codes and labels keep resolving. Through the front door, in the web
// contract's shapes (apps/web/src/api/inventory/types.ts "furniture").
//
// The household: Ibrahim owns Home; Louis is a member there and Talia a viewer. Alfred has his own
// household and sees nothing of Ibrahim's.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let louis: Person;
let talia: Person;
let alfred: Person;
let home: Loc;
const sent: RecordedJob[] = [];

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db, { sent });
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  talia = await person(t, db, 'talia');
  alfred = await person(t, db, 'alfred');
  home = await createLocation(t, db, ibrahim, 'household', 'Home');
  await join(db, home.id, louis.userId, 'member');
  await join(db, home.id, talia.userId, 'viewer');
});

afterAll(async () => {
  await t.app.close();
});

type View = {
  id: string;
  name: string;
  furniture: {
    columns: number;
    rows: number;
    canTurn: boolean;
    layout: { orientation: string };
    compartments: {
      id: string;
      name: string;
      n: number;
      row: number;
      col: number;
      rows: number;
      cols: number;
      shortCode: string | null;
      code: string | null;
      things: number;
      places: number;
    }[];
  } | null;
};

const auditIds = (res: LightMyRequestResponse) =>
  String(res.headers['x-kept-audit-event'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const undo = (as: Person, eventId: string) =>
  call(t, `/api/v1/audit/${eventId}/undo`, { as, body: {} });

async function room(name: string): Promise<string> {
  return ok(
    await call(t, `/api/v1/locations/${home.id}/places`, {
      as: ibrahim,
      body: { name, kindKey: 'room' },
    }),
    201,
  ).id as string;
}

let serial = 0;
/** A cube shelf in a new room, coded `KX<nn>` with `{parent}-F{col:02}{row:02}`. */
async function shelf(builtin = 'cube_2x4', orientation = 'upright') {
  serial += 1;
  const code = `KX${String(serial).padStart(2, '0')}`;
  const res = await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
    as: ibrahim,
    body: {
      parentId: await room(`Room ${serial}`),
      template: { builtin },
      name: `Cube shelf ${serial}`,
      orientation,
      code,
      codePattern: '{parent}-F{col:02}{row:02}',
    },
  });
  const made = ok(res, 201) as unknown as {
    place: { id: string };
    compartments: { id: string; n: number; code: string }[];
  };
  return { id: made.place.id, code, cells: made.compartments };
}

const view = async (id: string) =>
  ok(await call(t, `/api/v1/places/${id}`, { as: ibrahim })) as unknown as View;

const furnitureOf = async (id: string) => {
  const f = (await view(id)).furniture;
  expect(f).not.toBeNull();
  return f as NonNullable<View['furniture']>;
};

const turn = (as: Person, id: string, body: Record<string, unknown>) =>
  call(t, `/api/v1/places/${id}/turn`, { as, body });
const merge = (as: Person, id: string, compartmentIds: string[]) =>
  call(t, `/api/v1/places/${id}/merge-compartments`, { as, body: { compartmentIds } });
const split = (as: Person, id: string, compartmentId: string) =>
  call(t, `/api/v1/places/${id}/split-compartment`, { as, body: { compartmentId } });

const codesOf = async (placeId: string) =>
  (
    await own<{ code: string }>(
      db,
      `SELECT code FROM public.legacy_codes WHERE place_id = $1 AND source = 'own' ORDER BY code`,
      [placeId],
    )
  ).map((r) => r.code);

/** What a scanned or typed code opens, as the scanner asks. */
const opens = async (as: Person, text: string) => {
  const r = ok(await call(t, '/api/v1/scan/resolve', { as, body: { text } }));
  return r.outcome === 'open' ? (r.target as { id: string }).id : String(r.outcome);
};

const label = async (placeId: string) =>
  ok(await call(t, `/api/v1/places/${placeId}/label`, { as: ibrahim, body: {} })).code as string;

const grid = (f: NonNullable<View['furniture']>) =>
  f.compartments
    .slice()
    .sort((a, b) => a.n - b.n)
    .map(
      (c) =>
        `${c.n}:${c.name}@${c.row},${c.col}${c.rows * c.cols > 1 ? `+${c.rows}x${c.cols}` : ''}`,
    );

describe('the furniture view', () => {
  it('shows its grid as it stands and its compartments in counting order', async () => {
    const s = await shelf('cube_2x4', 'side');
    const f = await furnitureOf(s.id);
    expect(f).toMatchObject({ columns: 4, rows: 2, canTurn: true });
    expect(f.layout.orientation).toBe('side');
    expect(grid(f).slice(0, 2)).toEqual(['1:Cube 1@1,1', '2:Cube 2@1,2']);
    expect(f.compartments[0]?.code).toBe(`${s.code}-F0101`);
    // Any other place has none.
    expect((await view(home.unplacedId)).furniture).toBeNull();
  });
});

describe('turning furniture', () => {
  // catalogue: POST /api/v1/places/:id/turn
  it('Keep the codes: moves each compartment with the unit, one undoable event', async () => {
    const s = await shelf();
    const was = grid(await furnitureOf(s.id));
    const res = await turn(ibrahim, s.id, { direction: 'right', renumber: false });
    const body = ok(res) as unknown as { place: View };
    const f = body.place.furniture as NonNullable<View['furniture']>;
    expect(f).toMatchObject({ columns: 4, rows: 2 });
    expect(f.layout.orientation).toBe('side');
    // Cube 1 was the top left upright; its top went right, so it is the top right now.
    const one = f.compartments.find((c) => c.name === 'Cube 1');
    expect(one).toMatchObject({ n: 1, row: 1, col: 4, code: `${s.code}-F0101` });
    expect(f.compartments.find((c) => c.name === 'Cube 7')).toMatchObject({ row: 1, col: 1 });
    const [eventId] = auditIds(res);
    const events = await eventsOf(db, home.id, s.id);
    const ev = events.find((e) => e.id === eventId);
    expect(ev?.action).toBe('place.turn');
    expect(ev?.undoable_until).not.toBeNull();
    expect(ev?.diff.turned?.after).toBe('right');

    ok(await undo(ibrahim, eventId as string));
    const back = await furnitureOf(s.id);
    expect(back).toMatchObject({ columns: 2, rows: 4 });
    expect(grid(back)).toEqual(was);
    expect(back.compartments.find((c) => c.name === 'Cube 1')).toMatchObject({ row: 1, col: 1 });
  });

  it('Renumber: numbers, names and codes each by where it now stands; old codes still open', async () => {
    const s = await shelf();
    const before = new Map(s.cells.map((c) => [c.n, c.id]));
    const shortC = await label(before.get(3) as string);
    const res = await turn(louis, s.id, { direction: 'right', renumber: true });
    const f = (ok(res) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    expect(grid(f)).toEqual([
      '1:Cube 1@1,1',
      '2:Cube 2@1,2',
      '3:Cube 3@1,3',
      '4:Cube 4@1,4',
      '5:Cube 5@2,1',
      '6:Cube 6@2,2',
      '7:Cube 7@2,3',
      '8:Cube 8@2,4',
    ]);
    // The old Cube 1 (top left upright) is the top right now, Cube 4.
    const wasOne = before.get(1) as string;
    expect(f.compartments.find((c) => c.id === wasOne)).toMatchObject({ n: 4, name: 'Cube 4' });
    expect(await codesOf(wasOne)).toEqual([`${s.code}-F0401`]);
    // An old code opens the compartment now in the place it named: F0102 is column 1, row 2.
    const nowAt = (n: number) => f.compartments.find((c) => c.n === n)?.id;
    expect(await opens(ibrahim, `${s.code}-F0102`)).toBe(nowAt(5));
    // F0103 named row 3, which a unit on its side hasn't: it opens the compartment now at its
    // number, 5.
    expect(await opens(ibrahim, `${s.code}-F0103`)).toBe(nowAt(5));
    expect(await opens(ibrahim, `${s.code}-F0204`)).toBe(nowAt(8));
    // The printed label stays on its compartment.
    expect(await opens(ibrahim, shortC)).toBe(before.get(3));

    // One Undo puts names, numbers and codes back.
    ok(await undo(louis, auditIds(res)[0] as string));
    const back = await furnitureOf(s.id);
    expect(back.compartments.find((c) => c.id === wasOne)).toMatchObject({
      n: 1,
      name: 'Cube 1',
      row: 1,
      col: 1,
    });
    expect(await codesOf(wasOne)).toEqual([`${s.code}-F0101`]);
    expect(await opens(ibrahim, `${s.code}-F0103`)).toBe(before.get(5));
  });

  it('refuses a new code something else here already has, changing nothing', async () => {
    const s = await shelf();
    const other = await room('Hall');
    ok(
      await call(t, `/api/v1/places/${other}/codes`, {
        as: ibrahim,
        body: { code: `${s.code}-F0401` },
      }),
      201,
    );
    const res = await turn(ibrahim, s.id, { direction: 'right', renumber: true });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().failed).toMatchObject({
      code: `${s.code}-F0401`,
      reason: 'taken',
    });
    expect((await furnitureOf(s.id)).layout.orientation).toBe('upright');
  });

  it('turns only a grid that isn’t square, and only for members and up', async () => {
    const square = await shelf('cube_2x2');
    expect(
      (await turn(ibrahim, square.id, { direction: 'left', renumber: false })).statusCode,
    ).toBe(409);
    const s = await shelf();
    expect((await turn(talia, s.id, { direction: 'left', renumber: false })).statusCode).toBe(403);
    expect((await turn(alfred, s.id, { direction: 'left', renumber: false })).statusCode).toBe(404);
    const plain = await room('Plain');
    expect((await turn(ibrahim, plain, { direction: 'left', renumber: false })).statusCode).toBe(
      409,
    );
  });

  it('won’t undo once a compartment changed since', async () => {
    const s = await shelf();
    const res = await turn(ibrahim, s.id, { direction: 'left', renumber: true });
    const f = await furnitureOf(s.id);
    const first = f.compartments[0] as { id: string };
    const place = ok(await call(t, `/api/v1/places/${first.id}`, { as: ibrahim }));
    ok(
      await call(t, `/api/v1/places/${first.id}`, {
        as: ibrahim,
        method: 'PATCH',
        body: { name: 'Cables' },
        headers: { 'if-match': String(place.rowVersion) },
      }),
    );
    const refused = await undo(ibrahim, auditIds(res)[0] as string);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().reason).toBe('changed_since');
  });
});

describe('merging and splitting compartments', () => {
  // catalogue: POST /api/v1/places/:id/merge-compartments
  it('merges into the top left one: its code, the others’ codes and labels, their things', async () => {
    const s = await shelf('cube_2x2');
    const [a, b, c] = s.cells.map((x) => x.id) as [string, string, string, string];
    const shortB = await label(b);
    const thing = await createThing(t, ibrahim, home, { name: 'Cables', placeId: b });
    const res = await merge(ibrahim, s.id, [b, a]);
    const f = (ok(res) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    expect(grid(f)).toEqual(['1:Cube 1@1,1+1x2', '3:Cube 3@2,1', '4:Cube 4@2,2']);
    expect(f.compartments[0]).toMatchObject({ id: a, code: `${s.code}-F0101`, things: 1 });
    // B is in the trash; its code and its printed label open the merged compartment.
    const [gone] = await own<{ deleted: boolean; cell: unknown }>(
      db,
      'SELECT deleted_at IS NOT NULL AS deleted, cell FROM public.places WHERE id = $1',
      [b],
    );
    expect(gone).toEqual({ deleted: true, cell: null });
    expect(await opens(ibrahim, `${s.code}-F0201`)).toBe(a);
    expect(await opens(ibrahim, shortB)).toBe(a);
    const [moved] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [thing.id],
    );
    expect(moved?.place_id).toBe(a);
    const thingEvents = await eventsOf(db, home.id, thing.id);
    expect(thingEvents.at(-1)?.action).toBe('thing.move');
    const ev = (await eventsOf(db, home.id, s.id)).find((e) => e.id === auditIds(res)[0]);
    expect(ev?.action).toBe('place.merge_compartments');

    // A merge of compartments that don't make a rectangle.
    expect((await merge(ibrahim, s.id, [a, c])).statusCode).toBe(400);

    // One Undo brings B back, with its code, its label and its things.
    ok(await undo(ibrahim, auditIds(res)[0] as string));
    expect(await opens(ibrahim, `${s.code}-F0201`)).toBe(b);
    expect(await opens(ibrahim, shortB)).toBe(b);
    const [home2] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [thing.id],
    );
    expect(home2?.place_id).toBe(b);
    expect(grid(await furnitureOf(s.id))).toEqual([
      '1:Cube 1@1,1',
      '2:Cube 2@1,2',
      '3:Cube 3@2,1',
      '4:Cube 4@2,2',
    ]);
    // B's short ID is its own primary again.
    const [primary] = await own<{ is_primary: boolean }>(
      db,
      'SELECT is_primary FROM public.short_ids WHERE code = $1',
      [shortB],
    );
    expect(primary?.is_primary).toBe(true);
  });

  // catalogue: POST /api/v1/places/:id/split-compartment
  it('splits a merged compartment back into its cells, each with its code', async () => {
    const s = await shelf('cube_2x2');
    const [a, b, c, d] = s.cells.map((x) => x.id) as [string, string, string, string];
    ok(await merge(ibrahim, s.id, [a, b, c, d]));
    expect(grid(await furnitureOf(s.id))).toEqual(['1:Cube 1@1,1+2x2']);
    const res = await split(louis, s.id, a);
    const f = (ok(res) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    expect(grid(f)).toEqual(['1:Cube 1@1,1', '2:Cube 2@1,2', '3:Cube 3@2,1', '4:Cube 4@2,2']);
    // The same places, out of the trash, with their codes.
    expect(f.compartments.map((x) => x.id)).toEqual([a, b, c, d]);
    expect(await codesOf(d)).toEqual([`${s.code}-F0202`]);
    expect(await opens(ibrahim, `${s.code}-F0202`)).toBe(d);
    const ev = (await eventsOf(db, home.id, s.id)).find((e) => e.id === auditIds(res)[0]);
    expect(ev?.action).toBe('place.split');

    // Its Undo merges them again.
    ok(await undo(louis, auditIds(res)[0] as string));
    expect(grid(await furnitureOf(s.id))).toEqual(['1:Cube 1@1,1+2x2']);
    expect(await opens(ibrahim, `${s.code}-F0202`)).toBe(a);
    // A single cell can't be split.
    const single = await shelf('cube_2x2');
    expect((await split(ibrahim, single.id, single.cells[0]?.id as string)).statusCode).toBe(409);
  });

  it('won’t undo a split once something was put in one of its pieces', async () => {
    const s = await shelf('cube_1x4');
    const [a, b] = s.cells.map((x) => x.id) as [string, string];
    ok(await merge(ibrahim, s.id, [a, b]));
    const res = await split(ibrahim, s.id, a);
    ok(res);
    // A thing put in the second piece: undoing would trash the piece around it.
    const vase = await createThing(t, ibrahim, home, { name: 'Vase', placeId: b });
    const refused = await undo(ibrahim, auditIds(res)[0] as string);
    expect(refused.statusCode, refused.body).toBe(409);
    const [piece] = await own<{ live: boolean }>(
      db,
      'SELECT deleted_at IS NULL AS live FROM public.places WHERE id = $1',
      [b],
    );
    expect(piece?.live).toBe(true);
    // Moved out again, the undo goes through.
    await own(db, 'UPDATE public.things SET place_id = $2 WHERE id = $1', [vase.id, s.id]);
    ok(await undo(ibrahim, auditIds(res)[0] as string));
    expect(grid(await furnitureOf(s.id))[0]).toBe('1:Cube 1@1,1+2x1');
  });

  it('makes a new place for a cell whose place was deleted for good', async () => {
    const s = await shelf('cube_1x4');
    const [a, b] = s.cells.map((x) => x.id) as [string, string];
    ok(await merge(ibrahim, s.id, [a, b]));
    const gone = await call(t, `/api/v1/places/${b}`, { as: ibrahim, method: 'DELETE' });
    expect(gone.statusCode, gone.body).toBe(204);
    const f = (ok(await split(ibrahim, s.id, a)) as unknown as { place: View }).place
      .furniture as NonNullable<View['furniture']>;
    const second = f.compartments.find((x) => x.n === 2);
    expect(second?.id).not.toBe(b);
    expect(second?.name).toBe('Cube 2');
    expect(second?.code).toBe(`${s.code}-F0102`);
  });

  it('splits when the place a label goes back to got a label of its own since (#425)', async () => {
    const s = await shelf('cube_2x2');
    const [a, b] = s.cells.map((x) => x.id) as [string, string];
    const shortB = await label(b);
    ok(await merge(ibrahim, s.id, [a, b]));
    // The trashed compartment came back as a plain place, got its own label and went back to the
    // trash: that label is its primary now, and the split brings back the one it had before too.
    ok(await call(t, `/api/v1/places/${b}/restore`, { as: ibrahim, body: {} }));
    const newer = await label(b);
    ok(await call(t, `/api/v1/places/${b}/trash`, { as: ibrahim, body: {} }));

    const res = await split(ibrahim, s.id, a);
    expect(res.statusCode).toBe(200);
    expect(await opens(ibrahim, shortB)).toBe(b);
    expect(await opens(ibrahim, newer)).toBe(b);
    const rows = await own<{ code: string; is_primary: boolean }>(
      db,
      'SELECT code, is_primary FROM public.short_ids WHERE place_id = $1',
      [b],
    );
    expect(rows.find((r) => r.code === newer)?.is_primary).toBe(true);
    expect(rows.find((r) => r.code === shortB)?.is_primary).toBe(false);
  });

  it('writes a history line for each child place a merge moves, and for its undo (#425)', async () => {
    const s = await shelf('cube_2x2');
    const [a, b] = s.cells.map((x) => x.id) as [string, string];
    const tray = ok(
      await call(t, `/api/v1/locations/${home.id}/places`, {
        as: ibrahim,
        body: { name: 'Tray', kindKey: 'zone', parentId: b },
      }),
      201,
    ).id as string;
    const res = await merge(ibrahim, s.id, [a, b]);
    ok(res);
    const moves = async () =>
      (await eventsOf(db, home.id, tray)).filter((e) => e.action === 'place.move');
    const [line] = await moves();
    expect(line?.diff.parent_id).toMatchObject({ before: b, after: a });
    // The merge's own Undo reverses it: the line isn't a second way to undo.
    expect(line?.undoable_until).toBeNull();

    ok(await undo(ibrahim, auditIds(res)[0] as string));
    const after = await moves();
    expect(after).toHaveLength(2);
    expect(after.at(-1)?.diff.parent_id).toMatchObject({ before: a, after: b });
  });

  it('turns a merged compartment with the unit', async () => {
    const s = await shelf();
    const [a, , c] = s.cells.map((x) => x.id) as [string, string, string];
    ok(await merge(ibrahim, s.id, [a, c]));
    const f = (
      ok(await turn(ibrahim, s.id, { direction: 'right', renumber: false })) as unknown as {
        place: View;
      }
    ).place.furniture as NonNullable<View['furniture']>;
    expect(f.compartments.find((x) => x.id === a)).toMatchObject({
      row: 1,
      col: 3,
      rows: 1,
      cols: 2,
    });
    // Split on its side gives the other cell back where it now stands.
    const back = (ok(await split(ibrahim, s.id, a)) as unknown as { place: View }).place
      .furniture as NonNullable<View['furniture']>;
    expect(back.compartments.find((x) => x.id === c)).toMatchObject({ row: 1, col: 4, rows: 1 });
  });
});

describe('the database door that moves compartment labels (0167)', () => {
  // kept.move_compartment_short_ids is SECURITY DEFINER: kept_app can't move a short ID itself
  // (0016). Called straight, as the app's login with someone's scope, it moves only labels of
  // one piece of furniture's own compartments, for someone who may write in its location.
  const door = async (as: Person, furniture: string, moves: unknown[]) => {
    const c = await db.pools.app.connect();
    try {
      await c.query('BEGIN');
      await c.query(
        "SELECT set_config('app.user_id', $1, true), set_config('app.mfa', 'true', true)",
        [as.userId],
      );
      const r = await c.query<{ n: number }>(
        'SELECT kept.move_compartment_short_ids($1, $2::jsonb) AS n',
        [furniture, JSON.stringify(moves)],
      );
      return r.rows[0]?.n;
    } catch (e) {
      return (e as { code?: string }).code;
    } finally {
      await c.query('ROLLBACK');
      c.release();
    }
  };

  it('moves its own compartments’ labels for a member, and nothing for anyone else', async () => {
    const a = await shelf();
    const b = await shelf();
    const fa = (await furnitureOf(a.id)).compartments.sort((x, y) => x.n - y.n);
    const fb = (await furnitureOf(b.id)).compartments.sort((x, y) => x.n - y.n);
    const [a1, a2] = fa;
    const [b1] = fb;
    if (!a1 || !a2 || !b1) throw new Error('a 2 × 4 shelf has compartments');
    // A compartment has a short ID once its label is printed.
    const codeA1 = await label(a1.id);
    const codeB1 = await label(b1.id);
    const mine = [{ code: codeA1, place_id: a2.id, is_primary: false }];

    expect(await door(louis, a.id, mine)).toBe(1);
    // A viewer, and someone from another household, are turned away.
    expect(await door(talia, a.id, mine)).toBe('42501');
    expect(await door(alfred, a.id, mine)).toBe('42501');
    // Another furniture's label, or a label sent to another furniture's compartment.
    expect(await door(louis, a.id, [{ code: codeB1, place_id: a2.id, is_primary: false }])).toBe(
      '42501',
    );
    expect(await door(louis, a.id, [{ code: codeA1, place_id: b1.id, is_primary: false }])).toBe(
      '42501',
    );
    // The furniture's own label isn't a compartment's.
    const own = await label(a.id);
    expect(await door(louis, a.id, [{ code: own, place_id: a2.id, is_primary: false }])).toBe(
      '42501',
    );
  });
});

describe('search after a change', () => {
  // A compartment's name and parent are in the things' place path (search, breadcrumbs): each
  // change, and its undo, queues the location's reindex, as a place rename or move does.
  const reindexed = () => {
    const n = sent.filter(
      (j) => j.name === 'reindex' && (j.data as { locationId?: string }).locationId === home.id,
    ).length;
    sent.length = 0;
    return n;
  };

  it('reindexes the location after a turn, a merge, a split and each undo', async () => {
    const s = await shelf();
    const cells = (await furnitureOf(s.id)).compartments.sort((a, b) => a.n - b.n);
    reindexed();
    const turned = await turn(ibrahim, s.id, { direction: 'right', renumber: true });
    ok(turned);
    expect(reindexed()).toBeGreaterThan(0);
    ok(await undo(ibrahim, auditIds(turned)[0] as string));
    expect(reindexed()).toBeGreaterThan(0);
    const [a, b] = cells;
    if (!a || !b) throw new Error('a 2 × 4 shelf has compartments');
    const merged = await merge(ibrahim, s.id, [a.id, b.id]);
    ok(merged);
    expect(reindexed()).toBeGreaterThan(0);
    ok(await split(ibrahim, s.id, a.id));
    expect(reindexed()).toBeGreaterThan(0);
  });
});

describe('the map and the labels', () => {
  it('draws the compartments in the furniture and names the one a thing is in', async () => {
    const s = await shelf('cube_2x2');
    const [, b] = s.cells.map((x) => x.id) as [string, string];
    const thing = await createThing(t, ibrahim, home, { name: 'Lamp bulbs', placeId: b });
    const map = ok(
      await call(t, `/api/v1/locations/${home.id}/map`, { as: ibrahim }),
    ) as unknown as {
      nodes: {
        id: string;
        grid: { columns: number; rows: number } | null;
        compartments: { id: string; n: number }[];
      }[];
      things: { id: string; parentId: string; compartmentId: string | null }[];
    };
    const node = map.nodes.find((n) => n.id === s.id);
    expect(node?.grid).toEqual({ columns: 2, rows: 2, kind: 'grid' });
    expect(node?.compartments.map((c) => c.n)).toEqual([1, 2, 3, 4]);
    expect(map.things.find((x) => x.id === thing.id)).toMatchObject({
      parentId: s.id,
      compartmentId: b,
    });
  });

  it('prints a renumbered compartment with its new name, and a merged one with its own code', async () => {
    const s = await shelf();
    const ids = s.cells.map((x) => x.id);
    const codes = await Promise.all(ids.map(label));
    ok(await turn(ibrahim, s.id, { direction: 'right', renumber: true }));
    const preview = ok(
      await call(t, '/api/v1/labels/batches', {
        as: ibrahim,
        body: {
          locationId: home.id,
          kind: 'places',
          placeIds: [ids[0]],
          stock: 'a4_24_70x37',
          dryRun: true,
        },
      }),
    ) as unknown as { labels: { code: string; name: string }[] };
    expect(preview.labels).toEqual([expect.objectContaining({ code: codes[0], name: 'Cube 4' })]);
    // Merged, the one at the top left prints its own code, not the label of the cell it took in.
    ok(await merge(ibrahim, s.id, [ids[1] as string, ids[0] as string]));
    const merged = ok(
      await call(t, '/api/v1/labels/batches', {
        as: ibrahim,
        body: {
          locationId: home.id,
          kind: 'places',
          placeIds: [ids[0]],
          stock: 'a4_24_70x37',
          dryRun: true,
        },
      }),
    ) as unknown as { labels: { code: string }[] };
    expect(merged.labels.map((l) => l.code)).toEqual([codes[0]]);
  });
});

describe('changing the layout', () => {
  // #436 (point 2): rows and columns, levels or drawers added or taken out, or the kind switched.
  const relayout = (as: Person, id: string, body: Record<string, unknown>) =>
    call(t, `/api/v1/places/${id}/change-layout`, { as, body });
  const kindOf = async (id: string) =>
    (
      await own<{ kind_key: string; live: boolean; cell: unknown }>(
        db,
        'SELECT kind_key, deleted_at IS NULL AS live, cell FROM public.places WHERE id = $1',
        [id],
      )
    )[0];

  // catalogue: POST /api/v1/places/:id/change-layout
  it('Keep the codes: a row at the bottom, new compartments numbered after the others, one Undo', async () => {
    const s = await shelf('cube_2x2');
    const was = grid(await furnitureOf(s.id));
    const res = await relayout(louis, s.id, {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [1, 2, null],
      cols: [1, 2],
      renumber: false,
    });
    const f = (ok(res) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    expect(f).toMatchObject({ columns: 2, rows: 3 });
    expect(grid(f)).toEqual([...was, '5:Cube 5@3,1', '6:Cube 6@3,2']);
    expect(f.compartments.find((c) => c.n === 1)?.code).toBe(`${s.code}-F0101`);
    expect(f.compartments.find((c) => c.n === 5)?.code).toBe(`${s.code}-F0103`);
    const fresh = f.compartments.find((c) => c.n === 5)?.id as string;
    expect((await kindOf(fresh))?.kind_key).toBe('cube');
    const [eventId] = auditIds(res);
    const ev = (await eventsOf(db, home.id, s.id)).find((e) => e.id === eventId);
    expect(ev?.action).toBe('place.change_layout');
    expect(ev?.undoable_until).not.toBeNull();
    expect(ev?.diff.layout_changed?.after).toEqual({ kind: 'grid', rows: 3, cols: 2 });
    expect(ev?.diff.renumbered?.after).toBe(false);

    ok(await undo(louis, eventId as string));
    const back = await furnitureOf(s.id);
    expect(back).toMatchObject({ columns: 2, rows: 2 });
    expect(grid(back)).toEqual(was);
    expect((await kindOf(fresh))?.live).toBe(false);
    expect(await opens(ibrahim, `${s.code}-F0103`)).not.toBe(fresh);
  });

  it('only the app’s route takes compartments out: no flag is refused, and a token always is', async () => {
    const s = await shelf('cube_2x2');
    const was = grid(await furnitureOf(s.id));
    const body: ChangeLayoutBody = {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [1],
      cols: [1, 2],
      renumber: false,
    };
    const direct = (scope: Scope, opts?: { allowRemoval?: boolean }) =>
      withScope(db.pools.app, scope, (tx, client) =>
        changeFurnitureLayout(
          { tx, client, scope, jobs: null, requestId: 'layout-direct' },
          s.id,
          body,
          opts,
        ),
      );
    const refused = {
      status: 400,
      hint: expect.stringMatching(
        /^Taking compartments out puts them in the Trash.*Cube 3 and Cube 4\.$/,
      ),
    };
    await expect(direct({ userId: ibrahim.userId, mfa: false })).rejects.toMatchObject(refused);
    // A write token for Home, seeded as the owner (making one needs https).
    const tokenId = newId();
    await own(
      db,
      `INSERT INTO public.api_tokens (id, user_id, kind, name, lookup, hash, scope)
       VALUES ($1, $2, 'personal', 'Layout', 'Lay01234', $3, 'write')`,
      [tokenId, ibrahim.userId, 'a'.repeat(64)],
    );
    await own(db, 'INSERT INTO public.token_locations (token_id, location_id) VALUES ($1, $2)', [
      tokenId,
      home.id,
    ]);
    await expect(
      direct({ userId: ibrahim.userId, mfa: false, tokenId }, { allowRemoval: true }),
    ).rejects.toMatchObject(refused);
    expect(grid(await furnitureOf(s.id))).toEqual(was);
    expect(
      (await eventsOf(db, home.id, s.id)).some((e) => e.action === 'place.change_layout'),
    ).toBe(false);
  });

  it('contentsTo naming the furniture itself is the default, not a refusal', async () => {
    const s = await shelf('cube_2x2');
    const [, , c] = s.cells.map((x) => x.id) as [string, string, string];
    const vase = await createThing(t, ibrahim, home, { name: 'Vase', placeId: c });
    ok(
      await relayout(ibrahim, s.id, {
        from: { columns: 2, rows: 2 },
        kind: 'grid',
        rows: [1],
        cols: [1, 2],
        renumber: false,
        contentsTo: s.id,
      }),
    );
    const [thing] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [vase.id],
    );
    expect(thing?.place_id).toBe(s.id);
  });

  it('takes a row out: what is in it goes to the furniture, each with its own line; its codes are freed', async () => {
    const s = await shelf('cube_2x2');
    const [, , c, d] = s.cells.map((x) => x.id) as [string, string, string, string];
    const shortC = await label(c);
    const vase = await createThing(t, ibrahim, home, { name: 'Vase', placeId: c });
    const tray = ok(
      await call(t, `/api/v1/locations/${home.id}/places`, {
        as: ibrahim,
        body: { name: 'Tray', kindKey: 'zone', parentId: d },
      }),
      201,
    ).id as string;
    const before = await furnitureOf(s.id);
    expect(before.compartments.find((x) => x.id === d)).toMatchObject({ things: 0, places: 1 });
    const res = await relayout(ibrahim, s.id, {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [1],
      cols: [1, 2],
      renumber: false,
    });
    const f = (ok(res) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    expect(grid(f)).toEqual(['1:Cube 1@1,1', '2:Cube 2@1,2']);
    // In the trash, the cell cleared; its codes free, its label still its own.
    expect(await kindOf(c)).toMatchObject({ live: false, cell: null });
    expect(await codesOf(c)).toEqual([]);
    const [held] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.short_ids WHERE code = $1',
      [shortC],
    );
    expect(held?.place_id).toBe(c);
    const [thing] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [vase.id],
    );
    expect(thing?.place_id).toBe(s.id);
    expect((await eventsOf(db, home.id, vase.id)).at(-1)?.action).toBe('thing.move');
    const moves = (await eventsOf(db, home.id, tray)).filter((e) => e.action === 'place.move');
    expect(moves.at(-1)?.diff.parent_id).toMatchObject({ before: d, after: s.id });
    const ev = (await eventsOf(db, home.id, s.id)).find((e) => e.id === auditIds(res)[0]);
    expect(ev?.diff.removed?.after).toEqual([c, d].sort());
    expect(ev?.diff.freed_codes?.after).toEqual({
      [c]: [`${s.code}-F0102`],
      [d]: [`${s.code}-F0202`],
    });
    // The code is free for something else at once.
    const hall = await room('Hall');
    ok(
      await call(t, `/api/v1/places/${hall}/codes`, {
        as: ibrahim,
        body: { code: `${s.code}-F0102` },
      }),
      201,
    );
    // So the Undo is refused whole: a freed code is used elsewhere.
    const refused = await undo(ibrahim, auditIds(res)[0] as string);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(await kindOf(d)).toMatchObject({ live: false });
  });

  it('sends what is in the compartments taken out to one that stays', async () => {
    const s = await shelf('cube_1x4');
    const [a, , , d] = s.cells.map((x) => x.id) as [string, string, string, string];
    const cup = await createThing(t, ibrahim, home, { name: 'Cup', placeId: d });
    const res = await relayout(ibrahim, s.id, {
      from: { columns: 1, rows: 4 },
      kind: 'grid',
      rows: [1, 2, 3],
      cols: [1],
      renumber: false,
      contentsTo: a,
    });
    ok(res);
    const [thing] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [cup.id],
    );
    expect(thing?.place_id).toBe(a);
    // Undo puts the compartment back, its code and the cup in it.
    ok(await undo(ibrahim, auditIds(res)[0] as string));
    const [back] = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [cup.id],
    );
    expect(back?.place_id).toBe(d);
    expect(await codesOf(d)).toEqual([`${s.code}-F0104`]);
    expect(await kindOf(d)).toMatchObject({ live: true, cell: { row: 4, col: 1 } });
  });

  it('Renumber: a row at the top, each numbered, named and coded by where it now stands', async () => {
    const s = await shelf('cube_2x2');
    const [a] = s.cells.map((x) => x.id) as [string];
    const res = await relayout(ibrahim, s.id, {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [null, 1, 2],
      cols: [1, 2],
      renumber: true,
    });
    const f = (ok(res) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    expect(f.compartments.find((x) => x.id === a)).toMatchObject({
      n: 3,
      name: 'Cube 3',
      row: 2,
      code: `${s.code}-F0102`,
    });
    expect(f.compartments.find((x) => x.n === 1)?.code).toBe(`${s.code}-F0101`);
    ok(await undo(ibrahim, auditIds(res)[0] as string));
    expect(await codesOf(a)).toEqual([`${s.code}-F0101`]);
  });

  it('Renumber refuses a code something else here has, changing nothing', async () => {
    const s = await shelf('cube_2x2');
    const hall = await room('Hall');
    ok(
      await call(t, `/api/v1/places/${hall}/codes`, {
        as: ibrahim,
        body: { code: `${s.code}-F0103` },
      }),
      201,
    );
    const res = await relayout(ibrahim, s.id, {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [null, 1, 2],
      cols: [1, 2],
      renumber: true,
    });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().failed).toMatchObject({ code: `${s.code}-F0103`, reason: 'taken' });
    expect((await furnitureOf(s.id)).rows).toBe(2);
    // Keep the codes gives the new compartment none instead.
    const kept = await relayout(ibrahim, s.id, {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [1, 2, null],
      cols: [1, 2],
      renumber: false,
    });
    const f = (ok(kept) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    expect(f.compartments.find((x) => x.n === 5)?.code).toBeNull();
    expect(f.compartments.find((x) => x.n === 6)?.code).toBe(`${s.code}-F0203`);
  });

  it('switches cubes to drawers: one column, each a drawer, its name following; Undo puts them back', async () => {
    const s = await shelf('cube_1x4');
    const [a, b] = s.cells.map((x) => x.id) as [string, string];
    const place = ok(await call(t, `/api/v1/places/${b}`, { as: ibrahim }));
    ok(
      await call(t, `/api/v1/places/${b}`, {
        as: ibrahim,
        method: 'PATCH',
        body: { name: 'Socks' },
        headers: { 'if-match': String(place.rowVersion) },
      }),
    );
    const res = await relayout(ibrahim, s.id, {
      from: { columns: 1, rows: 4 },
      kind: 'drawers',
      rows: [1, 2, 3, 4, null],
      cols: [1],
      renumber: false,
      compartmentName: 'Drawer {n}',
    });
    const f = (ok(res) as unknown as { place: View & { furniture: { layout: unknown } } }).place
      .furniture as NonNullable<View['furniture']> & { layout: unknown };
    expect(f.layout).toEqual({ kind: 'drawers', count: 5, orientation: 'upright' });
    expect(grid(f)).toEqual([
      '1:Drawer 1@1,1',
      '2:Socks@2,1',
      '3:Drawer 3@3,1',
      '4:Drawer 4@4,1',
      '5:Drawer 5@5,1',
    ]);
    expect((await kindOf(a))?.kind_key).toBe('drawer');
    expect((await kindOf(f.compartments[4]?.id as string))?.kind_key).toBe('drawer');
    ok(await undo(ibrahim, auditIds(res)[0] as string));
    expect((await kindOf(a))?.kind_key).toBe('cube');
    const back = await furnitureOf(s.id);
    expect(grid(back)[0]).toBe('1:Cube 1@1,1');
    expect((back as unknown as { layout: { kind: string } }).layout.kind).toBe('grid');
  });

  it('Undo of a move leaves a place with compartments of its own out of the grid, so a later Change layout still works', async () => {
    // The maintainer's reproduction (#759): the place that took compartments while it was out of
    // the furniture comes back to a cell of the grid it is no compartment of any more.
    const s = await shelf('cube_1x4');
    const drawer = s.cells[1]?.id as string;
    const away = await room('Moved to');
    const place = ok(await call(t, `/api/v1/places/${drawer}`, { as: ibrahim }));
    const moved = await call(t, `/api/v1/places/${drawer}`, {
      as: ibrahim,
      method: 'PATCH',
      body: { parentId: away },
      headers: { 'if-match': String(place.rowVersion) },
    });
    ok(moved);
    ok(
      await call(t, `/api/v1/places/${drawer}/add-compartments`, {
        as: ibrahim,
        body: { template: { builtin: 'cube_2x2' } },
      }),
    );
    ok(await undo(ibrahim, auditIds(moved)[0] as string));
    const cut = await relayout(ibrahim, s.id, {
      from: { columns: 1, rows: 4 },
      kind: 'grid',
      rows: [1, 3, 4],
      cols: [1],
      renumber: false,
    });
    ok(cut);
    // The next Change layout must not find the compartments short of the grid (409).
    const again = await relayout(ibrahim, s.id, {
      from: { columns: 1, rows: 3 },
      kind: 'grid',
      rows: [1, 2, 3, null],
      cols: [1],
      renumber: false,
    });
    expect(again.statusCode, again.body).toBe(200);
    // The place came back as a plain place inside the furniture: live, no cell, its own layout kept.
    expect(await kindOf(drawer)).toMatchObject({ live: true, cell: null });
    const [own2] = await own<{ layout: unknown }>(
      db,
      'SELECT layout FROM public.places WHERE id = $1',
      [drawer],
    );
    expect(own2?.layout).not.toBeNull();
  });

  /** The compartment, in the trash, restored, given compartments of its own and trashed again. */
  async function regrown(id: string): Promise<void> {
    ok(await call(t, `/api/v1/places/${id}/restore`, { as: ibrahim, body: {} }));
    ok(
      await call(t, `/api/v1/places/${id}/add-compartments`, {
        as: ibrahim,
        body: { template: { builtin: 'cube_2x2' } },
      }),
    );
    ok(await call(t, `/api/v1/places/${id}/trash`, { as: ibrahim, body: {} }));
  }

  it('Undo brings back a compartment that took compartments of its own as a plain place', async () => {
    const s = await shelf('cube_1x4');
    const second = s.cells[1]?.id as string;
    const cut = await relayout(ibrahim, s.id, {
      from: { columns: 1, rows: 4 },
      kind: 'grid',
      rows: [1, 3, 4],
      cols: [1],
      renumber: false,
    });
    ok(cut);
    await regrown(second);
    const undone = await undo(ibrahim, auditIds(cut)[0] as string);
    ok(undone);
    expect(await kindOf(second)).toMatchObject({ live: true, cell: null });
    // The undo's own event says what it left.
    const [event] = await own<{
      diff: { furniture: { after: { places: Record<string, unknown> } } };
    }>(db, `SELECT diff FROM public.audit_events WHERE undo_of = $1`, [auditIds(cut)[0]]);
    expect(event?.diff.furniture.after.places[second]).toMatchObject({ live: true, cell: null });
    expect(
      (
        await relayout(ibrahim, s.id, {
          from: { columns: 1, rows: 4 },
          kind: 'grid',
          rows: [1, 2, 3, 4, null],
          cols: [1],
          renumber: false,
        })
      ).statusCode,
    ).toBe(200);
  });

  it('Split makes a new compartment where the old one took compartments of its own', async () => {
    const s = await shelf('cube_1x4');
    const [first, second] = s.cells.map((c) => c.id) as [string, string];
    ok(await merge(ibrahim, s.id, [first, second]));
    await regrown(second);
    ok(await split(ibrahim, s.id, first));
    expect(await kindOf(second)).toMatchObject({ live: false });
    const now = await furnitureOf(s.id);
    expect(now.compartments).toHaveLength(4);
    expect(now.compartments.map((c) => c.id)).not.toContain(second);
  });

  it('refuses what it can’t do, and who can’t', async () => {
    const s = await shelf('cube_2x2');
    const body = {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [1, 2, null],
      cols: [1, 2],
      renumber: false,
    };
    // The grid as the caller saw it isn't the grid now.
    const stale = await relayout(ibrahim, s.id, { ...body, from: { columns: 2, rows: 3 } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().hint).toMatch(/changed meanwhile/i);
    expect((await relayout(ibrahim, s.id, { ...body, rows: [2, 1] })).statusCode).toBe(400);
    const nothing = await relayout(ibrahim, s.id, { ...body, rows: [1, 2] });
    expect(nothing.statusCode).toBe(400);
    expect(nothing.json().hint).toMatch(/nothing to change/i);
    expect(
      (await relayout(ibrahim, s.id, { ...body, kind: 'drawers', rows: [1, 2] })).statusCode,
    ).toBe(400);
    const [a, , c] = s.cells.map((x) => x.id) as [string, string, string];
    expect((await relayout(ibrahim, s.id, { ...body, rows: [1], contentsTo: c })).statusCode).toBe(
      400,
    );
    ok(await merge(ibrahim, s.id, [a, c]));
    const cut = await relayout(ibrahim, s.id, { ...body, rows: [1] });
    expect(cut.statusCode).toBe(400);
    expect(cut.json().hint).toMatch(/Split Cube 1 first/);
    expect((await relayout(talia, s.id, body)).statusCode).toBe(403);
    expect((await relayout(alfred, s.id, body)).statusCode).toBe(404);
    const plain = await room('Plain');
    expect((await relayout(ibrahim, plain, body)).statusCode).toBe(409);
  });

  it('won’t undo once a new compartment holds something, or one taken out came back', async () => {
    const s = await shelf('cube_1x4');
    const res = await relayout(ibrahim, s.id, {
      from: { columns: 1, rows: 4 },
      kind: 'grid',
      rows: [1, 2, 3, 4, null],
      cols: [1],
      renumber: false,
    });
    const f = (ok(res) as unknown as { place: View }).place.furniture as NonNullable<
      View['furniture']
    >;
    const fifth = f.compartments.find((x) => x.n === 5)?.id as string;
    const lamp = await createThing(t, ibrahim, home, { name: 'Lamp', placeId: fifth });
    const refused = await undo(ibrahim, auditIds(res)[0] as string);
    expect(refused.statusCode).toBe(409);
    await own(db, 'UPDATE public.things SET place_id = $2 WHERE id = $1', [lamp.id, s.id]);

    const t2 = await shelf('cube_1x4');
    const last = t2.cells[3]?.id as string;
    const out = await relayout(ibrahim, t2.id, {
      from: { columns: 1, rows: 4 },
      kind: 'grid',
      rows: [1, 2, 3],
      cols: [1],
      renumber: false,
    });
    ok(out);
    ok(await call(t, `/api/v1/places/${last}/restore`, { as: ibrahim, body: {} }));
    const again = await undo(ibrahim, auditIds(out)[0] as string);
    expect(again.statusCode).toBe(409);
    expect(again.json().reason).toBe('changed_since');
  });

  it('reindexes the location after the change and its undo', async () => {
    const s = await shelf('cube_2x2');
    sent.length = 0;
    const res = await relayout(ibrahim, s.id, {
      from: { columns: 2, rows: 2 },
      kind: 'grid',
      rows: [1, 2],
      cols: [1, 2, null],
      renumber: true,
    });
    ok(res);
    const reindexed = () =>
      sent.filter(
        (j) => j.name === 'reindex' && (j.data as { locationId?: string }).locationId === home.id,
      ).length;
    expect(reindexed()).toBeGreaterThan(0);
    sent.length = 0;
    ok(await undo(ibrahim, auditIds(res)[0] as string));
    expect(reindexed()).toBeGreaterThan(0);
  });
});

// Characterization (#436): the sentences a bad `from-template` body gets back. They pin what
// `createFromTemplate` says before and after its compartment planning moved into
// `planCompartments` (compartment-plan.ts).
describe('from-template: the 400 sentences', () => {
  const make = async (body: Record<string, unknown>) =>
    call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: { template: { builtin: 'cube_2x4' }, name: 'Sentence shelf', ...body },
    });
  const refused = (res: LightMyRequestResponse, hint: string) => {
    expect(res.statusCode).toBe(400);
    expect(res.json().hint).toBe(hint);
  };

  it('refuses a count on a grid', async () => {
    refused(await make({ count: 3 }), 'Check body.count: only levels and drawers take a count.');
  });

  it('refuses lying on its side for a square grid', async () => {
    refused(
      await make({ template: { builtin: 'cube_2x2' }, orientation: 'side' }),
      'Check body.orientation: only a grid that isn’t square can lie on its side.',
    );
  });

  it('refuses {parent} in the code pattern without a code', async () => {
    refused(
      await make({ codePattern: '{parent}-F{n}' }),
      'Give the furniture its own code: the compartments’ codes start with it.',
    );
  });

  it('refuses {parent} in the name pattern without a code', async () => {
    refused(
      await make({ compartmentName: 'Cube {parent} {n}' }),
      'Give the furniture its own code: the compartments’ names use it.',
    );
  });

  it('refuses a compartment name over 120 characters', async () => {
    refused(
      await make({ name: 'Y'.repeat(118), compartmentName: 'Cube {n} {parent_name}' }),
      'Check body.compartmentName: each name is 1 to 120 characters.',
    );
  });
});

describe('adding compartments: which places can take them', () => {
  const UNPLACED =
    'The Unplaced area can’t take compartments: it is where things wait for a place.';
  const FLOOR =
    'A floor can’t take compartments: add a room or a piece of furniture to it instead.';
  const ROOM = 'A room can’t take compartments: if this is furniture, change its kind first.';
  const RACK = 'This place is a rack: it has units, not compartments.';
  const FURNITURE = 'This place already has compartments: change its layout instead.';
  const COMPARTMENT =
    'A compartment can’t have compartments of its own: add them to the furniture or to a place inside it.';
  const HOLDS = 'This place holds compartments of another piece of furniture: move them out first.';

  /** What the server decides for a place, asked directly (the view reduces it to null). */
  const offerFor = (id: string) =>
    withScope(db.pools.app, { userId: ibrahim.userId, mfa: false }, async (_tx, client) =>
      addCompartmentsOffer(client, await requirePlace(client, id)),
    );

  type Offer = { addCompartments: { parentCode: string | null } | null };
  const offerOf = async (id: string, as: Person = ibrahim) =>
    (ok(await call(t, `/api/v1/places/${id}`, { as })) as unknown as Offer).addCompartments;

  const plain = async (name: string, kindKey = 'closet') =>
    ok(
      await call(t, `/api/v1/locations/${home.id}/places`, {
        as: ibrahim,
        body: { name, kindKey },
      }),
      201,
    ).id as string;

  const give = (placeId: string, code: string) =>
    own(
      db,
      `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
       VALUES ($1, 'own', '', $2, $3)`,
      [home.id, code, placeId],
    );

  it('offers a plain place, with its first own code as {parent}', async () => {
    const coded = await plain('Coded closet');
    await give(coded, 'ZB-2');
    await give(coded, 'ZA-1');
    expect(await offerOf(coded)).toEqual({ parentCode: 'ZA-1' });
    expect(await offerOf(await plain('Bare closet'))).toEqual({ parentCode: null });
  });

  it('does not offer furniture, a rack, a compartment, a floor, a room or Unplaced', async () => {
    const furniture = await shelf();
    const rack = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: ibrahim,
        body: { template: { builtin: 'rack_19_wall_12' }, name: 'Rack', parentId: await room('R') },
      }),
      201,
    ).place as unknown as { id: string };
    const floor = await plain('Upper floor', 'floor');
    const study = await plain('Study', 'room');
    const compartment = furniture.cells[0]?.id as string;
    expect(await offerOf(furniture.id)).toBeNull();
    expect(await offerOf(rack.id)).toBeNull();
    expect(await offerOf(compartment)).toBeNull();
    expect(await offerOf(floor)).toBeNull();
    expect(await offerOf(study)).toBeNull();
    expect(await offerOf(home.unplacedId)).toBeNull();
    expect(await offerFor(home.unplacedId)).toEqual({
      ok: false,
      problem: UNPLACED,
      key: 'unplaced',
    });
    expect(await offerFor(floor)).toEqual({ ok: false, problem: FLOOR, key: 'floor' });
    expect(await offerFor(study)).toEqual({ ok: false, problem: ROOM, key: 'room' });
    expect(await offerFor(rack.id)).toEqual({ ok: false, problem: RACK, key: 'rack' });
    expect(await offerFor(furniture.id)).toEqual({
      ok: false,
      problem: FURNITURE,
      key: 'furniture',
    });
    expect(await offerFor(compartment)).toEqual({
      ok: false,
      problem: COMPARTMENT,
      key: 'compartment',
    });
    expect(ADD_COMPARTMENTS_PROBLEMS.rack).toBe(RACK);
  });

  it('a place with a cell whose parent has no layout is still a plain place', async () => {
    const furniture = await shelf();
    const restored = ok(
      await call(t, `/api/v1/locations/${home.id}/places`, {
        as: ibrahim,
        body: { name: 'Restored compartment', kindKey: 'zone', parentId: await room('Plain room') },
      }),
      201,
    ).id as string;
    await own(
      db,
      `UPDATE public.places SET cell = (SELECT cell FROM public.places WHERE id = $1)
        WHERE id = $2`,
      [furniture.cells[0]?.id, restored],
    );
    expect(await offerOf(restored)).toEqual({ parentCode: null });
  });

  it('does not offer a place that holds a compartment of another piece of furniture', async () => {
    const furniture = await shelf();
    const host = await plain('Host closet');
    // An old row (moved in before #756, when a Move kept the cell) keeps its cell, which would
    // overlap the new grid; the SQL stands in for that Move.
    await own(db, 'UPDATE public.places SET parent_id = $1 WHERE id = $2', [
      host,
      furniture.cells[0]?.id,
    ]);
    expect(await offerOf(host)).toBeNull();
    expect(await offerFor(host)).toEqual({ ok: false, problem: HOLDS, key: 'holds_compartments' });
    // One in the trash doesn't count: it isn't there.
    const other = await plain('Other host closet');
    await own(db, 'UPDATE public.places SET parent_id = $1, deleted_at = now() WHERE id = $2', [
      other,
      furniture.cells[1]?.id,
    ]);
    expect(await offerOf(other)).toEqual({ parentCode: null });
  });

  it('goes by the kind, not by where it stands: a room made another kind is offered it', async () => {
    const id = await plain('Cupboard by the door', 'room');
    const top = await own<{ parent_id: string | null }>(
      db,
      'SELECT parent_id FROM public.places WHERE id = $1',
      [id],
    );
    expect(top[0]?.parent_id).toBeNull();
    expect(await offerOf(id)).toBeNull();
    await own(db, "UPDATE public.places SET kind_key = 'closet' WHERE id = $1", [id]);
    // Still at the top of its location, where the map draws it as a room.
    expect(await offerOf(id)).toEqual({ parentCode: null });
  });

  it('says the place already has compartments when someone added them since it was read', async () => {
    const id = await plain('Closet two people have open');
    await withScope(db.pools.app, { userId: ibrahim.userId, mfa: false }, async (_tx, client) => {
      const read = await requirePlace(client, id);
      expect(read.layout).toBeNull();
      // Another request, committed between the read and the check.
      ok(
        await call(t, `/api/v1/places/${id}/add-compartments`, {
          as: louis,
          body: { template: { builtin: 'cube_2x4' } },
        }),
      );
      expect(await addCompartmentsOffer(client, read)).toMatchObject({
        ok: false,
        problem: FURNITURE,
        key: 'furniture',
      });
    });
  });

  it('a viewer sees the same offer', async () => {
    const id = await plain('Viewed closet');
    expect(await offerOf(id, talia)).toEqual({ parentCode: null });
    expect(await offerOf((await shelf()).id, talia)).toBeNull();
  });
});

describe('adding compartments to a plain place (#436)', () => {
  let garage: Loc;
  let restoreLimits: () => void;
  beforeAll(async () => {
    garage = await createLocation(t, db, ibrahim, 'household', 'Garage');
    restoreLimits = setTimeLimitsForTests({ vet: 5_000, check: 5_000 });
  });
  afterAll(() => restoreLimits());

  const add = (as: Person, id: string, body: Record<string, unknown>) =>
    call(t, `/api/v1/places/${id}/add-compartments`, { as, body });
  const CUBES = { template: { builtin: 'cube_2x4' } };

  const plain = async (name: string, kindKey = 'closet', loc: Loc = home, parentId?: string) =>
    ok(
      await call(t, `/api/v1/locations/${loc.id}/places`, {
        as: ibrahim,
        body: { name, kindKey, ...(parentId ? { parentId } : {}) },
      }),
      201,
    ).id as string;
  const give = (placeId: string, code: string, loc: Loc = home) =>
    own(
      db,
      `INSERT INTO public.legacy_codes (location_id, source, source_collection, code, place_id)
       VALUES ($1, 'own', '', $2, $3)`,
      [loc.id, code, placeId],
    );
  const row = async (id: string) =>
    (
      await own<{
        kind_key: string;
        name: string;
        layout: Record<string, unknown> | null;
        child_order: string;
      }>(db, 'SELECT kind_key, name, layout, child_order FROM public.places WHERE id = $1', [id])
    )[0] as {
      kind_key: string;
      name: string;
      layout: Record<string, unknown> | null;
      child_order: string;
    };
  const children = (id: string) =>
    own<{ id: string; name: string; sort: number; cell: unknown; kind_key: string; live: boolean }>(
      db,
      `SELECT id, name, sort, cell, kind_key, deleted_at IS NULL AS live FROM public.places
        WHERE parent_id = $1 ORDER BY sort, name`,
      [id],
    );
  /** What a refusal must leave alone: the location's places and codes, and the place's layout. */
  const stateOf = async (loc: Loc, id: string) => ({
    places: await own(
      db,
      'SELECT id, parent_id, sort FROM public.places WHERE location_id = $1 ORDER BY id',
      [loc.id],
    ),
    codes: await own(
      db,
      'SELECT code, place_id FROM public.legacy_codes WHERE location_id = $1 ORDER BY code',
      [loc.id],
    ),
    layout: (await row(id)).layout,
  });
  const owner = async (body: Record<string, unknown>, loc: Loc = home) =>
    ok(
      await call(t, `/api/v1/accounts/${loc.accountId}/place-templates`, {
        as: ibrahim,
        body: { kindKey: 'furniture', locationIds: [loc.id], ...body },
      }),
      201,
    ).id as string;
  const setRule = async (
    loc: Loc,
    rule: { pattern: string; message: string; example: string } | null,
  ) => {
    const current = ok(await call(t, `/api/v1/locations/${loc.id}/own-codes`, { as: ibrahim }));
    ok(
      await call(t, `/api/v1/locations/${loc.id}/own-codes`, {
        as: ibrahim,
        method: 'PUT',
        body: { numbering: { enabled: false, prefix: '', pad: 4 }, rule },
        headers: { 'if-match': String(current.rowVersion) },
      }),
    );
  };

  it('adds a cube grid to a plain place: it keeps its name, kind, codes and contents', async () => {
    const id = await plain('Cupboard', 'shelf');
    await give(id, 'CB1');
    const thing = await createThing(t, ibrahim, home, { name: 'Torch', placeId: id });
    const res = await add(ibrahim, id, CUBES);
    const body = ok(res) as unknown as { place: View & { kindKey: string } };
    expect(body.place.furniture).toMatchObject({ columns: 2, rows: 4 });
    expect(body.place.furniture?.compartments.map((c) => c.name).sort()).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Cube ${n}`).sort(),
    );
    expect(body.place.kindKey).toBe('shelf');
    expect(body.place.name).toBe('Cupboard');
    expect((await children(id)).every((c) => c.kind_key === 'cube' && c.live)).toBe(true);
    const held = await own<{ place_id: string }>(
      db,
      'SELECT place_id FROM public.things WHERE id = $1',
      [thing.id],
    );
    expect(held[0]?.place_id).toBe(id);
    expect(await codesOf(id)).toEqual(['CB1']);
  });

  it('leaves places that were already inside, and does not adopt them', async () => {
    const id = await plain('Cupboard with a box');
    const old = await plain('Old box', 'room', home, id);
    const body = ok(await add(ibrahim, id, CUBES)) as unknown as {
      place: View & { counts: { places: number } };
    };
    const kept = (await children(id)).find((c) => c.id === old);
    expect(kept).toMatchObject({ cell: null, live: true });
    expect(body.place.furniture?.compartments.map((c) => c.id)).not.toContain(old);
    expect(body.place.counts.places).toBe(9);
  });

  // catalogue: POST /api/v1/places/:id/add-compartments
  it('makes one place.add_compartments event, undoable, naming the template', async () => {
    const id = await plain('Audited cupboard');
    const res = await add(louis, id, CUBES);
    ok(res);
    const [eventId] = auditIds(res);
    expect(eventId).toBeTruthy();
    const events = (await eventsOf(db, home.id, id)).filter(
      (e) => e.action === 'place.add_compartments',
    );
    expect(events).toHaveLength(1);
    const ev = events[0];
    expect(ev?.id).toBe(eventId);
    expect(ev?.undoable_until).not.toBeNull();
    const furniture = ev?.diff.furniture as unknown as {
      before: { places: Record<string, unknown> };
      after: { places: Record<string, unknown> };
    };
    expect(Object.keys(furniture.before.places)).toEqual([]);
    expect(Object.keys(furniture.after.places)).toHaveLength(8);
    expect(ev?.diff.template?.after).toBe('cube_2x4');
    expect(ev?.diff.compartment_codes?.after).toEqual([]);
    expect(ev?.diff.own_codes).toBeUndefined();
  });

  it('uses the account’s own template and stores its id in the layout', async () => {
    const id = await plain('Wide cupboard');
    await give(id, 'WC1');
    const template = await owner({
      name: 'Wide cube shelf',
      layout: { kind: 'grid', across: 3, up: 2 },
      compartmentKindKey: 'cube',
      compartmentName: 'Fach {n}',
      codePattern: '{parent}-F{col:02}{row:02}',
    });
    const body = ok(await add(ibrahim, id, { template: { id: template } })) as unknown as {
      place: View;
    };
    expect(body.place.furniture?.compartments.map((c) => c.name).sort()).toEqual(
      [1, 2, 3, 4, 5, 6].map((n) => `Fach ${n}`),
    );
    expect((await row(id)).layout).toMatchObject({ templateId: template, kind: 'grid' });
    expect(body.place.furniture?.compartments.map((c) => c.code)).toContain('WC1-F0302');
    expect(await codesOf(id)).toEqual(['WC1']);
  });

  it('refuses with the offer’s sentence: 409 for furniture, a rack, a compartment, a floor, a room and Unplaced', async () => {
    const furniture = await shelf();
    const rack = ok(
      await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
        as: ibrahim,
        body: {
          template: { builtin: 'rack_19_wall_12' },
          name: 'Rack',
          parentId: await room('RR'),
        },
      }),
      201,
    ).place as unknown as { id: string };
    const floor = await plain('Top floor', 'floor');
    const den = await plain('Den', 'room');
    const cases: [string, string, string][] = [
      ['furniture', furniture.id, ADD_COMPARTMENTS_PROBLEMS.furniture],
      ['rack', rack.id, ADD_COMPARTMENTS_PROBLEMS.rack],
      ['compartment', furniture.cells[0]?.id as string, ADD_COMPARTMENTS_PROBLEMS.compartment],
      ['floor', floor, ADD_COMPARTMENTS_PROBLEMS.floor],
      ['room', den, ADD_COMPARTMENTS_PROBLEMS.room],
      ['unplaced', home.unplacedId, ADD_COMPARTMENTS_PROBLEMS.unplaced],
    ];
    for (const [what, id, sentence] of cases) {
      const was = await stateOf(home, id);
      const res = await add(ibrahim, id, CUBES);
      expect(res.statusCode, what).toBe(409);
      expect((res.json() as { hint: string }).hint, what).toBe(sentence);
      // #759: the same, as a key the web puts in the person's language.
      expect((res.json() as { problem: string }).problem, what).toBe(what);
      expect(await stateOf(home, id), what).toEqual(was);
    }
  });

  it('refuses a place that holds a compartment of another piece of furniture, and writes nothing', async () => {
    const furniture = await shelf();
    const host = await plain('Phantom host');
    await own(db, 'UPDATE public.places SET parent_id = $1 WHERE id = $2', [
      host,
      furniture.cells[0]?.id,
    ]);
    const was = await stateOf(home, host);
    const res = await add(ibrahim, host, CUBES);
    expect(res.statusCode).toBe(409);
    expect((res.json() as { hint: string }).hint).toBe(ADD_COMPARTMENTS_PROBLEMS.holdsCompartments);
    expect((res.json() as { problem: string }).problem).toBe('holds_compartments');
    expect(ADD_COMPARTMENTS_PROBLEMS.holdsCompartments).toBe(
      'This place holds compartments of another piece of furniture: move them out first.',
    );
    expect(await stateOf(home, host)).toEqual(was);
  });

  it('clears the cell of an old trashed compartment under the place, so it is no hole in the new grid', async () => {
    const old = await shelf();
    const host = await plain('Old trash host');
    const cell = (
      await own<{ cell: unknown }>(db, 'SELECT cell FROM public.places WHERE id = $1', [
        old.cells[7]?.id,
      ])
    )[0]?.cell;
    // An old row: a compartment trashed after a Move or merge left its cell behind (before #756).
    await own(db, 'UPDATE public.places SET parent_id = $1, deleted_at = now() WHERE id = $2', [
      host,
      old.cells[7]?.id,
    ]);
    expect(cell).not.toBeNull();
    ok(await add(ibrahim, host, { template: { builtin: 'cube_2x2' } }));
    const f = await furnitureOf(host);
    expect((f as { trashed?: unknown }).trashed).toEqual([]);
    const [gone] = await own<{ cell: unknown }>(
      db,
      'SELECT cell FROM public.places WHERE id = $1',
      [old.cells[7]?.id],
    );
    expect(gone?.cell).toBeNull();
    // Adding a row with "Keep the codes": the new numbers go on from the grid's own.
    ok(
      await call(t, `/api/v1/places/${host}/change-layout`, {
        as: ibrahim,
        body: {
          from: { columns: 2, rows: 2 },
          kind: 'grid',
          rows: [1, 2, null],
          cols: [1, 2],
          renumber: false,
        },
      }),
    );
    expect((await furnitureOf(host)).compartments.map((x) => x.n).sort((x, y) => x - y)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });

  it('refuses a rack template: built-in and the account’s own', async () => {
    const id = await plain('Not a rack');
    const builtin = await add(ibrahim, id, { template: { builtin: 'rack_19_wall_12' } });
    expect(builtin.statusCode).toBe(400);
    expect((builtin.json() as { hint: string }).hint).toBe(
      'Check body.template: there is no such built-in template.',
    );
    const rack = await owner({
      name: 'Own rack',
      layout: { kind: 'rack', units: 24, width: 19, numbering: 'top', mount: 'floor' },
    });
    const own1 = await add(ibrahim, id, { template: { id: rack } });
    expect(own1.statusCode).toBe(400);
    expect((own1.json() as { hint: string }).hint).toBe(
      'Check body.template: racks have units, not compartments.',
    );
    expect((await row(id)).layout).toBeNull();
  });

  it('refuses units, numbering, name, code, id and parentId in the body', async () => {
    const id = await plain('Strict cupboard');
    for (const extra of [
      { units: 12 },
      { numbering: 'top' },
      { name: 'Other' },
      { code: 'X1' },
      { id: newId() },
      { parentId: home.unplacedId },
    ]) {
      const res = await add(ibrahim, id, { ...CUBES, ...extra });
      expect(res.statusCode, JSON.stringify(extra)).toBe(400);
    }
    expect((await row(id)).layout).toBeNull();
  });

  it('refuses side on a square grid, count on a grid, and a name over 120 characters', async () => {
    const id = await plain('Y'.repeat(118));
    const hint = async (body: Record<string, unknown>) => {
      const res = await add(ibrahim, id, body);
      expect(res.statusCode).toBe(400);
      return (res.json() as { hint: string }).hint;
    };
    expect(await hint({ template: { builtin: 'cube_2x2' }, orientation: 'side' })).toBe(
      'Check body.orientation: only a grid that isn’t square can lie on its side.',
    );
    expect(await hint({ ...CUBES, count: 3 })).toBe(
      'Check body.count: only levels and drawers take a count.',
    );
    expect(await hint({ ...CUBES, compartmentName: 'Cube {n} {parent_name}' })).toBe(
      'Check body.compartmentName: each name is 1 to 120 characters.',
    );
    expect((await row(id)).layout).toBeNull();
  });

  it('refuses a template whose compartment kind is not a kind of this account', async () => {
    const id = await plain('Cupboard for a gone kind');
    ok(
      await call(t, `/api/v1/accounts/${home.accountId}/place-kinds`, {
        as: ibrahim,
        body: { key: 'pigeonhole', name: 'Pigeonhole', icon: 'lucide:grid-2x2' },
      }),
      201,
    );
    const template = await owner({
      name: 'Pigeonholes',
      layout: { kind: 'grid', across: 2, up: 2 },
      compartmentKindKey: 'pigeonhole',
      compartmentName: 'Hole {n}',
    });
    await own(
      db,
      `UPDATE public.place_kinds SET archived_at = now()
        WHERE key = 'pigeonhole' AND owner_account_id = $1`,
      [home.accountId],
    );
    const res = await add(ibrahim, id, { template: { id: template } });
    expect(res.statusCode, res.body).toBe(400);
    expect((res.json() as { hint: string }).hint).toBe(
      'Check body.kindKey: there is no place kind "pigeonhole".',
    );
    expect((await row(id)).layout).toBeNull();
    expect(await children(id)).toEqual([]);
  });

  it('refuses a template that is not shared with this location', async () => {
    const id = await plain('Home cupboard');
    const elsewhere = await owner(
      {
        name: 'Garage only',
        layout: { kind: 'grid', across: 2, up: 2 },
        compartmentKindKey: 'cube',
        compartmentName: 'Cube {n}',
      },
      garage,
    );
    expect((await add(ibrahim, id, { template: { id: elsewhere } })).statusCode).toBe(404);
    expect((await row(id)).layout).toBeNull();
  });

  it('members and up only; a viewer gets 403, another household 404, a trashed place 404', async () => {
    const id = await plain('Guarded cupboard');
    expect((await add(talia, id, CUBES)).statusCode).toBe(403);
    expect((await add(alfred, id, CUBES)).statusCode).toBe(404);
    const trashed = await plain('Trashed cupboard');
    await own(
      db,
      'UPDATE public.places SET deleted_at = now(), trash_batch_id = $2 WHERE id = $1',
      [trashed, newId()],
    );
    expect((await add(ibrahim, trashed, CUBES)).statusCode).toBe(404);
    expect((await row(id)).layout).toBeNull();
    expect((await add(louis, id, CUBES)).statusCode).toBe(200);
  });

  describe('tokens', () => {
    // Over HTTP a token never reaches the route: it isn't listed in tokens/access.ts, as turn and
    // change-layout aren't. The service is held to the same line on its own (the pattern of
    // "changing the layout"): a token's scope reaches `addCompartments` directly, and RLS decides.
    const seed = async (scope: 'read' | 'write', locations: Loc[]) => {
      const tokenId = newId();
      await own(
        db,
        `INSERT INTO public.api_tokens (id, user_id, kind, name, lookup, hash, scope)
         VALUES ($1, $2, 'personal', 'Compartments', $3, $4, $5)`,
        [tokenId, ibrahim.userId, tokenId.slice(-8), 'b'.repeat(64), scope],
      );
      for (const loc of locations) {
        await own(
          db,
          'INSERT INTO public.token_locations (token_id, location_id) VALUES ($1, $2)',
          [tokenId, loc.id],
        );
      }
      return { userId: ibrahim.userId, mfa: false, tokenId } satisfies Scope;
    };
    const direct = (scope: Scope, id: string) =>
      withScope(db.pools.app, scope, (tx, client) =>
        addCompartments(
          { tx, client, scope, jobs: null, requestId: 'add-compartments-direct' },
          id,
          { template: { builtin: 'cube_2x4' } },
        ),
      );

    it('a token without write scope is refused: the route is closed to tokens, whatever the scope', () => {
      expect(tokenAccessOf('POST', '/api/v1/places/:id/add-compartments')).toBe('none');
      expect(tokenAccessOf('POST', '/api/v1/places/:id/turn')).toBe('none');
    });

    it('a token limited to location A against a place in location B is 404', async () => {
      const inHome = await plain('Cupboard in Home');
      const scope = await seed('write', [garage]);
      await expect(direct(scope, inHome)).rejects.toMatchObject({ status: 404 });
      expect((await row(inHome)).layout).toBeNull();
    });

    it('a read-only token is refused: 404, as turn answers it', async () => {
      const id = await plain('Cupboard for a reader');
      const scope = await seed('read', [home]);
      await expect(direct(scope, id)).rejects.toMatchObject({ status: 404 });
      expect((await row(id)).layout).toBeNull();
      expect(
        (await eventsOf(db, home.id, id)).some((e) => e.action === 'place.add_compartments'),
      ).toBe(false);
    });
  });

  it('reindexes the location', async () => {
    const id = await plain('Searchable cupboard');
    sent.length = 0;
    ok(await add(ibrahim, id, CUBES));
    expect(
      sent.filter(
        (j) => j.name === 'reindex' && (j.data as { locationId?: string }).locationId === home.id,
      ).length,
    ).toBeGreaterThan(0);
  });

  it('{parent} is the place’s first own code; the compartments get codes from it', async () => {
    const id = await plain('Coded cupboard');
    await give(id, 'CB2');
    const body = ok(
      await add(ibrahim, id, { ...CUBES, codePattern: '{parent}-F{col:02}{row:02}' }),
    ) as unknown as { place: View };
    const f = body.place.furniture as NonNullable<View['furniture']>;
    const codes = f.compartments.map((c) => c.code).sort();
    expect(codes).toEqual([1, 2, 3, 4].flatMap((r) => [1, 2].map((c) => `CB2-F0${c}0${r}`)).sort());
    expect(codes[0]).toBe('CB2-F0101');
    expect(codes.at(-1)).toBe('CB2-F0204');
    for (const c of f.compartments) expect(await opens(ibrahim, c.code as string)).toBe(c.id);
  });

  it('refuses {parent} for a place without an own code, writing nothing', async () => {
    const id = await plain('Bare cupboard');
    const was = await stateOf(home, id);
    const res = await add(ibrahim, id, { ...CUBES, codePattern: '{parent}-F{col:02}{row:02}' });
    expect(res.statusCode).toBe(400);
    expect((res.json() as { hint: string }).hint).toBe(
      'Give the furniture its own code: the compartments’ codes start with it.',
    );
    expect(await stateOf(home, id)).toEqual(was);
    expect((await row(id)).layout).toBeNull();
  });

  it('with several own codes the first by order is used, and a later Turn finds it again', async () => {
    const id = await plain('Two-code cupboard');
    await give(id, 'YB-2');
    await give(id, 'YA-1');
    const added = ok(
      await add(ibrahim, id, { ...CUBES, codePattern: '{parent}-F{col:02}{row:02}' }),
    ) as unknown as { place: View };
    expect(added.place.furniture?.compartments.every((c) => c.code?.startsWith('YA-1-F'))).toBe(
      true,
    );
    const turned = ok(
      await turn(ibrahim, id, { direction: 'right', renumber: true }),
    ) as unknown as {
      place: View;
    };
    const f = turned.place.furniture as NonNullable<View['furniture']>;
    expect(f.layout.orientation).toBe('side');
    expect(f.compartments.every((c) => c.code?.startsWith('YA-1-F'))).toBe(true);
  });

  it('refuses a code something else here has, naming it, and writes nothing', async () => {
    const taken = await plain('Holder of a code');
    await give(taken, 'TK-F0102');
    const id = await plain('Cupboard in conflict');
    await give(id, 'TK');
    const was = await stateOf(home, id);
    const res = await add(ibrahim, id, { ...CUBES, codePattern: '{parent}-F{col:02}{row:02}' });
    expect(res.statusCode).toBe(409);
    expect((res.json() as { failed: unknown }).failed).toEqual({
      code: 'TK-F0102',
      reason: 'taken',
    });
    expect(await stateOf(home, id)).toEqual(was);
    expect(await children(id)).toEqual([]);
    expect(await codesOf(id)).toEqual(['TK']);
    expect((await row(id)).layout).toBeNull();
  });

  it('refuses a code the location’s format rule refuses', async () => {
    const id = await plain('Ruled cupboard', 'closet', garage);
    await give(id, 'GA1', garage);
    await setRule(garage, {
      pattern: 'GA\\d(-F01\\d{2})?',
      message: 'Codes are GA, a digit, then -F01 and two digits.',
      example: 'GA1-F0102',
    });
    try {
      const was = await stateOf(garage, id);
      const res = await add(ibrahim, id, { ...CUBES, codePattern: '{parent}-F{col:02}{row:02}' });
      expect(res.statusCode, res.body).toBe(400);
      expect((res.json() as { failed: unknown }).failed).toEqual({
        code: 'GA1-F0201',
        reason: 'rule',
      });
      expect(await stateOf(garage, id)).toEqual(was);
    } finally {
      await setRule(garage, null);
    }
  });

  it('names two equal codes as the same check does for from-template: 400 duplicate', async () => {
    // No pattern within the limits makes two equal codes (a brute-force over every grid up to
    // 100 compartments and every {n}/{row}/{col} concatenation found none), so the check the
    // route runs is asked directly: the second of two equal codes is named, nothing is written.
    const id = await plain('Duplicate cupboard');
    const was = await stateOf(home, id);
    await expect(
      withScope(db.pools.app, { userId: ibrahim.userId, mfa: false }, (_tx, client) =>
        checkAllCodes(client, home.id, ['DUP-1', 'DUP-2', 'DUP-1']),
      ),
    ).rejects.toMatchObject({
      status: 400,
      extra: { failed: { code: 'DUP-1', reason: 'duplicate' } },
    });
    expect(await stateOf(home, id)).toEqual(was);
  });

  describe('a rename between the checks and the lock', () => {
    // The call reads the place, checks the body, then waits for the tree's lock. A rename
    // committed while it waits must count: `{parent_name}` and the 120-character limit use the
    // name under the lock. Deterministic: this test holds the lock itself, starts the call,
    // waits until the call is queued behind it (pg_locks), renames, and releases.
    const renameWhileWaiting = async (id: string, name: string, body: Record<string, unknown>) => {
      const holder = await ownerClient(db);
      try {
        await holder.query('BEGIN');
        await holder.query(
          `SELECT pg_advisory_xact_lock(hashtext('kept.places'), hashtext($1::text))`,
          [home.id],
        );
        const pending = add(ibrahim, id, body);
        for (let i = 0; i < 200; i++) {
          // This database, this very key (two int4 keys: classid, objid, objsubid 2), waiting.
          const { rows } = await holder.query(
            `SELECT 1 FROM pg_locks
              WHERE locktype = 'advisory' AND NOT granted AND objsubid = 2
                AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
                AND classid = hashtext('kept.places')::oid
                AND objid = hashtext($1::text)::oid`,
            [home.id],
          );
          if (rows.length > 0) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        await holder.query('UPDATE public.places SET name = $2 WHERE id = $1', [id, name]);
        await holder.query('COMMIT');
        return await pending;
      } finally {
        await holder.end();
      }
    };

    it('names the compartments after the name under the lock', async () => {
      const id = await plain('Before the rename');
      const res = await renameWhileWaiting(id, 'After the rename', {
        template: { builtin: 'cube_2x2' },
        compartmentName: 'Cube {n} of {parent_name}',
      });
      const body = ok(res) as unknown as { place: View };
      expect(body.place.furniture?.compartments.map((c) => c.name).sort()).toEqual(
        [1, 2, 3, 4].map((n) => `Cube ${n} of After the rename`),
      );
    });

    it('holds a name that became too long to the 120-character limit', async () => {
      const id = await plain('Short');
      const res = await renameWhileWaiting(id, 'Y'.repeat(118), {
        template: { builtin: 'cube_2x2' },
        compartmentName: 'Cube {n} {parent_name}',
      });
      expect(res.statusCode, res.body).toBe(400);
      expect((res.json() as { hint: string }).hint).toBe(
        'Check body.compartmentName: each name is 1 to 120 characters.',
      );
      expect((await row(id)).layout).toBeNull();
      expect(await children(id)).toEqual([]);
    });
  });

  describe('where the compartments go in the order', () => {
    const withChildren = async (order: 'custom' | 'name') => {
      const id = await plain(`Cupboard ${order}`);
      const a = await plain('Alpha', 'room', home, id);
      const b = await plain('Beta', 'room', home, id);
      const c = await plain('Gamma', 'room', home, id);
      const d = await plain('Trashed', 'room', home, id);
      await own(db, 'UPDATE public.places SET child_order = $2 WHERE id = $1', [id, order]);
      for (const [place, sort] of [
        [a, 0],
        [b, 1],
        [c, 7],
      ] as const) {
        await own(db, 'UPDATE public.places SET sort = $2 WHERE id = $1', [place, sort]);
      }
      await own(
        db,
        'UPDATE public.places SET sort = 40, deleted_at = now(), trash_batch_id = $2 WHERE id = $1',
        [d, newId()],
      );
      return id;
    };
    const cellSorts = async (id: string) =>
      (await children(id)).filter((c) => c.cell !== null).map((c) => c.sort);

    it('puts the compartments after the last live child in Custom order', async () => {
      const id = await withChildren('custom');
      ok(await add(ibrahim, id, CUBES));
      expect(await cellSorts(id)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
      expect((await row(id)).child_order).toBe('custom');
    });

    it('leaves A to Z alone', async () => {
      const id = await withChildren('name');
      ok(await add(ibrahim, id, CUBES));
      expect(await cellSorts(id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect((await row(id)).child_order).toBe('name');
    });

    it('the grid follows the cell, not the list order', async () => {
      const id = await withChildren('custom');
      const body = ok(await add(ibrahim, id, CUBES)) as unknown as { place: View };
      const fresh = await shelf('cube_2x4');
      expect(grid(body.place.furniture as NonNullable<View['furniture']>)).toEqual(
        grid(await furnitureOf(fresh.id)),
      );
    });
  });

  it('two calls at once: one wins, the other gets 409 “already has compartments”', async () => {
    const id = await plain('Contested cupboard');
    const [one, two] = await Promise.all([add(ibrahim, id, CUBES), add(louis, id, CUBES)]);
    expect([one.statusCode, two.statusCode].sort()).toEqual([200, 409]);
    const lost = one.statusCode === 409 ? one : two;
    expect((lost.json() as { hint: string }).hint).toBe(ADD_COMPARTMENTS_PROBLEMS.furniture);
    expect((await children(id)).filter((c) => c.cell !== null)).toHaveLength(8);
  });

  describe('undoing added compartments', () => {
    let seq = 0;
    const next = () => {
      seq += 1;
      return seq;
    };
    const undoIt = (as: Person, eventId: string) =>
      call(t, `/api/v1/audit/${eventId}/undo`, { as, body: {} });
    /** A plain cupboard with the cube grid added: its id, its compartments, the add event. */
    const added = async (name: string) => {
      const id = await plain(name, 'shelf');
      await give(id, `UC${next()}`);
      const res = await add(ibrahim, id, { ...CUBES, codePattern: '{parent}-F{col:02}{row:02}' });
      ok(res);
      const cells = (await children(id)).filter((c) => c.cell !== null).map((c) => c.id);
      return { id, cells, event: auditIds(res)[0] as string, code: (await codesOf(id))[0] };
    };
    /** 409, changed_since, and exactly this first field; the furniture is as it was. */
    const refusedAt = async (as: Person, a: Awaited<ReturnType<typeof added>>, field: string) => {
      const was = { kids: await children(a.id), layout: (await row(a.id)).layout };
      const res = await undoIt(as, a.event);
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ reason: 'changed_since', field });
      // Nothing was written: the compartments and the layout are as the refusal found them.
      expect(await children(a.id)).toEqual(was.kids);
      expect((await row(a.id)).layout).toEqual(was.layout);
      expect(was.layout).not.toBeNull();
    };
    const nameOf = (id: string, name: string) =>
      own(db, 'UPDATE public.places SET name = $2 WHERE id = $1', [id, name]);
    const compartmentsOf = async (id: string) => (await children(id)).filter((c) => c.live);
    const firstTwo = (a: { cells: string[] }) => [a.cells[0] as string, a.cells[1] as string];

    it('trashes the compartments, frees their codes and clears the layout; the place, its codes and its contents stay', async () => {
      const a = await added('Undo cupboard');
      const thing = await createThing(t, ibrahim, home, { name: 'Torch', placeId: a.id });
      const codesBefore = await codesOf(a.id);
      const withCodes = await own<{ code: string; place_id: string }>(
        db,
        `SELECT code, place_id FROM public.legacy_codes
          WHERE place_id = ANY ($1::uuid[]) AND source = 'own'`,
        [a.cells],
      );
      ok(await undoIt(ibrahim, a.event));
      const body = ok(await call(t, `/api/v1/places/${a.id}`, { as: ibrahim })) as unknown as View;
      expect(body.furniture).toBeNull();
      const [direct] = await own<{ is_null: boolean }>(
        db,
        'SELECT layout IS NULL AS is_null FROM public.places WHERE id = $1',
        [a.id],
      );
      expect(direct?.is_null).toBe(true);
      const kids = await children(a.id);
      expect(kids).toHaveLength(8);
      expect(kids.every((c) => !c.live)).toBe(true);
      const trashed = await own<{ deleted_at: Date | null; cell: unknown; batch: string | null }>(
        db,
        `SELECT deleted_at, cell, trash_batch_id AS batch FROM public.places
          WHERE id = ANY ($1::uuid[])`,
        [a.cells],
      );
      expect(trashed.every((r) => r.deleted_at !== null && r.cell === null)).toBe(true);
      expect(new Set(trashed.map((r) => r.batch)).size).toBe(1);
      expect(await codesOf(a.id)).toEqual(codesBefore);
      const [held] = await own<{ place_id: string }>(
        db,
        'SELECT place_id FROM public.things WHERE id = $1',
        [thing.id],
      );
      expect(held?.place_id).toBe(a.id);
      // Their codes are free: the same codes can be given to something else at once.
      expect(withCodes.length).toBeGreaterThan(0);
      const hall = await plain('Hall for the codes');
      for (const r of withCodes) await give(hall, r.code);
      expect(await codesOf(hall)).toEqual(withCodes.map((r) => r.code).sort());
    });

    it('after Undo the place is offered Add compartments again, and adding works a second time', async () => {
      const a = await added('Twice cupboard');
      ok(await undoIt(ibrahim, a.event));
      const offered = ok(await call(t, `/api/v1/places/${a.id}`, { as: ibrahim })) as unknown as {
        addCompartments: { parentCode: string | null } | null;
      };
      expect(offered.addCompartments).not.toBeNull();
      const again = ok(await add(ibrahim, a.id, CUBES)) as unknown as { place: View };
      expect(again.place.furniture).toMatchObject({ columns: 2, rows: 4 });
      expect((await compartmentsOf(a.id)).filter((c) => c.cell !== null)).toHaveLength(8);
    });

    it('refuses once a compartment holds a thing (contents)', async () => {
      const a = await added('Thing cupboard');
      await createThing(t, ibrahim, home, { name: 'Cup', placeId: a.cells[0] as string });
      await refusedAt(ibrahim, a, 'contents');
    });

    it('refuses once a compartment holds a place (contents)', async () => {
      const a = await added('Place cupboard');
      await plain('Inner box', 'room', home, a.cells[0] as string);
      await refusedAt(ibrahim, a, 'contents');
    });

    it('refuses once a compartment was renamed (compartments)', async () => {
      const a = await added('Renamed cupboard');
      await nameOf(a.cells[0] as string, 'Cables');
      await refusedAt(ibrahim, a, 'compartments');
    });

    it('refuses once a compartment got a code (codes)', async () => {
      const a = await added('Coded cupboard');
      await give(a.cells[0] as string, `UCX${next()}`);
      await refusedAt(ibrahim, a, 'codes');
    });

    it('refuses once a compartment got a label (labels)', async () => {
      const a = await added('Labelled cupboard');
      ok(await call(t, `/api/v1/places/${a.cells[0]}/label`, { as: ibrahim, body: {} }));
      await refusedAt(ibrahim, a, 'labels');
    });

    it('refuses once the furniture was turned (layout)', async () => {
      const a = await added('Turned cupboard');
      ok(
        await call(t, `/api/v1/places/${a.id}/turn`, {
          as: ibrahim,
          body: { direction: 'right', renumber: false },
        }),
      );
      await refusedAt(ibrahim, a, 'layout');
    });

    it('refuses once the furniture was turned and turned back (layout)', async () => {
      const a = await added('Turned back cupboard');
      for (const direction of ['right', 'left']) {
        ok(
          await call(t, `/api/v1/places/${a.id}/turn`, {
            as: ibrahim,
            body: { direction, renumber: false },
          }),
        );
      }
      await refusedAt(ibrahim, a, 'layout');
    });

    it('refuses once the layout was changed and changed back (layout)', async () => {
      const a = await added('Relaid back cupboard');
      const relay = (from: { columns: number; rows: number }, rows: (number | null)[]) =>
        call(t, `/api/v1/places/${a.id}/change-layout`, {
          as: ibrahim,
          body: { from, kind: 'grid', rows, cols: [1, 2], renumber: false },
        });
      ok(await relay({ columns: 2, rows: 4 }, [1, 2, 3, 4, null]));
      ok(await relay({ columns: 2, rows: 5 }, [1, 2, 3, 4]));
      await refusedAt(ibrahim, a, 'layout');
    });

    it('refuses once compartments were merged (layout)', async () => {
      const a = await added('Merged cupboard');
      ok(
        await call(t, `/api/v1/places/${a.id}/merge-compartments`, {
          as: ibrahim,
          body: { compartmentIds: firstTwo(a) },
        }),
      );
      await refusedAt(ibrahim, a, 'layout');
    });

    it('refuses once a merged compartment was split (layout)', async () => {
      const a = await added('Split cupboard');
      ok(
        await call(t, `/api/v1/places/${a.id}/merge-compartments`, {
          as: ibrahim,
          body: { compartmentIds: firstTwo(a) },
        }),
      );
      const big = (await furnitureOf(a.id)).compartments.find((c) => c.rows * c.cols > 1);
      ok(
        await call(t, `/api/v1/places/${a.id}/split-compartment`, {
          as: ibrahim,
          body: { compartmentId: big?.id },
        }),
      );
      await refusedAt(ibrahim, a, 'layout');
    });

    it('refuses after a layout change (layout)', async () => {
      const a = await added('Relaid cupboard');
      ok(
        await call(t, `/api/v1/places/${a.id}/change-layout`, {
          as: ibrahim,
          body: {
            from: { columns: 2, rows: 4 },
            kind: 'grid',
            rows: [1, 2, 3, 4, null],
            cols: [1, 2],
            renumber: false,
          },
        }),
      );
      await refusedAt(ibrahim, a, 'layout');
    });

    it('refuses once the siblings were reordered (compartments)', async () => {
      const a = await added('Reordered cupboard');
      await own(db, `UPDATE public.places SET child_order = 'custom' WHERE id = $1`, [a.id]);
      ok(
        await call(t, `/api/v1/places/${a.id}/reorder`, {
          as: ibrahim,
          body: { placeId: a.cells[0], direction: 'down' },
        }),
      );
      await refusedAt(ibrahim, a, 'compartments');
    });

    it('refuses after “Label everything here” (labels)', async () => {
      const a = await added('Label-all cupboard');
      // The labels screen's run for everything unprinted under the place gives each compartment
      // its short ID and audits `place.label` on it.
      ok(
        await call(t, '/api/v1/labels/batches', {
          as: ibrahim,
          body: {
            stock: 'a4_24_70x37',
            locationId: home.id,
            kind: 'places',
            unprinted: { placeId: a.id },
          },
        }),
        201,
      );
      const labelled = await own(
        db,
        `SELECT 1 FROM public.audit_events
          WHERE action = 'place.label' AND entity_id = ANY ($1::uuid[])`,
        [a.cells],
      );
      expect(labelled.length).toBeGreaterThan(0);
      await refusedAt(ibrahim, a, 'labels');
    });

    it('does not refuse after the place itself was renamed', async () => {
      const a = await added('Renamed place');
      await nameOf(a.id, 'Renamed place, again');
      ok(await undoIt(ibrahim, a.event));
    });

    it('does not refuse after the place was moved to another parent', async () => {
      const a = await added('Moved place');
      const elsewhere = await plain('Elsewhere', 'room');
      await own(db, 'UPDATE public.places SET parent_id = $2 WHERE id = $1', [a.id, elsewhere]);
      ok(await undoIt(ibrahim, a.event));
    });

    it('a later audit event on a new compartment refuses', async () => {
      const a = await added('Icon cupboard');
      const target = a.cells[2] as string;
      const place = ok(await call(t, `/api/v1/places/${target}`, { as: ibrahim }));
      ok(
        await call(t, `/api/v1/places/${target}`, {
          as: ibrahim,
          method: 'PATCH',
          body: { icon: 'lucide:package' },
          headers: { 'if-match': String(place.rowVersion) },
        }),
      );
      await refusedAt(ibrahim, a, 'compartments');
    });

    it('refuses a viewer, and anyone once the 7 days are over', async () => {
      const a = await added('Guarded undo');
      expect((await undoIt(talia, a.event)).statusCode).toBe(403);
      await own(
        db,
        `UPDATE public.audit_events SET undoable_until = now() - interval '1 minute' WHERE id = $1`,
        [a.event],
      );
      const late = await undoIt(ibrahim, a.event);
      expect(late.statusCode).toBe(409);
      expect(late.json()).toMatchObject({ reason: 'expired' });
    });

    it('reindexes the location after adding and after the undo', async () => {
      const id = await plain('Indexed cupboard');
      sent.length = 0;
      const res = await add(ibrahim, id, CUBES);
      ok(res);
      const reindexed = () =>
        sent.filter(
          (j) => j.name === 'reindex' && (j.data as { locationId?: string }).locationId === home.id,
        ).length;
      expect(reindexed()).toBeGreaterThan(0);
      sent.length = 0;
      ok(await undoIt(ibrahim, auditIds(res)[0] as string));
      expect(reindexed()).toBeGreaterThan(0);
    });
  });
});
