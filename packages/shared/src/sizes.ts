/**
 * Real sizes, and whether a thing fits (#484, D401). Pure rules, free of map.ts so the thing page
 * and the move sheet (precached) can use them; the server derives a compartment's inside and
 * checks gear against its rack with the same functions.
 *
 * - **A size** is whole millimetres, width × depth × height, 1 mm to 50 m a side, and all three
 *   sides or none: a partial size can't be checked honestly. A thing has an `outside` (as it
 *   stands) and, when it holds things, an `inside`; a place has an `inside` and, when it is
 *   furniture, an `outside`. Stored as `things.size` and `places.size` (jsonb).
 * - **A compartment's inside** is its own when given, else its furniture's outside shared out by
 *   the grid as it stands, as the map draws the shape it is drawn as (map engine/sized.ts): a cube
 *   shelf's 4.5 cm frame and 2 cm dividers, open at the back; a bookcase's or chest's 18 mm boards
 *   on a 6 cm plinth, less its 4 mm back; a shelving unit's 3.5 cm posts and 2 cm shelves, the
 *   bottom one 8 cm up, open all round, what stands on the top shelf given 40 cm at most. A merged
 *   compartment takes its cells and the boards between them.
 * - **Fits** compares a thing's outside with a space: as it stands, then turned a quarter (width
 *   and depth swapped). Never on its side: "Outside, as it stands" is how it is kept (a lamp, a
 *   plant, a full box). Zero room to spare fits. A miss names the way round that comes closest
 *   (the least overhang in all) and every side that is too big, and by how much. A side the space
 *   doesn't give is not checked; nothing to compare gives no answer, and an answer never blocks a
 *   move.
 * - **Rack gear** is checked against its rack's inside width and depth (its height is units):
 *   the width the rack was given, else a 19-inch rack's standard opening; the depth only when the
 *   rack was given one. Gear faces out of the rack, so it is never turned.
 * - **Shown** in the reader's units (Settings → Units): centimetres to a millimetre, or inches to
 *   a quarter; how much too big is rounded up, so it is never "0 cm".
 */
import type { UnitSystem } from './fuel.js';
import { formatLength } from './length.js';
import { asItStands, type FurnitureLayout } from './place-templates.js';
import type { RackWidth } from './racks.js';

export const SIDES = ['w', 'd', 'h'] as const;
export type Side = (typeof SIDES)[number];

/** Width, depth and height in whole millimetres. */
export type Box = { w: number; d: number; h: number };

/** `things.size` and `places.size`: an outside, an inside, or both. */
export type Size = { outside?: Box; inside?: Box };

/** A side's limits in millimetres: 1 mm to 50 m (a carport, not a bridge). */
export const SIZE_MM = Object.freeze({ min: 1, max: 50_000 });

const isSide = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= SIZE_MM.min && v <= SIZE_MM.max;

/** A stored box read back, or null when it isn't three whole sides in range. */
export function parseBox(raw: unknown): Box | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  return isSide(r.w) && isSide(r.d) && isSide(r.h) ? { w: r.w, d: r.d, h: r.h } : null;
}

/** A stored size read back: what of it reads as boxes, or null when nothing does. */
export function readSize(raw: unknown): Size | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const outside = parseBox(r.outside);
  const inside = parseBox(r.inside);
  if (!outside && !inside) return null;
  return { ...(outside ? { outside } : {}), ...(inside ? { inside } : {}) };
}

/**
 * Why a size sent in can't be kept, or null: `shape` (not an object of `outside` and `inside`),
 * `partial` (a box without all three sides: "Give all three, or none."), `range` (a side that
 * isn't whole millimetres from 1 to 50,000).
 */
