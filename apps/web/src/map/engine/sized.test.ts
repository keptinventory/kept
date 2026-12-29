import {
  asItStands,
  compartmentInside,
  type MapShapeKey,
  mapModel,
  sizedKey,
  sizedOf,
} from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { type Box, sizedParts } from './sized';

// #240, #241: a cube shelf and a bookcase drawn from their numbers. The boards and the spaces
// between them, in metres, corner at the origin, width along x, depth along z, up along y.

const cm = (v: number) => Math.round(v * 1000) / 10;
const bounds = (boxes: readonly Box[]) => {
  const lo = (a: (b: Box) => number, s: (b: Box) => number) =>
    Math.min(...boxes.map((b) => a(b) - s(b) / 2));
  const hi = (a: (b: Box) => number, s: (b: Box) => number) =>
    Math.max(...boxes.map((b) => a(b) + s(b) / 2));
  return {
    w: cm(
      hi(
        (b) => b.x,
        (b) => b.w,
      ) -
        lo(
          (b) => b.x,
          (b) => b.w,
        ),
    ),
    h: cm(
      hi(
        (b) => b.y,
        (b) => b.h,
      ) -
        lo(
          (b) => b.y,
          (b) => b.h,
        ),
    ),
    d: cm(
      hi(
        (b) => b.z,
        (b) => b.d,
      ) -
        lo(
          (b) => b.z,
          (b) => b.d,
        ),
    ),
    floor: cm(
      lo(
        (b) => b.y,
        (b) => b.h,
      ),
    ),
  };
};
const partsOf = (key: Parameters<typeof sizedOf>[0]) => {
  const s = sizedOf(key);
  if (!s) throw new Error(key);
  return sizedParts(s);
};

describe('a cube shelf drawn from its grid (#240)', () => {
  it.each([
    [1, 4, 42, 147],
    [4, 1, 147, 42],
    [2, 2, 77, 77],
    [2, 4, 77, 147],
    [3, 3, 112, 112],
    [4, 4, 147, 147],
    [5, 5, 182, 182],
  ])('%i across × %i up measures %i × 39 × %i cm, as its model', (across, up, w, h) => {
    const key = sizedKey({ base: 'cube_grid', across, up });
    const { boards, spaces } = partsOf(key);
    expect(bounds(boards)).toEqual({ w, h, d: 39, floor: 0 });
    const m = mapModel(key as MapShapeKey);
    expect([cm(m.w), cm(m.d), cm(m.h ?? 0)]).toEqual([w, 39, h]);
    // A frame of four boards, a divider between each two cubes, no back: one space per cube.
    expect(boards).toHaveLength(4 + (across - 1) + (up - 1));
    expect(spaces).toHaveLength(across * up);
    for (const s of spaces) expect([cm(s.w), cm(s.h)]).toEqual([33, 33]);
  });

  it('opens every cube to the front, row by row from the bottom', () => {
    const { spaces } = partsOf('cube_grid_3x2');
    expect(spaces.map((s) => cm(s.y - s.h / 2))).toEqual([4.5, 4.5, 4.5, 39.5, 39.5, 39.5]);
    expect(spaces.slice(0, 3).map((s) => cm(s.x - s.w / 2))).toEqual([4.5, 39.5, 74.5]);
  });
});

describe('a bookcase drawn with its levels (#241)', () => {
  it('stands 80 × 28 × 202 cm with 6 levels at first, as its model', () => {
    const { boards, spaces } = partsOf('bookcase');
    expect(bounds(boards)).toEqual({ w: 80, h: 202, d: 28, floor: 0 });
    expect(spaces).toHaveLength(6);
  });

  it.each([1, 3, 6, 8])('spaces %i levels evenly, from the bottom shelf to the top', (levels) => {
    const key = sizedKey({ base: 'bookcase', w: 60, d: 30, h: 180, levels });
    const { boards, spaces } = partsOf(key);
    expect(bounds(boards)).toEqual({ w: 60, h: 180, d: 30, floor: 0 });
    expect(spaces).toHaveLength(levels);
    // The bottom shelf, one between each two levels, and the top: one more than the levels.
    expect(boards.filter((b) => b.part === 'shelf')).toHaveLength(levels + 1);
    const heights = new Set(spaces.map((s) => cm(s.h)));
    expect(heights.size).toBe(1);
    for (let i = 1; i < spaces.length; i++) {
      const below = spaces[i - 1] as Box;
      const here = spaces[i] as Box;
      expect(here.y).toBeGreaterThan(below.y);
    }
    const top = spaces[spaces.length - 1] as Box;
    expect(top.y + top.h / 2).toBeLessThan(1.8);
  });
});

