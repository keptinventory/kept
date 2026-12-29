import { describe, expect, it } from 'vitest';
import { BOOKCASE, CUBE_GRID, cubeRunCm } from './map.js';
import {
  compartmentInside,
  cubeShelfOutside,
  FURNITURE_BOARDS,
  fitOf,
  formatBox,
  formatOver,
  fromUnits,
  parseBox,
  RACK_19_OPENING_MM,
  rackFitOf,
  readSize,
  sizeProblem,
  toUnits,
} from './sizes.js';

const box = (w: number, d: number, h: number) => ({ w, d, h });

describe('parseBox and readSize', () => {
  it('reads whole millimetres, all three sides', () => {
    expect(parseBox({ w: 330, d: 390, h: 330 })).toEqual(box(330, 390, 330));
    expect(parseBox({ w: 330, d: 390 })).toBeNull();
    expect(parseBox({ w: 0, d: 390, h: 330 })).toBeNull();
    expect(parseBox({ w: 50_001, d: 390, h: 330 })).toBeNull();
    expect(parseBox({ w: 33.5, d: 390, h: 330 })).toBeNull();
    expect(parseBox('330x390x330')).toBeNull();
  });

  it('a size is an outside, an inside or both; neither is none', () => {
    expect(readSize({ outside: box(1, 2, 3) })).toEqual({ outside: box(1, 2, 3) });
    expect(readSize({ inside: box(1, 2, 3) })).toEqual({ inside: box(1, 2, 3) });
    expect(readSize({})).toBeNull();
    expect(readSize(null)).toBeNull();
    // A broken side is dropped, not guessed.
    expect(readSize({ outside: { w: 1 }, inside: box(1, 2, 3) })).toEqual({
      inside: box(1, 2, 3),
    });
  });

  it('says why a size sent in can not be kept', () => {
    expect(sizeProblem({ outside: box(400, 300, 300) })).toBeNull();
    expect(sizeProblem({ outside: { w: 400, d: 300 } })).toBe('partial');
    expect(sizeProblem({ outside: { w: 400, d: 300, h: null } })).toBe('partial');
    expect(sizeProblem({ inside: box(0, 300, 300) })).toBe('range');
    expect(sizeProblem({ inside: box(400, 300, 60_000) })).toBe('range');
    expect(sizeProblem({ inside: box(400.5, 300, 300) })).toBe('range');
    expect(sizeProblem({ outside: box(1, 2, 3), extra: 1 })).toBe('shape');
    expect(sizeProblem([])).toBe('shape');
  });
});

describe('fitOf', () => {
  const cube = box(330, 390, 330);

  it('fits with no room to spare', () => {
    expect(fitOf(box(330, 390, 330), cube)).toEqual({ fits: true, turned: false });
  });

  it('fits turned a quarter when only that way round works', () => {
    expect(fitOf(box(380, 320, 300), cube)).toEqual({ fits: true, turned: true });
  });

  it('as it stands wins when both ways fit', () => {
    expect(fitOf(box(100, 100, 100), cube)).toEqual({ fits: true, turned: false });
  });

  it('never lays a thing on its side', () => {
    // On its side (h ↔ w) it would fit; as it stands it is 7 cm too high either way round.
    expect(fitOf(box(300, 300, 400), cube)).toEqual({
      fits: false,
      turned: false,
      over: { h: 70 },
    });
  });

  it('a miss names the way round that comes closest', () => {
    // As it stands: 70 too wide. Turned: 10 too deep... no: turned 300 wide, 400 deep: 10 too deep.
    expect(fitOf(box(400, 300, 300), cube)).toEqual({
      fits: false,
      turned: true,
      over: { d: 10 },
    });
  });

  it('names every side that is too big', () => {
    expect(fitOf(box(370, 400, 350), cube)).toEqual({
      fits: false,
      turned: false,
      over: { w: 40, d: 10, h: 20 },
    });
  });

  it('a side the space does not give is not checked', () => {
    expect(fitOf(box(400, 600, 44), { w: 450 })).toEqual({ fits: true, turned: false });
    expect(fitOf(box(400, 600, 44), { w: 450, d: 500 }, { turn: false })).toEqual({
      fits: false,
      turned: false,
      over: { d: 100 },
    });
  });

  it('without turning, only as it stands is tried', () => {
    expect(fitOf(box(380, 320, 300), cube, { turn: false })).toEqual({
      fits: false,
      turned: false,
      over: { w: 50 },
    });
  });
});