export function sizeProblem(raw: unknown): 'shape' | 'partial' | 'range' | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'shape';
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some((k) => k !== 'outside' && k !== 'inside')) return 'shape';
  for (const key of ['outside', 'inside'] as const) {
    const b = r[key];
    if (b === undefined) continue;
    if (!b || typeof b !== 'object' || Array.isArray(b)) return 'shape';
    const sides = b as Record<string, unknown>;
    if (Object.keys(sides).some((k) => !(SIDES as readonly string[]).includes(k))) return 'shape';
    if (SIDES.some((s) => sides[s] === undefined || sides[s] === null)) return 'partial';
    if (!SIDES.every((s) => isSide(sides[s]))) return 'range';
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Fits
// ---------------------------------------------------------------------------------------------

/** The answer: it fits (as it stands, or turned a quarter), or it doesn't, by how much on each
 * side that is too big, for the way round that comes closest. */
export type FitAnswer =
  | { fits: true; turned: boolean }
  | { fits: false; turned: boolean; over: Partial<Record<Side, number>> };

function overOf(thing: Box, space: Partial<Box>): Partial<Record<Side, number>> {
  const over: Partial<Record<Side, number>> = {};
  for (const s of SIDES) {
    const room = space[s];
    if (room !== undefined && thing[s] > room) over[s] = thing[s] - room;
  }
  return over;
}

const total = (o: Partial<Record<Side, number>>) => (o.w ?? 0) + (o.d ?? 0) + (o.h ?? 0);

/**
 * Whether `thing` (its outside) fits in `space`: as it stands, then turned a quarter unless `turn`
 * is false. A side `space` leaves out is not checked.
 */
export function fitOf(
  thing: Box,
  space: Partial<Box>,
  { turn = true }: { turn?: boolean } = {},
): FitAnswer {
  const ways: { turned: boolean; over: Partial<Record<Side, number>> }[] = [
    { turned: false, over: overOf(thing, space) },
  ];
  if (turn) ways.push({ turned: true, over: overOf({ ...thing, w: thing.d, d: thing.w }, space) });
  const fitting = ways.find((w) => total(w.over) === 0);
  if (fitting) return { fits: true, turned: fitting.turned };
  // The closest miss; as it stands on a tie (the first one).
  const best = ways.reduce((a, b) => (total(b.over) < total(a.over) ? b : a));
  return { fits: false, turned: best.turned, over: best.over };
}

// ---------------------------------------------------------------------------------------------
// Compartments: their inside from their furniture
// ---------------------------------------------------------------------------------------------

/** Furniture's boards in millimetres, as the map draws them (map engine/sized.ts, CUBE_GRID): a
 * cube shelf's frame and dividers, open at the back; a bookcase's boards, plinth and back, which
 * a chest's drawers are taken to share. */
export const FURNITURE_BOARDS = Object.freeze({
  grid: { frame: 45, divider: 20, plinth: 0, back: 0 },
  levels: { frame: 18, divider: 18, plinth: 60, back: 4 },
  drawers: { frame: 18, divider: 18, plinth: 60, back: 4 },
});

/** A shelving unit's parts in millimetres, as the map draws it (engine/sized.ts RACKING): four
 * posts, its shelves, how high the bottom one stands, and the most room the top one is given. */
export const SHELVING_PARTS = Object.freeze({ post: 35, shelf: 20, bottom: 80, topRoom: 400 });

/** The shapes a furniture's compartments are measured in: as the map draws it. */
export type FurnitureShape = 'cube_grid' | 'bookcase' | 'shelving_unit';

/** The shape furniture is drawn as when nobody picked one (the map's furnitureModel): a grid as
 * a cube shelf, levels as a bookcase; a chest's drawers are measured with a bookcase's boards. */
export const shapeOfLayout = (kind: FurnitureLayout['kind']): FurnitureShape =>
  kind === 'grid' ? 'cube_grid' : 'bookcase';

/** Where a compartment is on the grid as it stands: its top row (1 at the top) and its span. */
export type CompartmentSpan = { row?: number; rows?: number; cols?: number };

/**
 * A compartment's inside from its furniture's `outside`, drawn as `shape`: the grid as it stands
 * shared out, less the boards; `span` is the compartment's top row and a merged one's rows and
 * columns (1 each when absent). Whole millimetres, rounded down. Null when the boards leave no
 * room.
 */
export function compartmentInside(
  layout: FurnitureLayout,
  outside: Box,
  span: CompartmentSpan,
  shape: FurnitureShape = shapeOfLayout(layout.kind),
): Box | null {
  const { columns, rows } = asItStands(layout, layout.orientation);
  const cols = Math.min(span.cols ?? 1, columns);
  const tall = Math.min(span.rows ?? 1, rows);
  if (shape === 'shelving_unit') {
    const { post, shelf, bottom, topRoom } = SHELVING_PARTS;
    // What stands on each shelf, up to the next one; on the top shelf, 40 cm at most.
    const step = rows > 1 ? (outside.h - shelf - bottom) / (rows - 1) : outside.h - bottom;
    const room = step - shelf;
    const first = Math.max(1, Math.min(span.row ?? 1, rows));
    let h = (tall - 1) * shelf;
    for (let r = first; r < first + tall && r <= rows; r++) {
      h += r === 1 ? Math.min(room, topRoom) : room;
    }
    const cellW = (outside.w - 2 * post) / columns;
    return parseBox({ w: Math.floor(cols * cellW), d: outside.d, h: Math.floor(h) });
  }
  const b = FURNITURE_BOARDS[shape === 'cube_grid' ? 'grid' : 'levels'];
  const cellW = (outside.w - 2 * b.frame - (columns - 1) * b.divider) / columns;
  const cellH = (outside.h - b.plinth - 2 * b.frame - (rows - 1) * b.divider) / rows;
  const w = Math.floor(cols * cellW + (cols - 1) * b.divider);
  const h = Math.floor(tall * cellH + (tall - 1) * b.divider);
  const d = outside.d - b.back;
  return parseBox({ w, d, h });
}

// ---------------------------------------------------------------------------------------------
// Racks
// ---------------------------------------------------------------------------------------------

/** The opening between a 19-inch rack's rails (EIA-310: 17.72 in, 450 mm): the widest gear's
 * body. A 10-inch rack has no default here: its width counts once the rack is given one. */
export const RACK_19_OPENING_MM = 450;

/**
 * Whether gear (its outside) fits its rack's width and depth, never turned: the rack's own inside
 * width when given, else a 19-inch rack's opening; its depth only when given. Null when there is
 * nothing to compare.
 */
export function rackFitOf(
  gear: Box | null | undefined,
  width: RackWidth,
  inside: Box | null | undefined,
): FitAnswer | null {
  if (!gear) return null;
  const w = inside?.w ?? (width === 19 ? RACK_19_OPENING_MM : undefined);
  const space: Partial<Box> = {
    ...(w !== undefined ? { w } : {}),
    ...(inside ? { d: inside.d } : {}),
  };
  if (space.w === undefined && space.d === undefined) return null;
  return fitOf(gear, space, { turn: false });
}

// ---------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------

const MM_PER_INCH = 25.4;

/** Millimetres as a field shows them: centimetres to a millimetre, or inches to a quarter. */
export function toUnits(mm: number, system: UnitSystem): number {
  if (system === 'imperial') return Math.round((mm / MM_PER_INCH) * 4) / 4;
  return Math.round(mm) / 10;
}

/** A field's centimetres or inches as whole millimetres. */
export function fromUnits(value: number, system: UnitSystem): number {
  return Math.round(system === 'imperial' ? value * MM_PER_INCH : value * 10);
}

/** The Intl unit a size is shown in. */
export const sizeUnit = (system: UnitSystem): 'inch' | 'centimeter' =>
  system === 'imperial' ? 'inch' : 'centimeter';

const plain = new Map<string, Intl.NumberFormat>();
function number(locale: string, max: number): (n: number) => string {
  const key = `${locale}|${max}`;
  let f = plain.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { maximumFractionDigits: max, useGrouping: false });
    plain.set(key, f);
  }
  return (n) => (f as Intl.NumberFormat).format(n);
}

