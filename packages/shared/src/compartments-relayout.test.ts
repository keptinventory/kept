import { describe, expect, it } from 'vitest';
import {
  type Compartment,
  changeMap,
  codesHeld,
  compartmentOf,
  coverageProblem,
  type Grid,
  type LayoutChange,
  mergeCompartments,
  relayoutCompartments,
  relayoutProblem,
  storedCellOf,
  turnCompartments,
} from './compartments.js';
import {
  cellsOf,
  DEFAULT_COMPARTMENT_KINDS,
  type FurnitureLayout,
  fillPattern,
} from './place-templates.js';

// #436 (points 2 and 3): changing a piece of furniture's layout after it is made. Rows and
// columns added or taken out, levels or drawers added or removed, or the kind switched; mapped
// row by row and column by column as the unit stands.

const grid = (across: number, up: number, orientation: 'upright' | 'side' = 'upright') =>
  ({ kind: 'grid', across, up, orientation }) as FurnitureLayout;

const LETTERS = 'ABCDEFGHIJKLMNOP';
const CODE = '{parent}-F{col:02}{row:02}';

function made(layout: FurnitureLayout, code: string | null = CODE, name = 'Cube {n}') {
  return cellsOf(layout, layout.orientation).map(
    (cell): Compartment => ({
      id: LETTERS[cell.n - 1] as string,
      name: fillPattern(name, cell),
      row: cell.row,
      col: cell.col,
      rows: 1,
      cols: 1,
      n: cell.n,
      codes: code ? [fillPattern(code, { ...cell, parent: 'KX01' })] : [],
      shortIds: [{ code: `SID00${LETTERS[cell.n - 1]}`, primary: true }],
      parts: [],
    }),
  );
}

const patterns = { name: 'Cube {n}', code: CODE, parent: 'KX01' };
const by = (list: Compartment[], id: string) => list.find((c) => c.id === id) as Compartment;
const at = (list: Compartment[], row: number, col: number) =>
  list.find((c) => c.row === row && c.col === col) as Compartment;
const change = (c: Partial<LayoutChange> & Pick<LayoutChange, 'rows' | 'cols'>): LayoutChange => ({
  kind: 'grid',
  ...c,
});

describe('a map of rows or columns', () => {
  it('adds new ones at the end or the start, and takes them from the same end', () => {
    expect(changeMap({ from: 3, to: 5 })).toEqual([1, 2, 3, null, null]);
    expect(changeMap({ from: 3, to: 4, addAt: 'start' })).toEqual([null, 1, 2, 3]);
    expect(changeMap({ from: 4, to: 2 })).toEqual([1, 2]);
    expect(changeMap({ from: 4, to: 2, addAt: 'start' })).toEqual([3, 4]);
  });

  it('takes out the ones named, then adds or takes away to reach the count', () => {
    expect(changeMap({ from: 4, remove: [2] })).toEqual([1, 3, 4]);
    expect(changeMap({ from: 4, to: 4, remove: [1] })).toEqual([2, 3, 4, null]);
    expect(changeMap({ from: 3, to: 3 })).toEqual([1, 2, 3]);
  });
});

