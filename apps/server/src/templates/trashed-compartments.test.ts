import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { call, type Person, peopleApp, person } from '../../test/people.js';
import { createLocation, eventsOf, type Loc, ok, own } from '../../test/things.js';

// A compartment put in the trash on its own keeps its cell, so a Restore or an Undo puts it back
// in its grid (#436). Meanwhile its cell is a hole: a layout change or a turn moves it with its
// row and column (or with the unit), and the undo of that change puts it back; when its row or
// column goes it has no cell any more and comes back as a plain place. Whatever left a cell
// outside the grid or under another compartment, a Restore or an Undo brings that compartment back
// as a plain place, so the furniture never locks up. Keep the codes numbers a new compartment after
// the ones in the trash too, so it never takes the number and code of one that comes back.
//
// A compartment moved out of its furniture, live, leaves its cell there: it is a plain place where
// it goes, and Undo of the move puts it back in its cell when that is free.
//
// The household: Ibrahim owns Home.

let db: TestDb;
let t: TestApp;
let ibrahim: Person;
let home: Loc;

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  ibrahim = await person(t, db, 'ibrahim');
  home = await createLocation(t, db, ibrahim, 'household', 'Home');
});

afterAll(async () => {
  await t.app.close();
});

let serial = 0;

/** A chest of `count` drawers coded `CC<nn>`, its drawers `CC<nn>-<n>`, by number. */
async function chest(count = 3) {
  serial += 1;
  const code = `CC${String(serial).padStart(2, '0')}`;
  const out = ok(
    await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: { builtin: 'chest' },
        name: `Chest ${serial}`,
        count,
        code,
        codePattern: '{parent}-{n}',
      },
    }),
    201,
  ) as unknown as { place: { id: string }; compartments: { id: string; n: number }[] };
  const drawers = [...out.compartments].sort((a, b) => a.n - b.n).map((c) => c.id);
  return { id: out.place.id, code, drawers };
}

/** A 2 × 4 cube shelf (2 across, 4 up), or one from a template of the account. */
async function cubes(templateId?: string) {
  serial += 1;
  const out = ok(
    await call(t, `/api/v1/locations/${home.id}/places/from-template`, {
      as: ibrahim,
      body: {
        template: templateId ? { id: templateId } : { builtin: 'cube_2x4' },
        name: `Cube shelf ${serial}`,
      },
    }),
    201,
  ) as unknown as { place: { id: string }; compartments: { id: string; n: number }[] };
  return { id: out.place.id, cells: [...out.compartments].sort((a, b) => a.n - b.n) };
}

const trash = (id: string) => call(t, `/api/v1/places/${id}/trash`, { as: ibrahim, body: {} });
const restore = (id: string) => call(t, `/api/v1/places/${id}/restore`, { as: ibrahim, body: {} });
const undo = (eventId: string) =>
  call(t, `/api/v1/audit/${eventId}/undo`, { as: ibrahim, body: {} });
const relayout = (id: string, body: Record<string, unknown>) =>
  call(t, `/api/v1/places/${id}/change-layout`, { as: ibrahim, body });
/** Drawers: `rows` after, each the one it was or null for a new one. */
const drawersTo = (id: string, from: number, rows: (number | null)[]) =>
  relayout(id, {
    from: { columns: 1, rows: from },
    kind: 'drawers',
    rows,
    cols: [1],
    renumber: false,
  });

const lastEvent = async (placeId: string, action: string) =>
  (await eventsOf(db, home.id, placeId)).filter((e) => e.action === action).at(-1)?.id as string;

type Row = { live: boolean; name: string; cell: { row: number; col: number; n?: number } | null };
const placeRow = async (id: string) =>
  (
    await own<Row>(
      db,
      'SELECT deleted_at IS NULL AS live, name, cell FROM public.places WHERE id = $1',
      [id],
    )
  )[0] as Row;

const codesOn = async (placeId: string) =>
  (
    await own<{ code: string }>(
      db,
      `SELECT code FROM public.legacy_codes
        WHERE place_id = $1 AND source = 'own' ORDER BY code`,
      [placeId],
    )
  ).map((r) => r.code);

type Furniture = {
  rows: number;
  compartments: { id: string; name: string; n: number; row: number; col: number }[];
  trashed: { id: string; n: number }[];
};
const furnitureOf = async (id: string) =>
  (
    ok(await call(t, `/api/v1/places/${id}`, { as: ibrahim })) as unknown as {
      furniture: Furniture;
    }
  ).furniture;

/** Every cell of the grid once: the compartments' top left cells, none twice. */
const cellsOf = (f: Furniture) => f.compartments.map((c) => `${c.row},${c.col}`).sort();

