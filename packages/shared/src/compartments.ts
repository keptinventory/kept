/**
 * Compartments of furniture made from a place template (#238, 1.14.4): turning the unit, and
 * merging and splitting its compartments. Pure rules; the server applies them to the places
 * (apps/server/src/templates/furniture.ts) and the web's demo does the same in memory.
 *
 * - **The grid as it stands** (place-templates.ts): `columns` × `rows`, counted top left to
 *   bottom right, row by row. A compartment covers a rectangle of it: its top left cell, and
 *   `rows` × `cols` cells (1 × 1 unless merged). Every cell of the grid belongs to exactly one
 *   compartment: as its top left cell, or as one of the `parts` a merge took in.
 * - **Its number** `n` is the one its name and label carry. A new compartment's is its counting
 *   position; it changes only when someone renumbers. Stored compartments from before 1.14.4
 *   have none: their counting position is their number.
 * - **Turning** (only a grid that isn't square, upright ↔ on its side) moves every compartment
 *   with the unit, the top going to the right (clockwise as you face it) or to the left. Its
 *   things, labels and short IDs stay with it. Then either:
 *   - **Keep the codes**: names, numbers and codes stay as they are; only where each sits changes.
 *   - **Renumber**: each compartment takes the number of where it now stands, its name follows
 *     when it still is its pattern's, and with a code pattern each gets the code of its new
 *     position. An old position code (one the pattern gave) keeps working: it resolves to the
 *     compartment now in the position it named, the one the new numbering gives it to, or else the
 *     one now at its number. Codes typed by hand stay on their compartment.
 * - **Merging** adjacent compartments that make a rectangle: the one at its top left (the lowest
 *   position) keeps its number, name and codes; each other one becomes a part of it, and its own
 *   codes and short IDs move to it, so its labels open the merged compartment.
 * - **Splitting** a merged compartment gives each of its cells back, with the codes it brought.
 * - **Changing the layout** (#436): rows and columns added or taken out, levels or drawers added
 *   or removed, or the kind switched (cubes, shelves, drawers). Each row and column after is the
 *   one it was, or new; nothing is reordered. A compartment whose row or column goes is taken out
 *   (a merged one only whole: all its rows or all its columns); a merged one grows over a row or
 *   column added inside it; every other new cell is a new compartment; a hole stays a hole. Then
 *   Keep the codes (the others keep their number, name and codes; new ones are numbered after
 *   them, and after those in the trash) or Renumber (Turn's rule; a position code whose position
 *   is gone is freed).
 * - **A compartment in the trash on its own** keeps its cell, so a Restore puts it back: the cell
 *   is a hole meanwhile. Turning moves the hole and the cell with the unit, and a layout change
 *   moves them with their row and column; when its row or column goes, it has no cell any more
 *   and comes back as a plain place, as a compartment the change took out does.
 */
import { newId } from './ids.js';
import {
  asItStands,
  canTurn,
  DEFAULT_COMPARTMENT_KINDS,
  DEFAULT_COMPARTMENT_NAMES,
  type FurnitureLayout,
  fillPattern,
  layoutProblem,
  numberAt,
  type PlaceCell,
  type PlaceLayoutKind,
  type PlaceOrientation,
  usesParent,
} from './place-templates.js';

/** Which way a unit turned, as you face it: its top to the right (clockwise) or to the left. */
export const TURN_DIRECTIONS = ['right', 'left'] as const;
export type TurnDirection = (typeof TURN_DIRECTIONS)[number];

/** A short ID a compartment holds, and whether it is its own primary one. */
export type ShortIdHold = { code: string; primary: boolean };

/** Whether a compartment in the trash still sits in a hole: on the grid, every cell of it
 * covered by no live compartment. Only then does it move with the unit. */
function inHole(t: Compartment, live: readonly Compartment[], grid: Grid): boolean {
  if (coverageProblem([t], grid)) return false;
  const covered = new Set(live.flatMap((c) => cellsCovered(c).map(key)));
  return cellsCovered(t).every((cell) => !covered.has(key(cell)));
}

/** Where a compartment in the trash goes with a change: its cell after, or null when its row or
 * column went (it comes back as a plain place). One whose hole stays is among them when the
 * columns change: a cell stored without a number is counted from the columns, so it is told its
 * number now. */
export type TrashedMove = { id: string; to: Compartment | null };

const samePlace = (a: Compartment, b: Compartment) =>
  a.row === b.row &&
  a.col === b.col &&
  a.rows === b.rows &&
  a.cols === b.cols &&
  a.parts.every((p, i) => p.row === b.parts[i]?.row && p.col === b.parts[i]?.col);