describe('what can’t change', () => {
  const layout = grid(2, 2);
  const list = made(layout);

  it('refuses a map that reorders, repeats or names a row the unit hasn’t', () => {
    expect(relayoutProblem(list, layout, change({ rows: [2, 1], cols: [1, 2] }))).toMatchObject({
      reason: 'map',
      axis: 'rows',
    });
    expect(relayoutProblem(list, layout, change({ rows: [1, 1], cols: [1, 2] }))?.reason).toBe(
      'map',
    );
    expect(relayoutProblem(list, layout, change({ rows: [1, 2], cols: [1, 3] }))).toMatchObject({
      reason: 'map',
      axis: 'cols',
    });
    expect(relayoutProblem(list, layout, change({ rows: [], cols: [1, 2] }))?.reason).toBe('map');
    expect(relayoutProblem(list, layout, change({ rows: [1.5], cols: [1] }))?.reason).toBe('map');
  });

  it('needs one column for levels and drawers, and a size the templates allow', () => {
    expect(
      relayoutProblem(list, layout, change({ kind: 'drawers', rows: [1, 2], cols: [1, 2] })),
    ).toEqual({ reason: 'one_column' });
    const tall = Array.from({ length: 13 }, (_, i) => (i < 2 ? i + 1 : null));
    expect(relayoutProblem(list, layout, change({ rows: tall, cols: [1, 2] }))).toMatchObject({
      reason: 'size',
    });
  });

  it('says when nothing would change', () => {
    expect(relayoutProblem(list, layout, change({ rows: [1, 2], cols: [1, 2] }))).toEqual({
      reason: 'nothing',
    });
    // The same size as another kind is a change.
    expect(
      relayoutProblem(made(grid(1, 3)), grid(1, 3), {
        kind: 'drawers',
        rows: [1, 2, 3],
        cols: [1],
      }),
    ).toBeNull();
  });

  it('refuses to cut through a merged compartment, but takes it out whole', () => {
    const { survivor } = mergeCompartments(list, ['A', 'C']);
    const merged = [survivor, by(list, 'B'), by(list, 'D')];
    expect(relayoutProblem(merged, layout, change({ rows: [1], cols: [1, 2] }))).toEqual({
      reason: 'cut',
      name: 'Cube 1',
    });
    // Its whole column goes: it goes with it.
    expect(relayoutProblem(merged, layout, change({ rows: [1, 2], cols: [2] }))).toBeNull();
  });

  it('sends what is in the compartments taken out only to one that stays', () => {
    const out = change({ rows: [1], cols: [1, 2] });
    expect(relayoutProblem(list, layout, out, 'A')).toBeNull();
    expect(relayoutProblem(list, layout, out, 'C')).toEqual({ reason: 'contents' });
    expect(relayoutProblem(list, layout, out, 'NOPE')).toEqual({ reason: 'contents' });
  });
});

describe('Keep the codes', () => {
  it('adds a row at the bottom: the others as they were, the new ones numbered after them', () => {
    const layout = grid(2, 2);
    const out = relayoutCompartments(
      made(layout),
      layout,
      change({ rows: [1, 2, null], cols: [1, 2] }),
      false,
      patterns,
    );
    expect(out.layout).toEqual(grid(2, 3));
    expect(out.grid).toEqual({ columns: 2, rows: 3 });
    expect(out.removed).toEqual([]);
    expect(out.kept.map((c) => `${c.id} ${c.n} ${c.row},${c.col} ${c.codes}`)).toEqual([
      'A 1 1,1 KX01-F0101',
      'B 2 1,2 KX01-F0201',
      'C 3 2,1 KX01-F0102',
      'D 4 2,2 KX01-F0202',
    ]);
    expect(out.made.map((c) => `${c.n} ${c.name} ${c.row},${c.col} ${c.codes}`)).toEqual([
      '5 Cube 5 3,1 KX01-F0103',
      '6 Cube 6 3,2 KX01-F0203',
    ]);
    expect(coverageProblem([...out.kept, ...out.made], out.grid)).toBeNull();
    // Short IDs, the printed labels, stay where they are.
    expect(by(out.kept, 'A').shortIds).toEqual([{ code: 'SID00A', primary: true }]);
    expect(out.made[0]?.shortIds).toEqual([]);
  });

  it('adds a row at the top: the others move down with their codes; a code taken is not given', () => {
    const layout = grid(2, 2);
    const out = relayoutCompartments(
      made(layout),
      layout,
      change({ rows: [null, 1, 2], cols: [1, 2] }),
      false,
      patterns,
    );
    expect(by(out.kept, 'A')).toMatchObject({ row: 2, col: 1, n: 1, codes: ['KX01-F0101'] });
    expect(at(out.made, 1, 1)).toMatchObject({ n: 5, name: 'Cube 5', codes: [] });
    // Their positions' codes, F0101 and F0201, are A's and B's: the new ones get none.
    expect(at(out.made, 1, 2)).toMatchObject({ n: 6, codes: [] });
  });

  it('takes out a row: what was there is removed, the rest keep everything', () => {
    const layout = grid(2, 3);
    const out = relayoutCompartments(
      made(layout),
      layout,
      change({ rows: [1, 3], cols: [1, 2] }),
      false,
      patterns,
    );
    expect(out.removed.map((c) => c.id)).toEqual(['C', 'D']);
    expect(by(out.kept, 'E')).toMatchObject({ row: 2, col: 1, n: 5, codes: ['KX01-F0103'] });
    expect(out.made).toEqual([]);
    expect(out.layout).toEqual(grid(2, 2));
  });

  it('numbers new ones after the highest number kept, a merged one’s parts included', () => {
    const layout = grid(1, 3);
    const { survivor } = mergeCompartments(made(layout), ['A', 'C', 'B']);
    const out = relayoutCompartments(
      [survivor],
      layout,
      change({ rows: [1, 2, 3, null], cols: [1] }),
      false,
      patterns,
    );
    expect(out.made.map((c) => c.n)).toEqual([4]);
  });
});

