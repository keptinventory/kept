/**
 * Account → Labels (#389) against the mock server: the sheet templates and the printers, a
 * sub-tab each, on the list standard (search and filters in the URL); a new template's figures
 * checked as they are typed, and saved into the list.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { LabelTemplate, PrinterProfile } from '@/api/capture/types';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { type MockState, ownerScenario } from '@/api/mock/fixtures';
import { renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

const ACCOUNT = INV_IDS.account.ibrahim;
const at = '2026-11-30T10:00:00.000Z';

// Made-up layouts that add up (not makers' templates).
const sheet = (id: string, name: string, extra: Partial<LabelTemplate> = {}): LabelTemplate => ({
  id,
  accountId: ACCOUNT,
  name,
  page: { w: 210, h: 297 },
  cols: 4,
  rows: 12,
  cell: { w: 45.7, h: 21.2 },
  gap: { x: 2.5, y: 0 },
  margin: { top: 21.3, bottom: 21.3, left: 9.85, right: 9.85 }, // logical-css-ignore: the paper's own sides
  rowVersion: 1,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const printer = (id: string, name: string, offsetX = 0): PrinterProfile => ({
  id,
  accountId: ACCOUNT,
  name,
  offsetX,
  offsetY: 0,
  scaleX: 100,
  scaleY: 100,
  rowVersion: 1,
  createdAt: at,
  updatedAt: at,
});

function withSetup(): MockState {
  const state = ownerScenario();
  state.capture.labelTemplates = [
    sheet('01926f00-0000-7000-8000-0000000e1001', 'Hall cupboard sheet'),
    sheet('01926f00-0000-7000-8000-0000000e1002', 'Tiny cupboard labels', {
      cols: 7,
      rows: 27,
      cell: { w: 25.4, h: 10 },
      margin: { top: 13.5, bottom: 13.5, left: 8.35, right: 8.35 }, // logical-css-ignore: the paper's own sides
    }),
  ];
  state.capture.printerProfiles = [
    printer('01926f00-0000-7000-8000-0000000e2001', 'Hall laser printer', -1.5),
    printer('01926f00-0000-7000-8000-0000000e2002', 'Study inkjet'),
  ];
  return state;
}

const rows = (name: string) =>
  within(screen.getByRole('region', { name })).queryAllByText(
    /Hall cupboard sheet|Tiny cupboard labels|Hall laser printer|Study inkjet/,
  );

describe('Account → Labels', () => {
  it('lists the sheet templates, filtered by what their labels print, from the URL', async () => {
    await renderApp(`/settings/account/labels?account=${ACCOUNT}`, { state: withSetup() });
    await screen.findByText('Hall cupboard sheet');
    expect(screen.getByText('Tiny cupboard labels')).toBeTruthy();
    expectLogicalOnly();
  });

  it('a filter in the URL narrows the list: short ID only', async () => {
    await renderApp(`/settings/account/labels?account=${ACCOUNT}&f.content=code`, {
      state: withSetup(),
    });
    await screen.findByText('Tiny cupboard labels');
    expect(screen.queryByText('Hall cupboard sheet')).toBeNull();
  });

  it('the printers have their own tab, search and filter', async () => {
    await renderApp(`/settings/account/labels?account=${ACCOUNT}&show=printers&f.corrected=yes`, {
      state: withSetup(),
    });
    await screen.findByText('Hall laser printer');
    expect(screen.queryByText('Study inkjet')).toBeNull();
    expect(screen.getByText(/^Moved .+ across, .+ down$/)).toBeTruthy();
    await waitFor(() => expect(rows('Printers')).toHaveLength(1));
  });

  it('a new template saves only once its figures add up, then shows in the list', async () => {
    const state = withSetup();
    const { user } = await renderApp(`/settings/account/labels?account=${ACCOUNT}`, { state });
    await user.click(await screen.findByRole('button', { name: 'New sheet template' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Garage shelf sheet');
    const fill = async (label: string, value: string) => {
      const field = screen.getByRole('textbox', { name: label });
      await user.clear(field);
      await user.type(field, `${value}{Tab}`);
    };
    for (const [label, value] of [
      ['Columns', '3'],
      ['Rows', '8'],
      ['Label width', '70'],
      ['Label height', '37'],
      ['Top margin', '0.5'],
      ['Bottom margin', '0.5'],
      ['Left margin', '0'],
      ['Right margin', '2'],
    ] as const) {
      await fill(label, value);
    }
    expect(screen.getByText("The figures don't add up")).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(state.capture.labelTemplates).toHaveLength(2);
    await fill('Right margin', '0');
    expect(screen.getByText('The figures add up to the page.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Garage shelf sheet');
    expect(state.capture.labelTemplates).toHaveLength(3);
  });
});