describe('a shelving unit drawn with its shelves (#485)', () => {
  it('stands 90 × 50 × 180 cm with 4 shelves at first, as its model', () => {
    const { boards, spaces } = partsOf('shelving_unit');
    expect(bounds(boards)).toEqual({ w: 90, h: 180, d: 50, floor: 0 });
    expect(boards.filter((b) => b.part === 'shelf')).toHaveLength(4);
    expect(spaces).toHaveLength(4);
  });

  it('gives the top shelf 40 cm at most, however far apart the shelves', () => {
    const { spaces } = partsOf('shelving_unit_90x50x300_2');
    expect((spaces.at(-1) as Box).h).toBeLessThanOrEqual(0.4);
    expect((spaces.at(0) as Box).h).toBeGreaterThan(2);
  });

  it.each([2, 4, 6, 12])(
    'stands %i shelves on four posts, the bottom off the floor and the top flush',
    (shelves) => {
      const key = sizedKey({ base: 'shelving_unit', w: 120, d: 60, h: 200, shelves });
      const { boards, spaces } = partsOf(key);
      expect(bounds(boards)).toEqual({ w: 120, h: 200, d: 60, floor: 0 });
      // Open on every side: four posts the full height, no sides, back or plinth.
      const posts = boards.filter((b) => b.part === 'post');
      expect(posts).toHaveLength(4);
      for (const p of posts) expect(cm(p.h)).toBe(200);
      expect(boards.filter((b) => b.part !== 'post' && b.part !== 'shelf')).toEqual([]);
      const shelf = boards.filter((b) => b.part === 'shelf').sort((a, b) => a.y - b.y);
      expect(shelf).toHaveLength(shelves);
      expect(cm((shelf[0] as Box).y - (shelf[0] as Box).h / 2)).toBeGreaterThan(0);
      const top = shelf[shelf.length - 1] as Box;
      expect(cm(top.y + top.h / 2)).toBe(200);
      // Evenly apart, a space on each shelf: the top one's above it, 40 cm at most.
      const gaps = new Set(shelf.slice(1).map((b, i) => cm(b.y - (shelf[i] as Box).y)));
      expect(gaps.size).toBe(1);
      expect(spaces).toHaveLength(shelves);
      for (const [i, s] of spaces.entries()) {
        const board = shelf[i] as Box;
        expect(cm(s.y - s.h / 2), `space ${i}`).toBe(cm(board.y + board.h / 2));
      }
    },
  );
});

describe('a kitchen island drawn from its size (#569)', () => {
  it.each([
    ['kitchen_island', 180, 90, 90],
    ['kitchen_island_240x100x92', 240, 100, 92],
    ['kitchen_island_60x50x70', 60, 50, 70],
    ['kitchen_island_400x150x110', 400, 150, 110],
  ] as const)('%s measures %i × %i × %i cm, its worktop on top', (key, w, d, h) => {
    const { boards, spaces } = partsOf(key);
    expect(bounds(boards)).toEqual({ w, h, d, floor: 0 });
    const top = boards.filter((b) => b.part === 'worktop');
    expect(top).toHaveLength(1);
    const wt = top[0] as Box;
    expect(cm(wt.y + wt.h / 2)).toBe(h);
    expect([cm(wt.w), cm(wt.d)]).toEqual([w, d]);
    // A cupboard under it on a plinth set back from the front, no openings to stand things in.
    const body = boards.find((b) => b.part === 'cabinet') as Box;
    const plinth = boards.find((b) => b.part === 'plinth') as Box;
    expect(cm(body.y + body.h / 2)).toBe(cm(wt.y - wt.h / 2));
    expect(cm(plinth.y - plinth.h / 2)).toBe(0);
    expect(plinth.z + plinth.d / 2).toBeLessThan(body.z + body.d / 2);
    expect(spaces).toEqual([]);
  });

  it('overhangs its back for stools when it is deep enough, and barely when it is not', () => {
    const overhang = (key: Parameters<typeof sizedOf>[0]) => {
      const { boards } = partsOf(key);
      const body = boards.find((b) => b.part === 'cabinet') as Box;
      return cm(body.z - body.d / 2);
    };
    expect(overhang('kitchen_island')).toBeGreaterThanOrEqual(20);
    expect(overhang('kitchen_island_180x60x90')).toBeLessThanOrEqual(3);
  });
});

// #484: a compartment's inside (packages/shared sizes.ts) is the space the map draws for it.
describe('compartment insides match the drawn spaces', () => {
  const mm = (m: number) => Math.floor(Math.round(m * 1e6) / 1e3);
  const cases = [
    { key: 'shelving_unit', layout: { kind: 'levels' as const, count: 4 } },
    { key: 'shelving_unit_120x60x200_5', layout: { kind: 'levels' as const, count: 5 } },
    { key: 'bookcase', layout: { kind: 'levels' as const, count: 6 } },
    { key: 'cube_grid_2x4', layout: { kind: 'grid' as const, across: 2, up: 4 } },
  ];
  it.each(cases)('$key', ({ key, layout }) => {
    const shape = sizedOf(key);
    if (!shape || shape.base === 'kitchen_island') throw new Error(key);
    const m = mapModel(key as MapShapeKey);
    const outside = { w: mm(m.w), d: mm(m.d), h: mm(m.h ?? 0) };
    const furniture = { ...layout, orientation: 'upright' as const };
    const { columns, rows } = asItStands(furniture, 'upright');
    const { spaces } = sizedParts(shape);
    for (let row = 1; row <= rows; row++) {
      for (let col = 1; col <= columns; col++) {
        // The engine's spaces go up from the bottom row, left to right.
        const s = spaces[(rows - row) * columns + (col - 1)] as Box;
        const inside = compartmentInside(furniture, outside, { row }, shape.base);
        expect(inside, `${key} row ${row}`).toEqual({ w: mm(s.w), d: mm(s.d), h: mm(s.h) });
      }
    }
  });
});
