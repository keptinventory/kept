import { describe, expect, it } from 'vitest';
import { cellsFor, hasQr, isSheet, labelStock } from './label-stocks.js';
import {
  CALIBRATION_LIMITS,
  calibratePoint,
  calibrationTransform,
  contentForCell,
  customStockId,
  customStockKey,
  isCustomStockKey,
  NO_CALIBRATION,
  type SheetTemplate,
  sheetCheck,
  sheetFromStock,
  stockFromTemplate,
} from './label-templates.js';

// An A4 sheet of 4 × 12 labels, 45.7 × 21.2 mm: a layout that adds up, made up for the test
// (not a maker's template).
const sheet: SheetTemplate = {
  name: 'Hall cupboard sheet',
  page: { w: 210, h: 297 },
  cols: 4,
  rows: 12,
  cell: { w: 45.7, h: 21.2 },
  gap: { x: 2.5, y: 0 },
  margin: { top: 21.3, bottom: 21.3, left: 9.85, right: 9.85 },
};

describe('custom stock keys', () => {
  const id = '0193A6F2-1C2D-7E3F-8A4B-5C6D7E8F9A0B';

  it('fit label_batches.stock (^[a-z0-9_]{1,40}$) and come back to the id', () => {
    const key = customStockKey(id);
    expect(key).toBe('custom_0193a6f21c2d7e3f8a4b5c6d7e8f9a0b');
    expect(key).toMatch(/^[a-z0-9_]{1,40}$/);
    expect(isCustomStockKey(key)).toBe(true);
    expect(customStockId(key)).toBe(id.toLowerCase());
  });

  it('are never a built-in key, nor anything else', () => {
    expect(isCustomStockKey('a4_24_70x37')).toBe(false);
    expect(customStockId('a4_24_70x37')).toBeNull();
    expect(customStockId('custom_123')).toBeNull();
    expect(customStockId('custom_0193a6f21c2d7e3f8a4b5c6d7e8f9a0bff')).toBeNull();
  });
});

describe('sheetCheck: the figures add up', () => {
  it('passes a sheet whose margins, cells and gaps make the page', () => {
    const check = sheetCheck(sheet);
    expect(check.across).toBeCloseTo(0, 6);
    expect(check.down).toBeCloseTo(0, 6);
    expect(check.ok).toBe(true);
    expect(check.problems).toEqual([]);
  });

  it('shows the mismatch on each axis instead of changing a figure', () => {
    // The right margin 2 mm too large: the row is 2 mm wider than the page.
    const check = sheetCheck({ ...sheet, margin: { ...sheet.margin, right: 11.85 } });
    expect(check.across).toBeCloseTo(-2, 6);
    expect(check.down).toBeCloseTo(0, 6);
    expect(check.ok).toBe(false);
    expect(check.problems).toEqual(['across']);
    // Nothing was overridden: the layout still uses the figures as typed.
    expect(sheet.margin.left).toBe(9.85);
  });

  it("allows a maker's rounding, up to half a millimetre per axis", () => {
    const rounded = sheetCheck({ ...sheet, margin: { ...sheet.margin, top: 21.5, bottom: 21.5 } });
    expect(rounded.down).toBeCloseTo(-0.4, 6);
    expect(rounded.ok).toBe(true);
    const over = sheetCheck({ ...sheet, margin: { ...sheet.margin, top: 21.6, bottom: 21.6 } });
    expect(over.ok).toBe(false);
    expect(over.problems).toEqual(['down']);
  });

  it('refuses a sheet past 200 labels, and cells that are not there', () => {
    expect(sheetCheck({ ...sheet, cols: 10, rows: 21 }).problems).toContain('cells');
    expect(sheetCheck({ ...sheet, cell: { w: 0, h: 21.2 } }).problems).toContain('size');
  });
});

describe('contentForCell: what fits on a label', () => {
  it('falls back to the short ID only below 15 mm, as narrow tape does', () => {
    expect(contentForCell({ w: 25.4, h: 10 })).toBe('code');
    expect(contentForCell({ w: 12, h: 40 })).toBe('code');
  });

  it('prints the QR and code on a small label, everything on a larger one', () => {
    expect(contentForCell({ w: 45.7, h: 21.2 })).toBe('compact');
    expect(contentForCell({ w: 38.1, h: 21.2 })).toBe('compact');
    expect(contentForCell({ w: 70, h: 37 })).toBe('full');
    expect(contentForCell({ w: 66.675, h: 25.4 })).toBe('full');
  });
});

describe('stockFromTemplate', () => {
  it('is a sheet the print view lays out like a built-in one', () => {
    const id = '0193a6f2-1c2d-7e3f-8a4b-5c6d7e8f9a0b';
    const stock = stockFromTemplate(id, sheet);
    expect(stock.key).toBe(customStockKey(id));
    expect(stock.names.en).toBe('Hall cupboard sheet');
    expect(isSheet(stock)).toBe(true);
    expect(stock.content).toBe('compact');
    const { cells, pages } = cellsFor(stock, 48);
    expect(pages).toBe(1);
    expect(cells[0]).toMatchObject({ x: 9.85, y: 21.3 });
    expect(cells[5]).toMatchObject({ col: 1, row: 1 });
    expect(cells[5]?.x).toBeCloseTo(9.85 + 45.7 + 2.5, 6);
    expect(cells[5]?.y).toBeCloseTo(21.3 + 21.2, 6);
  });

  it('prints no QR on a 10 mm cell', () => {
    const tiny = stockFromTemplate('0193a6f2-1c2d-7e3f-8a4b-5c6d7e8f9a0b', {
      ...sheet,
      cols: 7,
      rows: 27,
      cell: { w: 25.4, h: 10 },
    });
    expect(tiny.content).toBe('code');
    expect(hasQr(tiny)).toBe(false);
  });
});

describe('sheetFromStock: a built-in sheet as a starting point', () => {
  it('carries its figures, the right and bottom margins worked out', () => {
    const copy = sheetFromStock(labelStock('a4_65_38x21'), 'My copy');
    expect(copy.name).toBe('My copy');
    expect(copy.cols).toBe(5);
    expect(copy.rows).toBe(13);
    expect(copy.margin.left).toBe(4.75);
    expect(copy.margin.right).toBeCloseTo(4.75, 6);
    expect(copy.margin.bottom).toBeCloseTo(297 - 10.7 - 13 * 21.2, 6);
    expect(sheetCheck(copy).ok).toBe(true);
  });
});

describe('printer calibration', () => {
  it('is nothing by default', () => {
    expect(calibratePoint({ x: 12.5, y: 40 }, NO_CALIBRATION)).toEqual({ x: 12.5, y: 40 });
    expect(calibrationTransform(NO_CALIBRATION)).toBe('none');
  });

  it('scales from the corner of the paper, then moves by the offset', () => {
    const c = { offsetX: 1.5, offsetY: -0.8, scaleX: 101, scaleY: 99 };
    const p = calibratePoint({ x: 100, y: 200 }, c);
    expect(p.x).toBeCloseTo(101 + 1.5, 6);
    expect(p.y).toBeCloseTo(198 - 0.8, 6);
    // The corner moves by the offset alone.
    expect(calibratePoint({ x: 0, y: 0 }, c)).toEqual({ x: 1.5, y: -0.8 });
    expect(calibrationTransform(c)).toBe('translate(1.5mm, -0.8mm) scale(1.01, 0.99)');
  });

  it('keeps offsets within 20 mm and scales within 90 to 110 %', () => {
    expect(CALIBRATION_LIMITS).toEqual({ offset: 20, scaleMin: 90, scaleMax: 110 });
  });
});
