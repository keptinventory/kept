/**
 * "Print the place" (#695): on by default, so a label prints its place under the name; ticked
 * off, every label on the page leaves the place out, the name keeps the whole text column, and
 * the choice is remembered on this browser for the next print.
 */
import { labelStock } from '@kept/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { encode } from 'uqr';
import { afterEach, describe, expect, it } from 'vitest';
import type { LabelCellContent } from '@/api/capture/types';
import { renderUI } from '@/test/render';
import { canvasMeasure } from './fit';
import { LabelCell } from './label-cell';
import { resetPrintPlace } from './print-place';
import { PrintPlaceChoice } from './stock-picker';

const LABEL: LabelCellContent = {
  code: '7KQ4MZ',
  url: 'https://kept.example/l/7KQ4MZ',
  kind: 'thing',
  name: 'Camping lantern',
  path: 'Garage › Shelf 2',
};

function screenWithLabel() {
  return renderUI(
    <>
      <PrintPlaceChoice />
      <LabelCell
        label={LABEL}
        stock={labelStock('a4_24_70x37')}
        encode={encode}
        measure={canvasMeasure}
      />
    </>,
  );
}

const placeLine = () => document.querySelector('[data-slot="label-place"]');
const nameLine = () => document.querySelector('[data-slot="label-name"]');

afterEach(() => {
  localStorage.clear();
  resetPrintPlace();
});

describe('Print the place', () => {
  it('is on by default: the label prints its place under the name', async () => {
    await screenWithLabel();
    expect(screen.getByRole('checkbox', { name: /Print the place/ })).toBeChecked();
    expect(placeLine()?.textContent).toBe('Garage › Shelf 2');
    expect(nameLine()?.textContent).toBe('Camping lantern');
  });

  it('ticked off, the place leaves the label, the name stays, and the choice is remembered', async () => {
    const user = userEvent.setup();
    await screenWithLabel();
    await user.click(screen.getByRole('checkbox', { name: /Print the place/ }));
    expect(screen.getByRole('checkbox', { name: /Print the place/ })).not.toBeChecked();
    expect(placeLine()).toBeNull();
    expect(nameLine()?.textContent).toBe('Camping lantern');
    expect(localStorage.getItem('kept.labels.place')).toBe('off');

    // A new page on this browser: still off.
    resetPrintPlace();
    document.body.innerHTML = '';
    await screenWithLabel();
    expect(screen.getByRole('checkbox', { name: /Print the place/ })).not.toBeChecked();
    expect(placeLine()).toBeNull();
  });
});