/** A cell a merged compartment took in: where it sits, the place it was (now in the trash),
 * its number and name then, and the own codes and short IDs it brought. */
export type CompartmentPart = PlaceCell & {
  n: number;
  placeId: string;
  name: string;
  codes: string[];
  shortIds: ShortIdHold[];
};

/** `places.cell` as stored: the top left cell, the span when merged, its number, its parts. */
export type StoredCell = PlaceCell & {
  rows?: number;
  cols?: number;
  n?: number;
  parts?: CompartmentPart[];
};

/** A compartment as these rules see it. `codes` and `shortIds` are those of its own top left
 * cell: a part's are in the part. */
export type Compartment = PlaceCell & {
  id: string;
  name: string;
  rows: number;
  cols: number;
  n: number;
  codes: string[];
  shortIds: ShortIdHold[];
  parts: CompartmentPart[];
};

export type Grid = { columns: number; rows: number };

const key = (c: PlaceCell) => `${c.row},${c.col}`;

const whole = (v: unknown, min = 1): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= 10_000;

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const holds = (v: unknown): ShortIdHold[] =>
  Array.isArray(v)
    ? v.flatMap((x) =>
        x && typeof x === 'object' && typeof (x as ShortIdHold).code === 'string'
          ? [{ code: (x as ShortIdHold).code, primary: (x as ShortIdHold).primary === true }]
          : [],
      )
    : [];

/** A stored cell read back, or null when it doesn't read as one. */
export function parseCell(raw: unknown): StoredCell | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (!whole(c.row) || !whole(c.col)) return null;
  const out: StoredCell = { row: c.row, col: c.col };
  if (c.rows !== undefined && whole(c.rows)) out.rows = c.rows;
  if (c.cols !== undefined && whole(c.cols)) out.cols = c.cols;
  if (c.n !== undefined && whole(c.n)) out.n = c.n;
  if (Array.isArray(c.parts)) {
    out.parts = c.parts.flatMap((p) => {
      if (!p || typeof p !== 'object') return [];
      const q = p as Record<string, unknown>;
      if (!whole(q.row) || !whole(q.col) || !whole(q.n) || typeof q.placeId !== 'string') return [];
      return [
        {
          row: q.row,
          col: q.col,
          n: q.n,
          placeId: q.placeId,
          name: typeof q.name === 'string' ? q.name : '',
          codes: strings(q.codes),
          shortIds: holds(q.shortIds),
        },
      ];
    });
  }
  return out;
}

/** A compartment's cell as stored: no span or parts when it has none. */
export function storedCellOf(c: Compartment): StoredCell {
  return {
    row: c.row,
    col: c.col,
    ...(c.rows > 1 ? { rows: c.rows } : {}),
    ...(c.cols > 1 ? { cols: c.cols } : {}),
    n: c.n,
    ...(c.parts.length > 0 ? { parts: [...c.parts].sort((a, b) => a.n - b.n) } : {}),
  };
}

/** The grid as the furniture stands now. */
export const gridOf = (layout: FurnitureLayout): Grid => asItStands(layout, layout.orientation);

/** A compartment from its stored cell, with its own codes and short IDs (all those of the place:
 * its parts' are taken out here). */
export function compartmentOf(
  place: { id: string; name: string; cell: StoredCell },
  grid: Grid,
  codes: readonly string[],
  shortIds: readonly ShortIdHold[],
): Compartment {
  const parts = place.cell.parts ?? [];
  const partCodes = new Set(parts.flatMap((p) => p.codes));
  const partIds = new Set(parts.flatMap((p) => p.shortIds.map((s) => s.code)));
  return {
    id: place.id,
    name: place.name,
    row: place.cell.row,
    col: place.cell.col,
    rows: place.cell.rows ?? 1,
    cols: place.cell.cols ?? 1,
    n: place.cell.n ?? numberAt(place.cell, grid.columns),
    codes: codes.filter((c) => !partCodes.has(c)).sort(),
    shortIds: shortIds.filter((s) => !partIds.has(s.code)),
    parts,
  };
}

/** Every cell a compartment covers, row by row. */
export function cellsCovered(c: Pick<Compartment, 'row' | 'col' | 'rows' | 'cols'>): PlaceCell[] {
  const out: PlaceCell[] = [];
  for (let r = c.row; r < c.row + c.rows; r++)
    for (let k = c.col; k < c.col + c.cols; k++) out.push({ row: r, col: k });
  return out;
}