describe('Renumber', () => {
  it('numbers, names and codes each one by where it now stands', () => {
    const layout = grid(2, 2);
    const out = relayoutCompartments(
      made(layout),
      layout,
      change({ rows: [null, 1, 2], cols: [1, 2] }),
      true,
      patterns,
    );
    const all = [...out.kept, ...out.made].sort((a, b) => a.n - b.n);
    expect(all.map((c) => `${c.n} ${c.name} ${c.row},${c.col} ${c.codes.join('+')}`)).toEqual([
      '1 Cube 1 1,1 KX01-F0101',
      '2 Cube 2 1,2 KX01-F0201',
      '3 Cube 3 2,1 KX01-F0102',
      '4 Cube 4 2,2 KX01-F0202',
      '5 Cube 5 3,1 KX01-F0103',
      '6 Cube 6 3,2 KX01-F0203',
    ]);
    expect(by(out.kept, 'A')).toMatchObject({ n: 3, row: 2, col: 1 });
    // Every code is on one compartment.
    expect(codesHeld(all).size).toBe(6);
  });

  it('frees a position code whose position is gone, and keeps one typed by hand', () => {
    const layout = grid(1, 3);
    const list = made(layout);
    by(list, 'C').codes.push('BLUE-BIN');
    const out = relayoutCompartments(
      list,
      layout,
      change({ rows: [2, 3], cols: [1] }),
      true,
      patterns,
    );
    expect(out.removed.map((c) => c.id)).toEqual(['A']);
    expect(by(out.kept, 'B')).toMatchObject({ n: 1, name: 'Cube 1', codes: ['KX01-F0101'] });
    expect(by(out.kept, 'C')).toMatchObject({ n: 2, codes: ['BLUE-BIN', 'KX01-F0102'] });
    // F0103 named a row the unit no longer has.
    expect(codesHeld(out.kept).has('KX01-F0103')).toBe(false);
  });

  it('keeps a name someone changed', () => {
    const layout = grid(1, 2);
    const list = made(layout);
    by(list, 'B').name = 'Cables';
    const out = relayoutCompartments(
      list,
      layout,
      change({ rows: [null, 1, 2], cols: [1] }),
      true,
      patterns,
    );
    expect(by(out.kept, 'B')).toMatchObject({ n: 3, name: 'Cables' });
    expect(by(out.kept, 'A')).toMatchObject({ n: 2, name: 'Cube 2' });
  });
});

describe('merged compartments and holes', () => {
  it('grows a merged compartment over a row added inside it', () => {
    const layout = grid(2, 2);
    const list = made(layout);
    const { survivor } = mergeCompartments(list, ['A', 'C']);
    const out = relayoutCompartments(
      [survivor, by(list, 'B'), by(list, 'D')],
      layout,
      change({ rows: [1, null, 2], cols: [1, 2] }),
      false,
      patterns,
    );
    expect(by(out.kept, 'A')).toMatchObject({ row: 1, col: 1, rows: 3, cols: 1 });
    expect(by(out.kept, 'A').parts[0]).toMatchObject({ placeId: 'C', row: 3, col: 1 });
    // Only column 2 of the new row is a new compartment.
    expect(out.made.map((c) => `${c.row},${c.col}`)).toEqual(['2,2']);
    expect(coverageProblem([...out.kept, ...out.made], out.grid)).toBeNull();
  });

  it('takes a merged compartment out whole when all its rows go', () => {
    const layout = grid(2, 3);
    const list = made(layout);
    const { survivor } = mergeCompartments(list, ['A', 'B']);
    const rest = list.filter((c) => c.id !== 'A' && c.id !== 'B');
    const out = relayoutCompartments(
      [survivor, ...rest],
      layout,
      change({ rows: [2, 3], cols: [1, 2] }),
      false,
      patterns,
    );
    expect(out.removed.map((c) => c.id)).toEqual(['A']);
  });

  it('leaves a hole a hole', () => {
    const layout = grid(2, 2);
    const list = made(layout).filter((c) => c.id !== 'B');
    const out = relayoutCompartments(
      list,
      layout,
      change({ rows: [1, 2, null], cols: [1, 2] }),
      false,
      patterns,
    );
    expect(out.made.map((c) => `${c.row},${c.col}`)).toEqual(['3,1', '3,2']);
    expect([...out.kept, ...out.made].some((c) => c.row === 1 && c.col === 2)).toBe(false);
  });
});