describe('compartmentInside', () => {
  it('a cube shelf’s cube is the drawn cube', () => {
    const outside = box(cubeRunCm(2) * 10, CUBE_GRID.depth * 10, cubeRunCm(4) * 10);
    const layout = { kind: 'grid' as const, across: 2, up: 4, orientation: 'upright' as const };
    expect(compartmentInside(layout, outside, {})).toEqual(box(330, 390, 330));
    // Two cubes merged across: two cubes and the divider between them.
    expect(compartmentInside(layout, outside, { cols: 2 })).toEqual(box(680, 390, 330));
  });

  it('on its side, the grid’s columns and rows swap', () => {
    const layout = { kind: 'grid' as const, across: 2, up: 4, orientation: 'side' as const };
    const outside = box(cubeRunCm(4) * 10, CUBE_GRID.depth * 10, cubeRunCm(2) * 10);
    expect(compartmentInside(layout, outside, {})).toEqual(box(330, 390, 330));
  });

  it('a bookcase’s level is the drawn level', () => {
    const { w, d, h } = BOOKCASE.start;
    const layout = { kind: 'levels' as const, count: 6, orientation: 'upright' as const };
    // map engine/sized.ts: (h − plinth − t × (levels + 1)) / levels, w − 2t, d − back.
    expect(compartmentInside(layout, box(w * 10, d * 10, h * 10), {})).toEqual(
      box(764, 276, Math.floor((2020 - 60 - 18 * 7) / 6)),
    );
  });

  it('a grid with no size is the cube shelf the map draws', () => {
    expect(cubeShelfOutside(2, 4)).toEqual(
      box(cubeRunCm(2) * 10, CUBE_GRID.depth * 10, cubeRunCm(4) * 10),
    );
  });

  it('boards match the map’s drawing', () => {
    expect(FURNITURE_BOARDS.grid.frame).toBe(CUBE_GRID.frame * 10);
    expect(FURNITURE_BOARDS.grid.divider).toBe(CUBE_GRID.divider * 10);
  });

  it('a shelving unit measures what stands on each shelf, the top one 40 cm at most', () => {
    const layout = { kind: 'levels' as const, count: 4, orientation: 'upright' as const };
    const outside = box(900, 500, 1800);
    // (1800 − 20 − 80) / 3 between shelves, less a shelf: 546 mm; between its 35 mm posts.
    expect(compartmentInside(layout, outside, { row: 2 }, 'shelving_unit')).toEqual(
      box(830, 500, 546),
    );
    expect(compartmentInside(layout, outside, { row: 1 }, 'shelving_unit')).toEqual(
      box(830, 500, 400),
    );
    // The same numbers measured as a bookcase would be wrong: boards and a plinth it hasn't got.
    expect(compartmentInside(layout, outside, { row: 2 })).not.toEqual(box(830, 500, 546));
  });

  it('furniture too small for its boards has no inside', () => {
    const layout = { kind: 'drawers' as const, count: 40, orientation: 'upright' as const };
    expect(compartmentInside(layout, box(400, 400, 300), {})).toBeNull();
  });
});

describe('rackFitOf', () => {
  it('a 19-inch rack’s opening is the standard’s when nobody gave a width', () => {
    expect(RACK_19_OPENING_MM).toBe(450);
    expect(rackFitOf(box(440, 300, 44), 19, null)).toEqual({ fits: true, turned: false });
    expect(rackFitOf(box(482, 300, 44), 19, null)).toEqual({
      fits: false,
      turned: false,
      over: { w: 32 },
    });
  });

  it('depth only against the depth the rack was given, and gear never turns', () => {
    expect(rackFitOf(box(440, 600, 88), 19, box(450, 550, 2000))).toEqual({
      fits: false,
      turned: false,
      over: { d: 50 },
    });
  });

  it('nothing to compare: no answer', () => {
    expect(rackFitOf(box(200, 300, 44), 10, null)).toBeNull();
    expect(rackFitOf(null, 19, null)).toBeNull();
  });
});

describe('units', () => {
  it('fields show centimetres to a millimetre, or inches to a quarter', () => {
    expect(toUnits(335, 'metric')).toBe(33.5);
    expect(toUnits(330, 'imperial')).toBe(13);
    expect(fromUnits(33.5, 'metric')).toBe(335);
    expect(fromUnits(13, 'imperial')).toBe(330);
    expect(fromUnits(13.25, 'imperial')).toBe(337);
  });

  it('a size reads W × D × H with the unit once', () => {
    expect(formatBox(box(330, 390, 330), 'en', 'metric')).toBe('33 × 39 × 33 cm');
    expect(formatBox(box(335, 390, 330), 'en', 'metric')).toBe('33.5 × 39 × 33 cm');
    expect(formatBox(box(330, 390, 330), 'en', 'imperial')).toBe('13 × 15.25 × 13 in');
    expect(formatBox(box(330, 390, 330), 'ar-u-nu-arab', 'metric')).toContain('٣٣ × ٣٩ × ٣٣');
  });

  it('how much too big is rounded up, never to nothing', () => {
    expect(formatOver(40, 'en', 'metric')).toBe('4 cm');
    expect(formatOver(1, 'en', 'metric')).toBe('0.1 cm');
    expect(formatOver(41, 'en', 'metric')).toBe('4.1 cm');
    expect(formatOver(1, 'en', 'imperial')).toBe('0.25 in');
    expect(formatOver(40, 'en', 'imperial')).toBe('1.75 in');
    expect(formatOver(40, 'de', 'metric')).toBe('4 cm');
    expect(formatOver(41, 'de', 'metric')).toBe('4,1 cm');
  });
});
