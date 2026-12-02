/**
 * Your own sheet templates and printer calibration (#389).
 *
 * A sheet template is the paper: page size, columns and rows, the label's size, the gaps between
 * labels and the four margins. The figures say more than a layout needs (left + columns × width
 * + gaps + right is the page's width), so they are checked to add up, and a mismatch is shown,
 * never fixed by quietly changing one figure: makers round their figures, so half a millimetre
 * per axis passes. The layout itself uses the left and top margins, the label size and the gaps.
 * An account's templates are stocks like the built-in ones, keyed `custom_<id without hyphens>`
 * (label_batches.stock is `^[a-z0-9_]{1,40}$`).
 *
 * A printer profile is the printer: an offset in millimetres and a scale in per cent on each
 * axis, applied to whatever sheet is printed with it, since a printer's feed offset is the same
 * for every sheet in it. The scale is from the paper's top-left corner, then the offset moves
 * the whole print; the corner itself moves by the offset alone.
 */

import { cellsFor, type LabelStock } from './label-stocks.js';

export type SheetTemplate = {
  readonly name: string;
  readonly page: { readonly w: number; readonly h: number };
  readonly cols: number;
  readonly rows: number;
  readonly cell: { readonly w: number; readonly h: number };
  readonly gap: { readonly x: number; readonly y: number };
  readonly margin: {
    readonly top: number;
    readonly bottom: number;
    readonly left: number;
    readonly right: number;
  };
};

/** What a template's figures may be, in mm (the server's CHECKs say the same). */
export const SHEET_LIMITS = Object.freeze({
  page: { min: 20, max: 1000 },
  cell: { min: 5, max: 1000 },
  /** Gaps and margins. */
  space: { min: 0, max: 200 },
  cols: 50,
  rows: 100,
  /** label_batches.start_cell is 1 to 200. */
  cells: 200,
  name: 80,
});

/** How far a template's figures may miss the page on each axis: a maker's rounding. */
export const ADD_UP_TOLERANCE = 0.5;

export type SheetProblem = 'across' | 'down' | 'cells' | 'size';

export type SheetCheck = {
  /** The page's width less what the figures add up to across, mm: negative is too wide. */
  across: number;
  /** The same down the page. */
  down: number;
  ok: boolean;
  problems: SheetProblem[];
};

const inRange = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;

/** Whether the figures make the page, and where they don't. */
export function sheetCheck(t: SheetTemplate): SheetCheck {
  const across =
    t.page.w - (t.margin.left + t.cols * t.cell.w + (t.cols - 1) * t.gap.x + t.margin.right);
  const down =
    t.page.h - (t.margin.top + t.rows * t.cell.h + (t.rows - 1) * t.gap.y + t.margin.bottom);
  const problems: SheetProblem[] = [];
  const { page, cell, space } = SHEET_LIMITS;
  const sizesOk =
    inRange(t.page.w, page.min, page.max) &&
    inRange(t.page.h, page.min, page.max) &&
    inRange(t.cell.w, cell.min, cell.max) &&
    inRange(t.cell.h, cell.min, cell.max) &&
    [t.gap.x, t.gap.y, t.margin.top, t.margin.bottom, t.margin.left, t.margin.right].every((n) =>
      inRange(n, space.min, space.max),
    );
  if (!sizesOk) problems.push('size');
  if (
    !Number.isInteger(t.cols) ||
    !Number.isInteger(t.rows) ||
    t.cols < 1 ||
    t.rows < 1 ||
    t.cols > SHEET_LIMITS.cols ||
    t.rows > SHEET_LIMITS.rows ||
    t.cols * t.rows > SHEET_LIMITS.cells
  ) {
    problems.push('cells');
  }
  if (sizesOk && !(Math.abs(across) <= ADD_UP_TOLERANCE + 1e-9)) problems.push('across');
  if (sizesOk && !(Math.abs(down) <= ADD_UP_TOLERANCE + 1e-9)) problems.push('down');
  problems.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return { across, down, ok: problems.length === 0, problems };
}
const ORDER: readonly SheetProblem[] = ['size', 'cells', 'across', 'down'];