describe('a compartment in the trash on its own', () => {
  const drawers = (count: number) =>
    ({ kind: 'drawers', count, orientation: 'upright' }) as FurnitureLayout;
  const chest = () => made(drawers(3), '{parent}-{n}', 'Drawer {n}');
  const drawerPatterns = { name: 'Drawer {n}', code: '{parent}-{n}', parent: 'CC' };

  it('moves its hole with its row when a drawer goes on at the top', () => {
    const all = chest();
    const live = all.filter((c) => c.id !== 'B');
    const out = relayoutCompartments(
      live,
      drawers(3),
      { kind: 'drawers', rows: [null, 1, 2, 3], cols: [1] },
      false,
      drawerPatterns,
      [by(all, 'B')],
    );
    expect(out.trashed).toEqual([{ id: 'B', to: expect.objectContaining({ row: 3, col: 1 }) }]);
    expect(out.made.map((c) => c.row)).toEqual([1]);
    expect(by(out.kept, 'A').row).toBe(2);
  });

  it('has no cell any more when its row goes', () => {
    const all = chest();
    const out = relayoutCompartments(
      all.filter((c) => c.id !== 'B'),
      drawers(3),
      { kind: 'drawers', rows: [1, 3], cols: [1] },
      false,
      drawerPatterns,
      [by(all, 'B')],
    );
    expect(out.trashed).toEqual([{ id: 'B', to: null }]);
    expect(out.removed).toEqual([]);
  });

  it('is left out when its hole doesn’t move', () => {
    const all = chest();
    const out = relayoutCompartments(
      all.filter((c) => c.id !== 'B'),
      drawers(3),
      { kind: 'drawers', rows: [1, 2, 3, null], cols: [1] },
      false,
      drawerPatterns,
      [by(all, 'B')],
    );
    expect(out.trashed).toEqual([]);
  });

  it('is told its number when its hole stays but the columns change', () => {
    // As from-template stores a cell: a row and a column, the number worked out from the columns.
    const before: Grid = { columns: 2, rows: 4 };
    const cube = compartmentOf(
      { id: 'C', name: 'Cube 3', cell: { row: 2, col: 1 } },
      before,
      [],
      [],
    );
    expect(cube.n).toBe(3);
    const out = relayoutCompartments(
      made(grid(2, 4)).filter((c) => c.id !== 'C'),
      grid(2, 4),
      change({ rows: [1, 2, 3, 4], cols: [1, 2, null] }),
      false,
      patterns,
      [cube],
    );
    expect(out.trashed.map((m) => [m.id, m.to && storedCellOf(m.to)])).toEqual([
      ['C', { row: 2, col: 1, n: 3 }],
    ]);
  });

  it('keeps its number: Keep the codes numbers a new one after it', () => {
    const all = chest();
    const out = relayoutCompartments(
      all.filter((c) => c.id !== 'C'),
      drawers(3),
      { kind: 'drawers', rows: [1, 2, 3, null], cols: [1] },
      false,
      drawerPatterns,
      [by(all, 'C')],
    );
    expect(out.made.map((c) => [c.row, c.n, c.name, c.codes])).toEqual([
      [4, 4, 'Drawer 4', ['CC-4']],
    ]);
  });
});

describe('a compartment in the trash, turned', () => {
  it('turns its hole with the unit', () => {
    const layout = grid(2, 3);
    const all = made(layout);
    const out = turnCompartments(
      all.filter((c) => c.id !== 'A'),
      layout,
      'right',
      false,
      patterns,
      [by(all, 'A')],
    );
    // Clockwise, the top left of a 2 × 3 goes to the top right of the 3 × 2.
    expect(out.trashed).toEqual([{ id: 'A', to: expect.objectContaining({ row: 1, col: 3 }) }]);
    expect(
      coverageProblem([...out.compartments, out.trashed[0]?.to as Compartment], out.grid),
    ).toBe(null);
  });

  it('is told its number when a turn leaves its hole where it is', () => {
    const layout = grid(2, 3);
    // Row 2, column 2 of 2 across × 3 up stays at row 2, column 2 turned right.
    const cube = compartmentOf(
      { id: 'D', name: 'Cube 4', cell: { row: 2, col: 2 } },
      { columns: 2, rows: 3 },
      [],
      [],
    );
    expect(cube.n).toBe(4);
    const out = turnCompartments(
      made(layout).filter((c) => c.id !== 'D'),
      layout,
      'right',
      false,
      patterns,
      [cube],
    );
    expect(out.trashed.map((m) => [m.id, m.to && storedCellOf(m.to)])).toEqual([
      ['D', { row: 2, col: 2, n: 4 }],
    ]);
  });
});