describe('a drawer trashed on its own, then a layout change', () => {
  it('Restore puts it where its row went, not on the drawer that moved there', async () => {
    const c = await chest();
    const [one, two, three] = c.drawers as [string, string, string];
    ok(await trash(two));
    // A drawer goes on at the top: Drawer 1 moves to row 2, the hole to row 3.
    ok(await drawersTo(c.id, 3, [null, 1, 2, 3]));
    expect((await placeRow(two)).cell).toMatchObject({ row: 3, col: 1 });
    ok(await restore(two));
    const f = await furnitureOf(c.id);
    expect(f.compartments.find((x) => x.id === one)).toMatchObject({ row: 2 });
    expect(f.compartments.find((x) => x.id === two)).toMatchObject({ row: 3, name: 'Drawer 2' });
    expect(f.compartments.find((x) => x.id === three)).toMatchObject({ row: 4 });
    expect(cellsOf(f)).toEqual(['1,1', '2,1', '3,1', '4,1']);
    // And the furniture still changes.
    ok(await drawersTo(c.id, 4, [1, 2, 3, 4, null]));
  });

  it('Undo of its trash puts it where its row went, after a change that took row 1 out', async () => {
    const c = await chest();
    const [one, two, three] = c.drawers as [string, string, string];
    ok(await trash(two));
    const trashed = await lastEvent(two, 'place.trash');
    // Row 1 goes (Drawer 1 to the trash); Drawer 3 and the hole move up.
    ok(await drawersTo(c.id, 3, [2, 3]));
    expect((await placeRow(one)).live).toBe(false);
    ok(await undo(trashed));
    const f = await furnitureOf(c.id);
    expect(f.compartments.find((x) => x.id === two)).toMatchObject({ row: 1 });
    expect(f.compartments.find((x) => x.id === three)).toMatchObject({ row: 2 });
    expect(cellsOf(f)).toEqual(['1,1', '2,1']);
    ok(await drawersTo(c.id, 2, [1, 2, null]));
  });

  it('comes back as a plain place when the change took its row out', async () => {
    const c = await chest();
    const [, two] = c.drawers as [string, string, string];
    ok(await trash(two));
    ok(await drawersTo(c.id, 3, [1, 3]));
    expect((await placeRow(two)).cell).toBeNull();
    ok(await restore(two));
    expect(await placeRow(two)).toMatchObject({ live: true, cell: null });
    const f = await furnitureOf(c.id);
    expect(f.compartments.map((x) => x.id)).not.toContain(two);
    expect(cellsOf(f)).toEqual(['1,1', '2,1']);
    ok(await drawersTo(c.id, 2, [1, 2, null]));
  });

  it('Undo of the layout change puts its cell back, moved or cleared', async () => {
    const c = await chest();
    const [, two] = c.drawers as [string, string, string];
    ok(await trash(two));
    const stored = (await placeRow(two)).cell;
    expect(stored).toMatchObject({ row: 2, col: 1 });
    ok(await drawersTo(c.id, 3, [null, 1, 2, 3]));
    expect((await placeRow(two)).cell).toMatchObject({ row: 3 });
    ok(await undo(await lastEvent(c.id, 'place.change_layout')));
    expect((await placeRow(two)).cell).toEqual(stored);

    ok(await drawersTo(c.id, 3, [1, 3]));
    expect((await placeRow(two)).cell).toBeNull();
    ok(await undo(await lastEvent(c.id, 'place.change_layout')));
    expect((await placeRow(two)).cell).toEqual(stored);
    expect((await placeRow(two)).live).toBe(false);
    ok(await restore(two));
    expect(cellsOf(await furnitureOf(c.id))).toEqual(['1,1', '2,1', '3,1']);
  });

  it('still undoes the layout change when it was deleted for good since', async () => {
    const c = await chest();
    const [, two] = c.drawers as [string, string, string];
    ok(await trash(two));
    ok(await drawersTo(c.id, 3, [null, 1, 2, 3]));
    const gone = await call(t, `/api/v1/places/${two}`, { as: ibrahim, method: 'DELETE' });
    expect(gone.statusCode).toBeLessThan(300);
    ok(await undo(await lastEvent(c.id, 'place.change_layout')));
    expect(cellsOf(await furnitureOf(c.id))).toEqual(['1,1', '3,1']);
    expect(await placeRow(two)).toBeUndefined();
  });

  it('won’t undo the layout change once it is back from the trash', async () => {
    const c = await chest();
    const [, two] = c.drawers as [string, string, string];
    ok(await trash(two));
    ok(await drawersTo(c.id, 3, [null, 1, 2, 3]));
    ok(await restore(two));
    const res = await undo(await lastEvent(c.id, 'place.change_layout'));
    expect(res.statusCode).toBe(409);
    expect(cellsOf(await furnitureOf(c.id))).toEqual(['1,1', '2,1', '3,1', '4,1']);
  });
});

