/**
 * The sheet template's form (#389): it checks that the figures add up to the page as they are
 * typed and says by how much they don't, never changing a figure; it saves only what adds up.
 * And the figures' fields read and show millimetres or inches, an offset with its sign.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderUI } from '@/test/render';
import { readFigure, showFigure } from './number-input';
import { draftOf, SheetEditor, sheetOfDraft } from './sheet-editor';

// A made-up A4 layout of 4 × 12 labels that adds up (not a maker's template).
const SHEET = {
  name: 'Hall cupboard sheet',
  page: { w: 210, h: 297 },
  cols: 4,
  rows: 12,
  cell: { w: 45.7, h: 21.2 },
  gap: { x: 2.5, y: 0 },
  margin: { top: 21.3, bottom: 21.3, left: 9.85, right: 9.85 }, // logical-css-ignore: the paper's own sides
};

describe('SheetEditor', () => {
  it('says the figures add up, and saves them as typed', async () => {
    const onSave = vi.fn();
    const { user } = await renderUI(
      <SheetEditor
        initial={draftOf(SHEET)}
        isNew={false}
        onSave={onSave}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(screen.getByText('The figures add up to the page.')).toBeTruthy();
    expect(screen.getByText('Labels this size print the QR code and the short ID.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(SHEET);
  });

  it('shows the mismatch on the axis that is off, and saves nothing', async () => {
    const onSave = vi.fn();
    const { user } = await renderUI(
      <SheetEditor
        initial={draftOf({ ...SHEET, margin: { ...SHEET.margin, right: 11.85 } })} // logical-css-ignore: the paper's own sides
        isNew={false}
        onSave={onSave}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(screen.getByText("The figures don't add up")).toBeTruthy();
    expect(
      screen.getByText(
        'Across, the margins, labels and gaps come to 212 mm; the page is 210 mm wide.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/^Down, /)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    // The right margin is still what was typed: nothing was changed to make it fit.
    expect((screen.getByRole('textbox', { name: 'Right margin' }) as HTMLInputElement).value).toBe(
      '11.85',
    );
  });

  it("passes a maker's rounding, and says so", async () => {
    await renderUI(
      <SheetEditor
        initial={draftOf({ ...SHEET, margin: { ...SHEET.margin, top: 21.5, bottom: 21.5 } })}
        isNew={false}
        onSave={() => {}}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(
      screen.getByText("The figures come within 0.5 mm of the page: a maker's rounding."),
    ).toBeTruthy();
  });

  it('a 10 mm high label prints the short ID only', async () => {
    await renderUI(
      <SheetEditor
        initial={draftOf({
          ...SHEET,
          cols: 7,
          rows: 27,
          cell: { w: 25.4, h: 10 },
          margin: { top: 13.5, bottom: 13.5, left: 8.35, right: 8.35 }, // logical-css-ignore: the paper's own sides
        })}
        isNew={false}
        onSave={() => {}}
        onCancel={() => {}}
        saving={false}
        error={null}
      />,
    );
    expect(
      screen.getByText("Labels this small print the short ID only: a QR code wouldn't scan."),
    ).toBeTruthy();
  });

  it('waits for every figure before checking', () => {
    expect(sheetOfDraft({ ...draftOf(SHEET), cols: null })).toBeNull();
    expect(sheetOfDraft({ ...draftOf(SHEET), gapX: Number.NaN })).toBeNull();
    expect(sheetOfDraft(draftOf(SHEET))).toEqual(SHEET);
  });
});

describe('the figures fields', () => {
  it('read millimetres, or inches when the Units setting is imperial', () => {
    expect(readFigure('45,7', 'en', 'mm', false, false)).toBe(45.7);
    expect(readFigure('١٫٥', 'ar-u-nu-arab', 'mm', false, false)).toBe(1.5);
    expect(readFigure('1', 'en', 'mm', true, false)).toBe(25.4);
    expect(showFigure(25.4, 'en', 'mm', true)).toBe('1');
    expect(showFigure(21.2, 'en', 'mm', false)).toBe('21.2');
  });

  it('read an offset with its sign, and refuse one where none belongs', () => {
    expect(readFigure('-1.25', 'en', 'mm', false, true)).toBe(-1.25);
    expect(readFigure('−0.5', 'en', 'mm', false, true)).toBe(-0.5);
    expect(readFigure('-1', 'en', 'mm', false, false)).toBe(false);
    expect(readFigure('', 'en', 'mm', false, true)).toBeNull();
    expect(readFigure('-', 'en', 'mm', false, true)).toBe(false);
    expect(readFigure('2.5', 'en', 'count', false, false)).toBe(false);
  });
});
