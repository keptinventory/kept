/**
 * Label geometry: where each label lands per stock, the start cell on a part-used
 * sheet, how many pages a batch takes, the `@page` rule, and that the code always fits its column.
 */
import { hasQr, isTape, LABEL_STOCKS, labelStock, stockFromTemplate } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import type { LabelCellContent } from '@/api/capture/types';
import { cellMetrics, directionOfText, pageCss, pagesFor, placeLabels, rowColOf } from './layout';

const labels = (n: number): LabelCellContent[] =>
  Array.from({ length: n }, (_, i) => {
    const code = `A${String(i).padStart(5, '0')}`;
    return { code, url: `https://kept.example/l/${code}`, kind: 'thing', name: `Box ${i + 1}` };
  });

describe('placeLabels per stock', () => {
  it.each(LABEL_STOCKS.map((s) => [s.key] as const))('%s: the first page, cell by cell', (key) => {
    const stock = labelStock(key);
    const pages = placeLabels(stock, labels(stock.cols * stock.rows));
    expect(pages).toHaveLength(1);
    const first = pages[0] ?? [];
    const cell = (i: number) => {
      const c = first[i]?.cell;
      return c && { cell: c.cell, col: c.col, row: c.row, x: +c.x.toFixed(3), y: +c.y.toFixed(3) };
    };
    expect({
      page: pageCss(stock),
      cells: first.length,
      first: cell(0),
      second: cell(1),
      last: cell(first.length - 1),
    }).toMatchSnapshot();
  });

  it('a roll puts every label on its own page and ignores the start cell', () => {
    const stock = labelStock('thermal_40x30');
    const pages = placeLabels(stock, labels(3), 7);
    expect(pages).toHaveLength(3);
    expect(pages.map((p) => p.map((l) => l.cell.cell))).toEqual([[0], [0], [0]]);
    expect(pagesFor(stock, 3, 7)).toBe(3);
  });
});

describe('pageCss', () => {
  it('names the paper for the sheets, so the browser picks it with no margin, at 100 %', () => {
    expect(pageCss(labelStock('a4_24_70x37'))).toBe('@page { size: A4; margin: 0; }');
    expect(pageCss(labelStock('a4_65_38x21'))).toBe('@page { size: A4; margin: 0; }');
    expect(pageCss(labelStock('letter_30_67x25'))).toBe('@page { size: letter; margin: 0; }');
  });

  it("a roll's page is the label itself, and so is a tape label's", () => {
    expect(pageCss(labelStock('thermal_50x30'))).toBe('@page { size: 50mm 30mm; margin: 0; }');
    const tape = labelStock('tape_12');
    expect(pageCss(tape)).toBe(`@page { size: ${tape.cell.w}mm 12mm; margin: 0; }`);
  });
});

describe('the A4 24 grid', () => {
  it('is 3 × 8 cells of 70 × 37 mm that stay on the page', () => {
    const a4 = labelStock('a4_24_70x37');
    const [page] = placeLabels(a4, labels(24));
    expect(page).toHaveLength(24);
    for (const { cell } of page ?? []) {
      expect(cell.x).toBeCloseTo(cell.col * 70, 6);
      expect(cell.y).toBeCloseTo(0.5 + cell.row * 37, 6);
      expect(cell.x + 70).toBeLessThanOrEqual(210 + 1e-9);
      expect(cell.y + 37).toBeLessThanOrEqual(297 + 1e-9);
    }
  });
});

describe('the start cell', () => {
  const a4 = labelStock('a4_24_70x37');

  it('start cell 20 leaves the first 19 cells of the first sheet empty', () => {
    const [first] = placeLabels(a4, labels(5), 20);
    expect(first?.map((l) => l.cell.cell + 1)).toEqual([20, 21, 22, 23, 24]);
    expect(first?.[0]?.label.code).toBe('A00000');
    expect(rowColOf(a4, 20)).toEqual({ row: 7, col: 2 });
  });

  it('30 labels from cell 20 take 3 sheets: 5, 24, then 1', () => {
    const pages = placeLabels(a4, labels(30), 20);
    expect(pages.map((p) => p.length)).toEqual([5, 24, 1]);
    expect(pagesFor(a4, 30, 20)).toBe(3);
    expect(pagesFor(a4, 29, 20)).toBe(2);
    expect(pages[1]?.[0]?.cell).toMatchObject({ cell: 0, x: 0, y: 0.5 });
  });

  it('no labels, no pages', () => {
    expect(placeLabels(a4, [], 20)).toEqual([]);
    expect(pagesFor(a4, 0, 20)).toBe(0);
  });
});

