/**
 * A printer profile's calibration (#389) moves and scales each page's labels from the paper's
 * top-left corner, the same on every page; without one, nothing moves. The test page draws each
 * cell's outline and crosshair where the labels would print, calibrated the same way.
 */
import { labelStock, NO_CALIBRATION } from '@kept/shared';
import { encode } from 'uqr';
import { describe, expect, it } from 'vitest';
import type { LabelCellContent } from '@/api/capture/types';
import { renderUI } from '@/test/render';
import { canvasMeasure } from './fit';
import { CalibrationSheet, LabelSheets } from './sheet';

const LABELS: LabelCellContent[] = Array.from({ length: 30 }, (_, i) => {
  const code = `B0X${String(i).padStart(3, '0')}`;
  return { code, url: `https://kept.example/l/${code}`, kind: 'thing', name: `Box ${i + 1}` };
});

const contentOf = (page: Element) =>
  page.querySelector<HTMLElement>('[data-slot="sheet-content"]') as HTMLElement;

describe('LabelSheets with a printer calibration', () => {
  it('moves and scales every page from its top-left corner', async () => {
    const { container } = await renderUI(
      <LabelSheets
        stock={labelStock('a4_24_70x37')}
        labels={LABELS}
        startCell={1}
        encode={encode}
        measure={canvasMeasure}
        calibration={{ offsetX: 1.5, offsetY: -0.8, scaleX: 101, scaleY: 99 }}
      />,
    );
    const pages = container.querySelectorAll('[data-slot="sheet"]');
    expect(pages).toHaveLength(2);
    for (const page of pages) {
      const content = contentOf(page);
      expect(content.style.transform).toBe('translate(1.5mm, -0.8mm) scale(1.01, 0.99)');
      expect(content.style.transformOrigin).toBe('0 0');
      expect(content.querySelectorAll('[data-cell]').length).toBeGreaterThan(0);
    }
  });

  it('moves nothing without one', async () => {
    const { container } = await renderUI(
      <LabelSheets
        stock={labelStock('a4_24_70x37')}
        labels={LABELS.slice(0, 2)}
        startCell={1}
        encode={encode}
        measure={canvasMeasure}
        calibration={NO_CALIBRATION}
      />,
    );
    const page = container.querySelector('[data-slot="sheet"]') as Element;
    expect(contentOf(page).style.transform).toBe('none');
  });
});

describe('CalibrationSheet', () => {
  it('outlines every cell and marks its centre, calibrated like the labels', async () => {
    const stock = labelStock('a4_65_38x21');
    const { container } = await renderUI(
      <CalibrationSheet
        stock={stock}
        calibration={{ offsetX: -1, offsetY: 2, scaleX: 100, scaleY: 100 }}
        caption="A4, 65 labels"
      />,
    );
    const page = container.querySelector('[data-slot="sheet"]') as Element;
    expect(contentOf(page).style.transform).toBe('translate(-1mm, 2mm) scale(1, 1)');
    expect(page.querySelectorAll('[data-slot="test-cell"]')).toHaveLength(65);
    expect(page.querySelectorAll('[data-slot="crosshair"]')).toHaveLength(65);
    // The 100 mm rulers, to measure the scale.
    expect(page.querySelectorAll('[data-slot="ruler"]')).toHaveLength(2);
  });
});