/**
 * What a label this size prints: below 15 mm on a side the short ID alone (a QR that small
 * wouldn't scan, as on narrow tape); below 25 mm high or 45 mm wide the QR and the code; else
 * the QR, the code, the name and the place.
 */
export function contentForCell(cell: { w: number; h: number }): 'full' | 'compact' | 'code' {
  if (Math.min(cell.w, cell.h) < 15) return 'code';
  if (cell.h < 25 || cell.w < 45) return 'compact';
  return 'full';
}

const CUSTOM = /^custom_([0-9a-f]{32})$/;

/** A template's stock key. */
export function customStockKey(id: string): string {
  return `custom_${id.replace(/-/g, '').toLowerCase()}`;
}

export function isCustomStockKey(key: string): boolean {
  return CUSTOM.test(key);
}

/** The template id of a custom stock key, or null. */
export function customStockId(key: string): string | null {
  const hex = CUSTOM.exec(key)?.[1];
  if (!hex) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A template as a stock the print view, the preview and the builder lay out. */
export function stockFromTemplate(id: string, t: SheetTemplate): LabelStock {
  const content = contentForCell(t.cell);
  return {
    key: customStockKey(id),
    names: { en: t.name, ar: t.name },
    page: { w: t.page.w, h: t.page.h },
    cols: t.cols,
    rows: t.rows,
    cell: { w: t.cell.w, h: t.cell.h },
    gap: { x: t.gap.x, y: t.gap.y },
    margin: { top: t.margin.top, left: t.margin.left },
    content,
    ...(content === 'code' ? { qr: false } : {}),
  };
}

/** A stock's figures as a template to start from: the right and bottom margins are what is
 * left of the page. */
export function sheetFromStock(stock: LabelStock, name: string): SheetTemplate {
  const { cells } = cellsFor(stock, stock.cols * stock.rows);
  const last = cells[cells.length - 1];
  const right = stock.page.w - ((last?.x ?? 0) + stock.cell.w);
  const bottom = stock.page.h - ((last?.y ?? 0) + stock.cell.h);
  return {
    name,
    page: { ...stock.page },
    cols: stock.cols,
    rows: stock.rows,
    cell: { ...stock.cell },
    gap: { ...stock.gap },
    margin: { top: stock.margin.top, bottom, left: stock.margin.left, right },
  };
}

export type PrinterCalibration = {
  /** mm, + moves the print right (towards the paper's right edge, in every language). */
  readonly offsetX: number;
  /** mm, + moves the print down. */
  readonly offsetY: number;
  /** Per cent. */
  readonly scaleX: number;
  readonly scaleY: number;
};

export const NO_CALIBRATION: PrinterCalibration = Object.freeze({
  offsetX: 0,
  offsetY: 0,
  scaleX: 100,
  scaleY: 100,
});

export const CALIBRATION_LIMITS = Object.freeze({ offset: 20, scaleMin: 90, scaleMax: 110 });

/** Where a point of the sheet (mm from the paper's top-left) prints with this calibration. */
export function calibratePoint(
  p: { x: number; y: number },
  c: PrinterCalibration,
): { x: number; y: number } {
  return { x: (p.x * c.scaleX) / 100 + c.offsetX, y: (p.y * c.scaleY) / 100 + c.offsetY };
}

const n = (v: number) => String(Math.round(v * 10000) / 10000);

/** The CSS transform of a page's content, from its top-left corner: `calibratePoint` in CSS. */
export function calibrationTransform(c: PrinterCalibration): string {
  if (c.offsetX === 0 && c.offsetY === 0 && c.scaleX === 100 && c.scaleY === 100) return 'none';
  return `translate(${n(c.offsetX)}mm, ${n(c.offsetY)}mm) scale(${n(c.scaleX / 100)}, ${n(c.scaleY / 100)})`;
}