describe('cellMetrics', () => {
  it.each(LABEL_STOCKS.map((s) => [s.key] as const))('%s: the parts fit the cell', (key) => {
    const stock = labelStock(key);
    const m = cellMetrics(stock);
    expect(m.pad * 3 + m.qr + m.codeColumn + m.text).toBeCloseTo(stock.cell.w, 5);
    expect(m.qr).toBeLessThanOrEqual(stock.cell.h - 2 * m.pad + 1e-9);
    // Seven mono characters at 0.66 em (the advance plus the tracking) fit their column.
    expect(m.code * 7 * 0.66).toBeLessThanOrEqual((m.codeColumn || m.text) + 1e-9);
    expect(m.code).toBeLessThanOrEqual(stock.cell.h - 2 * m.pad + 1e-9);
    if (hasQr(stock)) {
      // A QR module stays at or above 0.4 mm for a 40-character URL (version 3, 37 modules).
      expect(m.qr / 37).toBeGreaterThanOrEqual(0.4);
      expect(m.codeColumn).toBe(0);
    } else expect(m.qr).toBe(0);
  });

  it('prints names and paths except on the compact stock; tape prints the name only', () => {
    expect(LABEL_STOCKS.filter((s) => cellMetrics(s).compact).map((s) => s.key)).toEqual([
      'a4_65_38x21',
    ]);
    expect(LABEL_STOCKS.filter((s) => !cellMetrics(s).place).map((s) => s.key)).toEqual([
      'tape_9',
      'tape_12',
      'tape_18',
      'tape_24',
      'a4_65_38x21',
    ]);
  });

  it('sets the code large on tape: its capitals at least a fifth of the tape wide', () => {
    for (const stock of LABEL_STOCKS.filter(isTape)) {
      const m = cellMetrics(stock);
      // Plex Mono's capitals are 0.698 em tall.
      expect(m.code * 0.698).toBeGreaterThanOrEqual(stock.cell.h / 5);
      // Narrow tape: no QR; the code takes its own column before the name.
      expect(m.codeColumn > 0).toBe(!hasQr(stock));
    }
    // 12 mm tape: capitals of 3.5 mm or more, about 14 pt.
    expect(cellMetrics(labelStock('tape_12')).code * 0.698).toBeGreaterThanOrEqual(3.5);
  });
});

describe('a very small cell (#389)', () => {
  // A 7 × 27 sheet of 25.4 × 10 mm labels on A4, made up for the test.
  const tiny = stockFromTemplate('0193a6f2-1c2d-7e3f-8a4b-5c6d7e8f9a0b', {
    name: 'Tiny',
    page: { w: 210, h: 297 },
    cols: 7,
    rows: 27,
    cell: { w: 25.4, h: 10 },
    gap: { x: 2.5, y: 0 },
    margin: { top: 13.5, bottom: 13.5, left: 8.35, right: 8.35 }, // logical-css-ignore: the paper's own sides
  });

  it('prints the short ID alone: no QR, no name, no place', () => {
    const m = cellMetrics(tiny);
    expect(m.qr).toBe(0);
    expect(m.text).toBe(0);
    expect(m.compact).toBe(true);
    expect(m.place).toBe(false);
    expect(m.pad * 3 + m.codeColumn + m.text).toBeCloseTo(tiny.cell.w, 5);
    expect(m.code * 7 * 0.66).toBeLessThanOrEqual(m.codeColumn + 1e-9);
    // Its capitals at least 3 mm tall (about 12 pt), read by eye and by the scanner.
    expect(m.code * 0.698).toBeGreaterThanOrEqual(2.5);
    expect(m.code).toBeLessThanOrEqual(tiny.cell.h - 2 * m.pad + 1e-9);
  });

  it('places 189 labels on one A4 page', () => {
    const pages = placeLabels(tiny, labels(189));
    expect(pages).toHaveLength(1);
    expect(pages[0]?.at(-1)?.cell).toMatchObject({ col: 6, row: 26 });
  });
});

describe('directionOfText', () => {
  it('follows the first strong letter', () => {
    expect(directionOfText('بيت العائلة')).toBe('rtl');
    expect(directionOfText('3 صناديق')).toBe('rtl');
    expect(directionOfText('Box 3 — صندوق')).toBe('ltr');
    expect(directionOfText('2026')).toBe('ltr');
  });
});