/** Why the compartments don't cover the grid exactly once each (overlap or outside it), or
 * null. Turning and merging need a whole grid. */
export function coverageProblem(list: readonly Compartment[], grid: Grid): string | null {
  const seen = new Set<string>();
  for (const c of list) {
    // Bounds first: a stored cell can claim any span (an edited import), and listing a huge one
    // cell by cell would never finish.
    if (
      c.row < 1 ||
      c.col < 1 ||
      c.row + c.rows - 1 > grid.rows ||
      c.col + c.cols - 1 > grid.columns
    )
      return 'outside';
    for (const cell of cellsCovered(c)) {
      if (cell.row > grid.rows || cell.col > grid.columns) return 'outside';
      if (seen.has(key(cell))) return 'overlap';
      seen.add(key(cell));
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Turning
// ---------------------------------------------------------------------------------------------

/** The other way the unit stands. */
export const turnedOrientation = (o: PlaceOrientation): PlaceOrientation =>
  o === 'side' ? 'upright' : 'side';

/** A rectangle on a grid of `grid` turned a quarter, its top to the right or to the left: on
 * the turned grid (rows and columns swapped). */
export function turnRect<T extends PlaceCell & { rows: number; cols: number }>(
  r: T,
  grid: Grid,
  dir: TurnDirection,
): T {
  // Clockwise, (row, col) goes to (col, rows − row + 1); anticlockwise to (cols − col + 1, row).
  const row = dir === 'right' ? r.col : grid.columns - (r.col + r.cols - 1) + 1;
  const col = dir === 'right' ? grid.rows - (r.row + r.rows - 1) + 1 : r.row;
  return { ...r, row, col, rows: r.cols, cols: r.rows };
}

/** A cell turned as turnRect turns a 1 × 1. */
export function turnCell(c: PlaceCell, grid: Grid, dir: TurnDirection): PlaceCell {
  const t = turnRect({ row: c.row, col: c.col, rows: 1, cols: 1 }, grid, dir);
  return { row: t.row, col: t.col };
}

export type Patterns = {
  /** The compartments' name pattern ("Cube {n}"). */
  name: string | null;
  /** Their code pattern, if any. */
  code: string | null;
  /** The furniture's own code, `{parent}`. */
  parent: string | null;
  /** The furniture's name, `{parent_name}` (#432). */
  parentName?: string | null;
  /** A code as stored (the server's upper case, trimmed, Eastern digits folded). */
  norm?: (code: string) => string;
};

const defaultNorm = (c: string) => c.trim().toUpperCase();

/** A slot: one cell with its own number, name and codes (a compartment's top left, or a part). */
type Slot = { owner: string; part: number | null; row: number; col: number; n: number };

function slotsOf(list: readonly Compartment[]): Slot[] {
  const out: Slot[] = [];
  for (const c of list) {
    out.push({ owner: c.id, part: null, row: c.row, col: c.col, n: c.n });
    c.parts.forEach((p, i) => {
      out.push({ owner: c.id, part: i, row: p.row, col: p.col, n: p.n });
    });
  }
  return out;
}

/** The position code a pattern gives a slot, or null without a pattern (or its parent). */
function patternCode(p: Patterns, v: { n: number; row: number; col: number }): string | null {
  if (!p.code) return null;
  if (usesParent(p.code) && !p.parent) return null;
  const norm = p.norm ?? defaultNorm;
  const code = norm(fillPattern(p.code, { ...v, parent: p.parent }));
  return code.length > 0 ? code : null;
}

/** A name that still is its pattern's for these values gets the new values' name, by `next`
 * (another kind's pattern, #436) or else the same pattern. */
function renamed(
  p: Patterns,
  name: string,
  was: { n: number; row: number; col: number },
  now: { n: number; row: number; col: number },
  next: string | null = p.name,
): string {
  const pattern = p.name;
  if (!pattern || !next) return name;
  const parents = { parent: p.parent, parentName: p.parentName ?? null };
  return fillPattern(pattern, { ...was, ...parents }).trim() === name.trim()
    ? fillPattern(next, { ...now, ...parents }).trim()
    : name;
}

export type Turned = {
  orientation: PlaceOrientation;
  grid: Grid;
  compartments: Compartment[];
  /** The compartments in the trash whose hole turned with the unit, where each now is (also one
   * that stays where it was, for its number). */
  trashed: TrashedMove[];
};

/** A compartment turned with the unit: a merged one is its top left cell, so the part a turn
 * brings there takes the cell its own top left went to instead. */
function turnedOne(c: Compartment, grid: Grid, dir: TurnDirection): Compartment {
  const r = turnRect(c, grid, dir);
  const own = turnCell(c, grid, dir);
  const parts = c.parts.map((p) => {
    const cell = turnCell(p, grid, dir);
    return { ...p, ...(cell.row === r.row && cell.col === r.col ? own : cell) };
  });
  return { ...c, row: r.row, col: r.col, rows: r.rows, cols: r.cols, parts };
}

/**
 * The compartments after a quarter turn (see the header): each moved with the unit, and with
 * `renumber`, numbered, named and coded by where it now stands. The holes of `trashed` (the
 * compartments in the trash on their own) turn too; their number, name and codes stay.
 */
export function turnCompartments(
  list: readonly Compartment[],
  layout: FurnitureLayout,
  dir: TurnDirection,
  renumber: boolean,
  patterns: Patterns,
  trashed: readonly Compartment[] = [],
): Turned {
  const grid = gridOf(layout);
  const next: Grid = { columns: grid.rows, rows: grid.columns };
  const moved = list.map((c) => turnedOne(c, grid, dir));
  const holes = trashed
    .filter((t) => inHole(t, list, grid))
    .map((t) => ({ t, to: turnedOne(t, grid, dir) }))
    .filter(({ t, to }) => next.columns !== grid.columns || !samePlace(to, t))
    .map(({ t, to }) => ({ id: t.id, to }));
  const orientation = turnedOrientation(layout.orientation);
  if (!renumber) return { orientation, grid: next, compartments: moved, trashed: holes };
  return {
    orientation,
    grid: next,
    compartments: renumberSlots(list, moved, next, patterns, { lost: 'route' }),
    trashed: holes,
  };
}

/**
 * Renumber (Turn's rule, and a layout change's, #436): `after` is `before` where each now stands
 * on `next` (the same ids and parts; a layout change adds new compartments, which `before` hasn't).
 * Each takes the number of where it now stands, its name follows when it still is its pattern's
 * (by `namePattern` when another kind's, else the same), and with a code pattern each gets the
 * code of its new position. An old position code the new numbering gives nobody: with `lost:
 * 'route'` (a turn) it goes to the compartment now in the position it named, the one now at its
 * number, else stays; with `'free'` (a layout change, whose position is gone) it is left out.
 * Codes typed by hand stay on their compartment. A new compartment keeps the name it came with.
 */
export function renumberSlots(
  before: readonly Compartment[],
  after: readonly Compartment[],
  next: Grid,
  patterns: Patterns,
  opts: { lost: 'route' | 'free'; namePattern?: string | null },
): Compartment[] {
  const slotKey = (s: Slot) => `${s.owner}:${s.part ?? 'top'}`;
  const was = new Map(slotsOf(before).map((s) => [slotKey(s), s]));
  const now = slotsOf(after);
  const nowN = (s: Slot) => numberAt(s, next.columns);
  const at = new Map(now.map((s) => [key(s), s]));

  // The new numbering's codes first: each is its position's now.
  const target = new Map<string, string>();
  for (const s of now) {
    const code = patternCode(patterns, { n: nowN(s), row: s.row, col: s.col });
    if (code && !target.has(code)) target.set(code, slotKey(s));
  }
  // Then every old code: a position code goes to the compartment now in its position; one
  // typed by hand stays where it is.
  const codesOf = (c: Compartment, part: number | null) =>
    part === null ? c.codes : (c.parts[part]?.codes ?? []);
  const byId = new Map(before.map((c) => [c.id, c]));
  for (const s of now) {
    const w = was.get(slotKey(s));
    if (!w) continue;
    const owner = byId.get(w.owner) as Compartment;
    const old = patternCode(patterns, { n: w.n, row: w.row, col: w.col });
    for (const code of codesOf(owner, w.part)) {
      if (target.has(code)) continue;
      if (code === old) {
        if (opts.lost === 'free') continue;
        const cells = next.columns;
        const there = at.get(key({ row: Math.ceil(w.n / cells), col: ((w.n - 1) % cells) + 1 }));
        target.set(code, slotKey(there ?? s));
      } else target.set(code, slotKey(s));
    }
  }
  const routed = new Map<string, string[]>();
  for (const [code, slot] of target) routed.set(slot, [...(routed.get(slot) ?? []), code]);
  const sorted = (s: string) => [...(routed.get(s) ?? [])].sort();
  const pattern = opts.namePattern === undefined ? patterns.name : opts.namePattern;

  return after.map((c) => {
    const old = byId.get(c.id);
    const top = { n: numberAt(c, next.columns), row: c.row, col: c.col };
    return {
      ...c,
      n: top.n,
      name: old
        ? renamed(patterns, c.name, { n: old.n, row: old.row, col: old.col }, top, pattern)
        : c.name,
      codes: sorted(`${c.id}:top`),
      parts: c.parts.map((p, i) => {
        const v = { n: numberAt(p, next.columns), row: p.row, col: p.col };
        const w = old?.parts[i];
        return {
          ...p,
          n: v.n,
          name: w
            ? renamed(patterns, p.name, { n: w.n, row: w.row, col: w.col }, v, pattern)
            : p.name,
          codes: sorted(`${c.id}:${i}`),
        };
      }),
    };
  });
}

/** Every own code the compartments hold, with the place that holds it (a part's is held by its
 * merged compartment). */
export function codesHeld(list: readonly Compartment[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of list) {
    for (const code of c.codes) out.set(code, c.id);
    for (const p of c.parts) for (const code of p.codes) out.set(code, c.id);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Merging and splitting
// ---------------------------------------------------------------------------------------------

export type MergeProblem = 'fewer' | 'unknown' | 'not_rectangle';

/** Why these compartments can't be merged, or null: two or more of the furniture's, which
 * together fill a rectangle. */
export function mergeProblem(
  list: readonly Compartment[],
  ids: readonly string[],
): MergeProblem | null {
  const picked = [...new Set(ids)];
  if (picked.length < 2) return 'fewer';
  const chosen = picked.map((id) => list.find((c) => c.id === id));
  if (chosen.some((c) => !c)) return 'unknown';
  const cs = chosen as Compartment[];
  const top = Math.min(...cs.map((c) => c.row));
  const left = Math.min(...cs.map((c) => c.col));
  const bottom = Math.max(...cs.map((c) => c.row + c.rows - 1));
  const right = Math.max(...cs.map((c) => c.col + c.cols - 1));
  const area = cs.reduce((a, c) => a + c.rows * c.cols, 0);
  if (area !== (bottom - top + 1) * (right - left + 1)) return 'not_rectangle';
  const seen = new Set<string>();
  for (const c of cs) for (const cell of cellsCovered(c)) seen.add(key(cell));
  return seen.size === area ? null : 'not_rectangle';
}

export type Merged = { survivor: Compartment; absorbed: Compartment[] };

/** The merge of compartments that pass mergeProblem(): the one at the top left keeps its number,
 * name and codes; the others become its parts, with their codes and short IDs. */
export function mergeCompartments(list: readonly Compartment[], ids: readonly string[]): Merged {
  const cs = [...new Set(ids)].map((id) => list.find((c) => c.id === id) as Compartment);
  const top = Math.min(...cs.map((c) => c.row));
  const left = Math.min(...cs.map((c) => c.col));
  const bottom = Math.max(...cs.map((c) => c.row + c.rows - 1));
  const right = Math.max(...cs.map((c) => c.col + c.cols - 1));
  const keep = cs.find((c) => c.row === top && c.col === left) as Compartment;
  const absorbed = cs.filter((c) => c !== keep);
  const parts: CompartmentPart[] = [
    ...keep.parts,
    ...absorbed.flatMap((c) => [
      {
        row: c.row,
        col: c.col,
        n: c.n,
        placeId: c.id,
        name: c.name,
        codes: [...c.codes],
        shortIds: [...c.shortIds],
      },
      ...c.parts,
    ]),
  ].sort((a, b) => a.row - b.row || a.col - b.col);
  return {
    survivor: {
      ...keep,
      row: top,
      col: left,
      rows: bottom - top + 1,
      cols: right - left + 1,
      parts,
    },
    absorbed,
  };
}

/** One cell a split gives back: where, its number, and the part that was there, if recorded. */
export type SplitPiece = PlaceCell & { n: number; part: CompartmentPart | null };

export type Split = { survivor: Compartment; pieces: SplitPiece[] };

/** A merged compartment split into its cells: it keeps its top left one; every other cell comes
 * back, counted on the grid as it stands, with the part recorded there (null: none was). */
export function splitCompartment(c: Compartment, grid: Grid): Split {
  const pieces: SplitPiece[] = cellsCovered(c)
    .filter((cell) => cell.row !== c.row || cell.col !== c.col)
    .map((cell) => ({
      ...cell,
      n: numberAt(cell, grid.columns),
      part: c.parts.find((p) => p.row === cell.row && p.col === cell.col) ?? null,
    }));
  return { survivor: { ...c, rows: 1, cols: 1, parts: [] }, pieces };
}

/** The code a pattern gives a cell (null without one): what a split piece gets when no part was
 * recorded there. */
export const positionCode = (
  patterns: Patterns,
  v: { n: number; row: number; col: number },
): string | null => patternCode(patterns, v);

// ---------------------------------------------------------------------------------------------
// Changing the layout (#436)
// ---------------------------------------------------------------------------------------------

/** Each row (or column) after a layout change, as the unit stands, top to bottom (left to right):
 * the one it was, 1-based, or null for a new one. */
export type AxisMap = readonly (number | null)[];

export type LayoutChange = {
  kind: PlaceLayoutKind;
  rows: AxisMap;
  cols: AxisMap;
  /** The compartments' name pattern after; by default the same, or on another kind its own. */
  compartmentName?: string | null;
  /** The kind every compartment takes on another kind (else the layout's own), and new ones
   * take without one (else the kind most of the others have). */
  compartmentKind?: string | null;
  /** The compartments' kinds now, by id. */
  kinds?: Readonly<Record<string, string>>;
};

export type RelayoutProblem =
  | { reason: 'map'; axis: 'rows' | 'cols' }
  | { reason: 'one_column' }
  | { reason: 'size'; message: string }
  | { reason: 'nothing' }
  | { reason: 'cut'; name: string }
  | { reason: 'contents' };

/** A map of `size` rows or columns read as the change rows `{from, to}`: new ones added at the
 * end or the start, ones named in `remove` taken out, and the rest taken from the same end until
 * `to` are left. */
export function changeMap(o: {
  from: number;
  to?: number;
  remove?: readonly number[];
  addAt?: 'end' | 'start';
}): (number | null)[] {
  const gone = new Set(o.remove ?? []);
  let out: (number | null)[] = [];
  for (let i = 1; i <= o.from; i++) if (!gone.has(i)) out.push(i);
  const to = o.to ?? out.length;
  const start = o.addAt === 'start';
  if (to > out.length) {
    const added = Array.from({ length: to - out.length }, () => null);
    out = start ? [...added, ...out] : [...out, ...added];
  } else if (to < out.length) {
    out = start ? out.slice(out.length - to) : out.slice(0, to);
  }
  return out;
}

const mapProblem = (map: AxisMap, size: number): boolean => {
  if (map.length === 0) return true;
  let last = 0;
  for (const v of map) {
    if (v === null) continue;
    if (!Number.isInteger(v) || v < 1 || v > size || v <= last) return true;
    last = v;
  }
  return false;
};

/** The layout after a change: a grid stays on its side while it isn't square; levels and
 * drawers stand upright. */
function layoutAfter(layout: FurnitureLayout, change: LayoutChange): FurnitureLayout {
  const columns = change.cols.length;
  const rows = change.rows.length;
  if (change.kind !== 'grid') return { kind: change.kind, count: rows, orientation: 'upright' };
  const side =
    layout.orientation === 'side' && canTurn({ kind: 'grid', across: rows, up: columns });
  return side
    ? { kind: 'grid', across: rows, up: columns, orientation: 'side' }
    : { kind: 'grid', across: columns, up: rows, orientation: 'upright' };
}

/** Where each row (or column) went: old → new, 1-based. */
const placesOf = (map: AxisMap) => {
  const out = new Map<number, number>();
  map.forEach((v, i) => {
    if (v !== null) out.set(v, i + 1);
  });
  return out;
};

type Fate = { c: Compartment; rows: number; cols: number };

/** How many of a compartment's rows and columns are left. */
function fates(list: readonly Compartment[], change: LayoutChange): Fate[] {
  const rowAt = placesOf(change.rows);
  const colAt = placesOf(change.cols);
  return list.map((c) => {
    let rows = 0;
    let cols = 0;
    for (let r = c.row; r < c.row + c.rows; r++) if (rowAt.has(r)) rows++;
    for (let k = c.col; k < c.col + c.cols; k++) if (colAt.has(k)) cols++;
    return { c, rows, cols };
  });
}

const goes = (f: Fate) => f.rows === 0 || f.cols === 0;
const cut = (f: Fate) => !goes(f) && (f.rows < f.c.rows || f.cols < f.c.cols);

/**
 * Why this change can't be made, or null: a map that reorders, repeats or names a row or column
 * the unit hasn't; levels or drawers with more than one column; a size no template allows;
 * nothing to change; a cut through a merged compartment (split it first, or keep all its rows and
 * columns); contents sent to a compartment that doesn't stay.
 */
export function relayoutProblem(
  list: readonly Compartment[],
  layout: FurnitureLayout,
  change: LayoutChange,
  contentsTo?: string | null,
): RelayoutProblem | null {
  const was = gridOf(layout);
  if (mapProblem(change.rows, was.rows)) return { reason: 'map', axis: 'rows' };
  if (mapProblem(change.cols, was.columns)) return { reason: 'map', axis: 'cols' };
  if (change.kind !== 'grid' && change.cols.length !== 1) return { reason: 'one_column' };
  const message = layoutProblem(layoutAfter(layout, change));
  if (message) return { reason: 'size', message };
  const same = (map: AxisMap, size: number) =>
    map.length === size && map.every((v, i) => v === i + 1);
  if (change.kind === layout.kind && same(change.rows, was.rows) && same(change.cols, was.columns))
    return { reason: 'nothing' };
  const all = fates(list, change);
  const through = all.find(cut);
  if (through) return { reason: 'cut', name: through.c.name };
  if (contentsTo !== undefined && contentsTo !== null) {
    const stays = all.some((f) => f.c.id === contentsTo && !goes(f));
    if (!stays) return { reason: 'contents' };
  }
  return null;
}

export type Relaid = {
  layout: FurnitureLayout;
  grid: Grid;
  /** The compartments' name pattern after. */
  namePattern: string | null;
  /** The compartments that stay, where each now stands, numbered, named and coded. */
  kept: Compartment[];
  /** New compartments, each one cell, with a new id. */
  made: Compartment[];
  /** The compartments taken out, as they were. */
  removed: Compartment[];
  /** The compartments in the trash whose hole moved, or whose row or column went (`to` null), and
   * those whose hole stays while the columns or the kind change. */
  trashed: TrashedMove[];
  /** The kind of each compartment after, kept and new, by id (a kept one whose kind isn't known
   * and doesn't change is left out). */
  kinds: Record<string, string>;
};

/** The kind most of these have; a tie goes to the one the lowest number has. */
function commonKind(list: readonly Compartment[], kinds: Readonly<Record<string, string>>) {
  const count = new Map<string, { n: number; first: number }>();
  for (const c of list) {
    const k = kinds[c.id];
    if (!k) continue;
    const was = count.get(k);
    count.set(k, { n: (was?.n ?? 0) + 1, first: Math.min(was?.first ?? c.n, c.n) });
  }
  let best: [string, { n: number; first: number }] | null = null;
  for (const e of count) {
    if (!best || e[1].n > best[1].n || (e[1].n === best[1].n && e[1].first < best[1].first))
      best = e;
  }
  return best?.[0] ?? null;
}

/**
 * The compartments after a layout change that passes relayoutProblem() (see the header), with
 * `renumber` or keeping the codes. A merged compartment cut through is taken out. `trashed`: the
 * compartments in the trash on their own; their holes move with their rows and columns, and Keep
 * the codes numbers new ones after theirs too.
 */
export function relayoutCompartments(
  list: readonly Compartment[],
  layout: FurnitureLayout,
  change: LayoutChange,
  renumber: boolean,
  patterns: Patterns,
  trashed: readonly Compartment[] = [],
): Relaid {
  const next: Grid = { columns: change.cols.length, rows: change.rows.length };
  const rowAt = placesOf(change.rows);
  const colAt = placesOf(change.cols);
  const switched = change.kind !== layout.kind;
  const namePattern =
    change.compartmentName ??
    (switched ? DEFAULT_COMPARTMENT_NAMES[change.kind] : patterns.name) ??
    null;

  const kept: Compartment[] = [];
  const removed: Compartment[] = [];
  const taken = new Set<string>();
  const moveTo = (c: Compartment): Compartment => {
    const row = rowAt.get(c.row) as number;
    const col = colAt.get(c.col) as number;
    const rows = (rowAt.get(c.row + c.rows - 1) as number) - row + 1;
    const cols = (colAt.get(c.col + c.cols - 1) as number) - col + 1;
    const parts = c.parts.map((p) => ({
      ...p,
      row: rowAt.get(p.row) ?? p.row,
      col: colAt.get(p.col) ?? p.col,
    }));
    return { ...c, row, col, rows, cols, parts };
  };
  for (const f of fates(list, change)) {
    const c = f.c;
    if (goes(f) || cut(f)) {
      removed.push(c);
      continue;
    }
    const moved = moveTo(c);
    kept.push(moved);
    for (const cell of cellsCovered(moved)) taken.add(key(cell));
  }
  // A cell nobody covered stays empty where its row and column both stay.
  const was = gridOf(layout);
  // A compartment in the trash moves with its hole, or loses its cell with its row or column.
  const holes: TrashedMove[] = [];
  for (const f of fates(
    trashed.filter((t) => inHole(t, list, was)),
    change,
  )) {
    const to = goes(f) || cut(f) ? null : moveTo(f.c);
    const stays = to && samePlace(to, f.c) && next.columns === was.columns;
    if (stays && change.kind === layout.kind) continue;
    holes.push({ id: f.c.id, to });
  }
  const covered = new Set(list.flatMap((c) => cellsCovered(c).map(key)));
  for (let r = 1; r <= was.rows; r++)
    for (let k = 1; k <= was.columns; k++) {
      const row = rowAt.get(r);
      const col = colAt.get(k);
      if (row && col && !covered.has(key({ row: r, col: k }))) taken.add(key({ row, col }));
    }

  // Every other cell is a new compartment, in counting order.
  const fresh: PlaceCell[] = [];
  for (let row = 1; row <= next.rows; row++)
    for (let col = 1; col <= next.columns; col++)
      if (!taken.has(key({ row, col }))) fresh.push({ row, col });
  // Keep the codes: after every number the furniture has given, in the trash too, so a new one
  // never takes the number (and the code) of one a Restore brings back.
  const highest = Math.max(
    0,
    ...[...list, ...trashed].flatMap((c) => [c.n, ...c.parts.map((p) => p.n)]),
  );
  const parents = { parent: patterns.parent, parentName: patterns.parentName ?? null };
  const pattern = namePattern ?? DEFAULT_COMPARTMENT_NAMES[change.kind];
  const made: Compartment[] = fresh.map((cell, i) => {
    const n = renumber ? numberAt(cell, next.columns) : highest + i + 1;
    return {
      id: newId(),
      name: fillPattern(pattern, { n, ...cell, ...parents }).trim(),
      ...cell,
      rows: 1,
      cols: 1,
      n,
      codes: [],
      shortIds: [],
      parts: [],
    };
  });

  let after: { kept: Compartment[]; made: Compartment[] };
  if (renumber) {
    const all = renumberSlots(list, [...kept, ...made], next, patterns, {
      lost: 'free',
      namePattern,
    });
    after = { kept: all.slice(0, kept.length), made: all.slice(kept.length) };
  } else {
    // Each keeps its number and codes; a name still its pattern's follows the new pattern.
    const same = (c: { n: number; row: number; col: number }) => ({
      n: c.n,
      row: c.row,
      col: c.col,
    });
    const old = new Map(list.map((c) => [c.id, c]));
    const keptNow = kept.map((c) => {
      const o = old.get(c.id) as Compartment;
      return {
        ...c,
        name: renamed(patterns, c.name, same(o), same(o), namePattern),
        parts: c.parts.map((p, i) => {
          const w = o.parts[i] as CompartmentPart;
          return { ...p, name: renamed(patterns, p.name, same(w), same(w), namePattern) };
        }),
      };
    });
    // A new one gets its position's code, when no compartment here has it.
    const held = new Set(codesHeld(keptNow).keys());
    const madeNow = made.map((c) => {
      const code = positionCode(patterns, c);
      if (!code || held.has(code)) return c;
      held.add(code);
      return { ...c, codes: [code] };
    });
    after = { kept: keptNow, made: madeNow };
  }

  // Kinds: another kind gives every compartment its kind; otherwise new ones take the common one.
  const known = change.kinds ?? {};
  const fallback = DEFAULT_COMPARTMENT_KINDS[change.kind];
  const kinds: Record<string, string> = {};
  const newKind =
    change.compartmentKind ?? (switched ? fallback : (commonKind(kept, known) ?? fallback));
  for (const c of after.kept) {
    const k = switched ? (change.compartmentKind ?? fallback) : known[c.id];
    if (k) kinds[c.id] = k;
  }
  for (const c of after.made) kinds[c.id] = newKind;
  if (switched) {
    for (const h of holes) if (h.to) kinds[h.id] = change.compartmentKind ?? fallback;
  }

  return {
    layout: layoutAfter(layout, change),
    grid: next,
    namePattern,
    kept: after.kept,
    made: after.made,
    removed,
    trashed: holes,
    kinds,
  };
}