/** One length of a size with its unit ("33.5 cm", "13 in"), in `locale`'s digits. */
export function formatSide(mm: number, locale: string, system: UnitSystem): string {
  return formatLength(toUnits(mm, system), locale, sizeUnit(system), {
    max: system === 'imperial' ? 2 : 1,
  });
}

/** "33 × 39 × 33 cm": width × depth × height, the unit once, in `locale`'s digits. */
export function formatBox(b: Box, locale: string, system: UnitSystem): string {
  const max = system === 'imperial' ? 2 : 1;
  const n = number(locale, max);
  return `${n(toUnits(b.w, system))} × ${n(toUnits(b.d, system))} × ${formatSide(b.h, locale, system)}`;
}

/** How much too big, rounded up to the next millimetre's tenth of a centimetre or the next
 * quarter inch, with its unit: "4 cm", "0.25 in". */
export function formatOver(mm: number, locale: string, system: UnitSystem): string {
  const value = system === 'imperial' ? Math.ceil((mm / MM_PER_INCH) * 4) / 4 : Math.ceil(mm) / 10;
  return formatLength(value, locale, sizeUnit(system), { max: system === 'imperial' ? 2 : 1 });
}

/** A cube shelf's cube, inside, in millimetres, as the map draws it (map.ts CUBE_GRID). */
export const CUBE_MM = Object.freeze({ cube: 330, depth: 390 });

/** The outside of the cube shelf the map draws for a grid of `columns` × `rows` cubes, so a
 * grid with no size of its own still gives its cubes theirs. */
export function cubeShelfOutside(columns: number, rows: number): Box {
  const { frame, divider } = FURNITURE_BOARDS.grid;
  const run = (n: number) => 2 * frame + n * CUBE_MM.cube + (n - 1) * divider;
  return { w: run(columns), d: CUBE_MM.depth, h: run(rows) };
}