describe('a cube trashed on its own, then a turn', () => {
  it('turns its cell with the unit, so Restore lands in its hole', async () => {
    const s = await cubes();
    const first = s.cells[0]?.id as string;
    ok(await trash(first));
    ok(
      await call(t, `/api/v1/places/${s.id}/turn`, {
        as: ibrahim,
        body: { direction: 'right', renumber: false },
      }),
    );
    // Clockwise, the top left of 2 across × 4 up goes to the top right of 4 across × 2 up.
    expect((await placeRow(first)).cell).toMatchObject({ row: 1, col: 4 });
    ok(await restore(first));
    const f = await furnitureOf(s.id);
    expect(new Set(cellsOf(f)).size).toBe(8);
    ok(
      await call(t, `/api/v1/places/${s.id}/turn`, {
        as: ibrahim,
        body: { direction: 'left', renumber: false },
      }),
    );
  });
});

describe('a compartment whose cell is gone or taken', () => {
  it('Restore and Undo bring it back as a plain place', async () => {
    const c = await chest();
    const [, two, three] = c.drawers as [string, string, string];
    ok(await trash(two));
    // As a trash from before cells moved could leave it: on Drawer 1's cell.
    await own(db, `UPDATE public.places SET cell = '{"row":1,"col":1,"n":2}' WHERE id = $1`, [two]);
    ok(await restore(two));
    expect(await placeRow(two)).toMatchObject({ live: true, cell: null });

    ok(await trash(three));
    const trashed = await lastEvent(three, 'place.trash');
    await own(db, `UPDATE public.places SET cell = '{"row":9,"col":1,"n":3}' WHERE id = $1`, [
      three,
    ]);
    ok(await undo(trashed));
    expect(await placeRow(three)).toMatchObject({ live: true, cell: null });
    ok(await drawersTo(c.id, 3, [1, 2, 3, null]));
  });
});

describe('Keep the codes after the last drawer went to the trash', () => {
  it('numbers the new drawer after it: Drawer 4 with its own code, and Drawer 3 comes back as it was', async () => {
    const c = await chest();
    const [, , three] = c.drawers as [string, string, string];
    ok(await trash(three));
    ok(await drawersTo(c.id, 3, [1, 2, 3, null]));
    const f = await furnitureOf(c.id);
    const fresh = f.compartments.find((x) => x.row === 4);
    expect(fresh).toMatchObject({ n: 4, name: 'Drawer 4' });
    expect(await codesOn(fresh?.id as string)).toEqual([`${c.code}-4`]);
    // The page's preview numbers new ones the same way: it knows the number in the trash.
    expect(f.trashed).toEqual([{ id: three, n: 3 }]);
    ok(await restore(three));
    expect(await codesOn(three)).toEqual([`${c.code}-3`]);
    const back = await furnitureOf(c.id);
    expect(back.compartments.map((x) => x.name).sort()).toEqual([
      'Drawer 1',
      'Drawer 2',
      'Drawer 3',
      'Drawer 4',
    ]);
    expect(cellsOf(back)).toEqual(['1,1', '2,1', '3,1', '4,1']);
  });
});