describe('another kind', () => {
  it('turns cubes into drawers: one column, names that follow the pattern follow the new one', () => {
    const layout = grid(1, 3);
    const list = made(layout);
    by(list, 'B').name = 'Socks';
    for (const renumber of [false, true]) {
      const out = relayoutCompartments(
        list,
        layout,
        {
          kind: 'drawers',
          rows: [1, 2, 3, null],
          cols: [1],
          kinds: { A: 'cube', B: 'cube', C: 'cube' },
        },
        renumber,
        patterns,
      );
      expect(out.layout).toEqual({ kind: 'drawers', count: 4, orientation: 'upright' });
      expect(out.namePattern).toBe('Drawer {n}');
      expect(out.kept.map((c) => c.name)).toEqual(['Drawer 1', 'Socks', 'Drawer 3']);
      expect(out.made.map((c) => c.name)).toEqual(['Drawer 4']);
      // Every compartment is a drawer now.
      expect(Object.values(out.kinds)).toEqual(['drawer', 'drawer', 'drawer', 'drawer']);
    }
  });

  it('takes the name and kind it is given', () => {
    const layout = grid(2, 2);
    const out = relayoutCompartments(
      made(layout),
      layout,
      {
        kind: 'levels',
        rows: [1, 2],
        cols: [2],
        compartmentName: 'Fach {n}',
        compartmentKind: 'zone',
      },
      false,
      patterns,
    );
    expect(out.removed.map((c) => c.id)).toEqual(['A', 'C']);
    expect(out.kept.map((c) => `${c.id} ${c.name} ${c.row},${c.col}`)).toEqual([
      'B Fach 2 1,1',
      'D Fach 4 2,1',
    ]);
    expect(out.kinds).toEqual({ B: 'zone', D: 'zone' });
  });

  it('without a switch, gives new ones the kind most of the others have', () => {
    const layout = grid(1, 3);
    const kinds = { A: 'drawer', B: 'cube', C: 'cube' };
    const out = relayoutCompartments(
      made(layout),
      layout,
      change({ rows: [1, 2, 3, null], cols: [1], kinds }),
      false,
      patterns,
    );
    expect(out.kinds[out.made[0]?.id as string]).toBe('cube');
    // A tie goes to the lowest number's.
    const tie = relayoutCompartments(
      made(grid(1, 2)),
      grid(1, 2),
      change({ rows: [1, 2, null], cols: [1], kinds: { A: 'drawer', B: 'cube' } }),
      false,
      patterns,
    );
    expect(tie.kinds[tie.made[0]?.id as string]).toBe('drawer');
    // None known: the layout's own.
    const none = relayoutCompartments(
      made(grid(1, 2)),
      grid(1, 2),
      change({ rows: [1, 2, null], cols: [1] }),
      false,
      patterns,
    );
    expect(none.kinds[none.made[0]?.id as string]).toBe(DEFAULT_COMPARTMENT_KINDS.grid);
  });
});

describe('how it stands', () => {
  it('stays on its side while it isn’t square, else stands upright', () => {
    const side = grid(2, 4, 'side'); // 4 columns, 2 rows as it stands
    const list = made(side);
    const wider = relayoutCompartments(
      list,
      side,
      change({ rows: [1, 2, null], cols: [1, 2, 3, 4] }),
      false,
      patterns,
    );
    expect(wider.layout).toEqual(grid(3, 4, 'side'));
    expect(wider.grid).toEqual({ columns: 4, rows: 3 });
    const square = relayoutCompartments(
      list,
      side,
      change({ rows: [1, 2], cols: [1, 2] }),
      false,
      patterns,
    );
    expect(square.layout).toEqual(grid(2, 2));
  });
});