describe('a cube trashed on its own whose hole stays while the columns change', () => {
  // A new shelf's cells are stored as a row and a column: the number comes from the columns.
  it('keeps its number through a layout change, and the change still undoes', async () => {
    const s = await cubes();
    const three = s.cells[2]?.id as string;
    ok(await trash(three));
    const stored = (await placeRow(three)).cell;
    expect(stored).toEqual({ row: 2, col: 1 });
    const wider = {
      from: { columns: 2, rows: 4 },
      kind: 'grid',
      rows: [1, 2, 3, 4],
      cols: [1, 2, null],
      renumber: false,
    };
    ok(await relayout(s.id, wider));
    expect((await placeRow(three)).cell).toEqual({ row: 2, col: 1, n: 3 });
    ok(await undo(await lastEvent(s.id, 'place.change_layout')));
    expect((await placeRow(three)).cell).toEqual(stored);

    ok(await relayout(s.id, wider));
    ok(await restore(three));
    const f = await furnitureOf(s.id);
    expect(f.compartments.find((x) => x.id === three)).toMatchObject({ n: 3, name: 'Cube 3' });
    expect(new Set(f.compartments.map((x) => x.n)).size).toBe(12);
    // Counted again, no two have one name.
    ok(
      await relayout(s.id, {
        from: { columns: 3, rows: 4 },
        kind: 'grid',
        rows: [1, 2, 3, 4, null],
        cols: [1, 2, 3],
        renumber: true,
      }),
    );
    const after = await furnitureOf(s.id);
    expect(after.compartments.map((x) => x.name).sort()).toEqual(
      Array.from({ length: 15 }, (_, i) => `Cube ${i + 1}`).sort(),
    );
  });

  it('keeps its number through a turn, and the turn still undoes', async () => {
    const template = ok(
      await call(t, `/api/v1/accounts/${home.accountId}/place-templates`, {
        as: ibrahim,
        body: {
          name: 'Cube shelf 2 × 3',
          layout: { kind: 'grid', across: 2, up: 3 },
          kindKey: 'furniture',
          compartmentKindKey: 'cube',
          compartmentName: 'Cube {n}',
          codePattern: null,
          locationIds: [home.id],
        },
      }),
      201,
    ) as unknown as { id: string };
    const s = await cubes(template.id);
    const four = s.cells[3]?.id as string;
    ok(await trash(four));
    const stored = (await placeRow(four)).cell;
    expect(stored).toEqual({ row: 2, col: 2 });
    const turn = () =>
      call(t, `/api/v1/places/${s.id}/turn`, {
        as: ibrahim,
        body: { direction: 'right', renumber: false },
      });
    ok(await turn());
    expect((await placeRow(four)).cell).toEqual({ row: 2, col: 2, n: 4 });
    ok(await undo(await lastEvent(s.id, 'place.turn')));
    expect((await placeRow(four)).cell).toEqual(stored);
    ok(await turn());
    ok(await restore(four));
    const f = await furnitureOf(s.id);
    expect(f.compartments.map((x) => x.n).sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('a drawer moved out of its chest', () => {
  const version = async (id: string) =>
    (
      await own<{ v: number }>(db, 'SELECT row_version AS v FROM public.places WHERE id = $1', [id])
    )[0]?.v as number;
  const moveTo = async (id: string, parentId: string) =>
    call(t, `/api/v1/places/${id}`, {
      as: ibrahim,
      method: 'PATCH',
      headers: { 'if-match': `"${await version(id)}"` },
      body: { parentId },
    });

  it('into another chest is a plain place there: both chests still change', async () => {
    const a = await chest();
    const b = await chest();
    const two = a.drawers[1] as string;
    ok(await moveTo(two, b.id));
    expect(await placeRow(two)).toMatchObject({ live: true, cell: null });
    expect(cellsOf(await furnitureOf(b.id))).toEqual(['1,1', '2,1', '3,1']);
    ok(await drawersTo(b.id, 3, [1, 2, 3, null]));
    ok(await drawersTo(a.id, 3, [1, 2, 3, null]));
  });

  it('Undo of the move puts it back in its cell, with its number', async () => {
    const s = await cubes();
    const b = await chest();
    const three = s.cells[2]?.id as string;
    ok(await moveTo(three, b.id));
    ok(await undo(await lastEvent(three, 'place.move')));
    const f = await furnitureOf(s.id);
    expect(f.compartments.find((x) => x.id === three)).toMatchObject({ row: 2, col: 1, n: 3 });
    expect(new Set(cellsOf(f)).size).toBe(8);

    // A column goes on at the right meanwhile: the cell is free still, the number its own.
    ok(await moveTo(three, b.id));
    ok(
      await relayout(s.id, {
        from: { columns: 2, rows: 4 },
        kind: 'grid',
        rows: [1, 2, 3, 4],
        cols: [1, 2, null],
        renumber: false,
      }),
    );
    ok(await undo(await lastEvent(three, 'place.move')));
    expect((await furnitureOf(s.id)).compartments.find((x) => x.id === three)).toMatchObject({
      row: 2,
      col: 1,
      n: 3,
    });
  });

  it('Undo of the move leaves it a plain place when its cell is taken by now', async () => {
    const a = await chest();
    const b = await chest();
    const two = a.drawers[1] as string;
    ok(await moveTo(two, b.id));
    // A drawer goes on at the top: Drawer 1 stands on row 2 now.
    ok(await drawersTo(a.id, 3, [null, 1, 2, 3]));
    ok(await undo(await lastEvent(two, 'place.move')));
    expect(await placeRow(two)).toMatchObject({ live: true, cell: null });
    ok(await drawersTo(a.id, 4, [1, 2, 3, 4, null]));
  });

  it('a chest merged into another brings its drawers as plain places', async () => {
    const a = await chest();
    const b = await chest();
    ok(await trash(a.drawers[2] as string));
    ok(
      await call(t, `/api/v1/places/${a.id}/merge-into`, {
        as: ibrahim,
        headers: { 'if-match': `"${await version(b.id)}"` },
        body: { targetId: b.id, sourceRowVersion: await version(a.id) },
      }),
    );
    for (const id of a.drawers) expect((await placeRow(id)).cell).toBeNull();
    const f = await furnitureOf(b.id);
    expect(cellsOf(f)).toEqual(['1,1', '2,1', '3,1']);
    expect(f.trashed).toEqual([]);
    ok(await drawersTo(b.id, 3, [1, 2, 3, null]));
  });
});
