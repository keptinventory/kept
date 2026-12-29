/**
 * Numbers typed in German (a decimal-comma language): "1,875" is one and seven eighths and "1.000"
 * is one thousand, in the edit form's number fields and quantity, the sheet's quantity cell and the
 * create sheet's quantity. A number field shows its value the same way, so saving it unchanged, or
 * adding a value beside it, keeps it.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { ResolvedField } from '@/api/inventory/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import type { MockApi } from '@/api/mock/server';
import { findHeading, renderApp } from '@/test/app';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 20_000 });

const TV = INV_IDS.thing.tv;

const patches = (mock: MockApi, id: string) =>
  mock.calls.filter((c) => c.method === 'PATCH' && c.path === p.thing(id));

const numberField = (key: string, label: string, repeatable: boolean, sort: number) =>
  ({
    id: `01926f00-0000-7000-8000-0000000fb6${sort}`,
    key,
    label,
    labelKey: null,
    kind: 'number',
    unit: null,
    options: null,
    repeatable,
    required: false,
    secret: false,
    sort,
    archivedAt: null,
    source: { typeId: 'none', via: 'own' },
    rowVersion: 1,
  }) as ResolvedField;

/** The TV with a number field at 1.875 and a repeatable one at [1.875, 2]. */
function withNumbers(): MockState {
  const state = ownerScenario();
  const thing = state.inventory.things.find((t) => t.id === TV);
  if (!thing) throw new Error('fixture');
  thing.fields = [
    ...thing.fields,
    numberField('depth', 'Depth', false, 90),
    numberField('lengths', 'Lengths', true, 91),
  ];
  thing.custom = { ...thing.custom, depth: 1.875, lengths: [1.875, 2] };
  return state;
}

async function openEditInGerman(state: MockState = withNumbers()) {
  const r = await renderApp(`/t/${TV}`, { state, locale: 'de' });
  await findHeading('Samsung TV, 55″');
  await r.user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
  const input = await screen.findByRole('textbox', { name: 'Depth' });
  const form = input.closest('form');
  if (!form) throw new Error('not in a form');
  const save = () => r.user.click(within(form).getByRole('button', { name: 'Speichern' }));
  return { ...r, form, save };
}

describe('the edit form in German', () => {
  it('shows a number with a decimal comma, and saving it unchanged sends nothing for it', async () => {
    const { user, mock, form, save } = await openEditInGerman();
    expect(within(form).getByRole('textbox', { name: 'Depth' })).toHaveValue('1,875');
    expect(within(form).getByRole('textbox', { name: 'Lengths' })).toHaveValue('1,875, 2');
    const name = within(form).getByRole('textbox', { name: 'Name' });
    await user.type(name, ' 2');
    await save();
    await waitFor(() => expect(patches(mock, TV)).toHaveLength(1));
    expect(patches(mock, TV)[0]?.body).toEqual({ name: 'Samsung TV, 55″ 2' });
  });

  it('reads "1,875" as one and seven eighths and "1.000" as a thousand', async () => {
    const { user, mock, form, save } = await openEditInGerman();
    const depth = within(form).getByRole('textbox', { name: 'Depth' });
    await user.clear(depth);
    await user.type(depth, '1.000');
    const lengths = within(form).getByRole('textbox', { name: 'Lengths' });
    await user.type(lengths, ', 3,5');
    await user.tab();
    await save();
    await waitFor(() => expect(patches(mock, TV)).toHaveLength(1));
    expect(patches(mock, TV)[0]?.body).toEqual({
      custom: { depth: 1000, lengths: [1.875, 2, 3.5] },
    });
  });

  it('refuses a number it can’t tell apart rather than guess', async () => {
    const { user, mock, form, save } = await openEditInGerman();
    const depth = within(form).getByRole('textbox', { name: 'Depth' });
    await user.clear(depth);
    await user.type(depth, '0.125');
    await save();
    expect(await within(form).findByText('Gib eine Zahl ein.')).toBeInTheDocument();
    expect(patches(mock, TV)).toHaveLength(0);
  });

  it('reads a quantity of "1.000" as a thousand', async () => {
    // The TV is one of a kind (its quantity is fixed): the lights have a quantity to edit.
    const lights = INV_IDS.thing.lights;
    const { user, mock } = await renderApp(`/t/${lights}`, { locale: 'de' });
    await findHeading('Christmas lights');
    await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    const quantity = await screen.findByRole('textbox', { name: 'Menge' });
    const form = quantity.closest('form');
    if (!form) throw new Error('not in a form');
    await user.clear(quantity);
    await user.type(quantity, '1.000');
    await user.click(within(form).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(patches(mock, lights)).toHaveLength(1));
    expect(patches(mock, lights)[0]?.body).toEqual({ quantity: 1000 });
  });
});

describe('the sheet in German', () => {
  const DESKTOP = ['(min-width: 768px)', '(min-width: 1024px)'];
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: DESKTOP.includes(q),
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads a quantity cell of "1.000" as a thousand', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}?view=table`, { locale: 'de' });
    const grid = await screen.findByRole('grid');
    // The batteries: the kettle is one of a kind, its quantity fixed at one.
    await within(grid).findByText('AA batteries');
    const headers = within(grid).getAllByRole('columnheader');
    const column = headers.findIndex((h) => h.textContent?.startsWith('Menge'));
    const row = within(grid)
      .getAllByRole('row')
      .find((r) => within(r).queryByText('AA batteries'));
    if (!row || column < 0) throw new Error('no quantity cell');
    await user.click(within(row).getAllByRole('gridcell')[column] as HTMLElement);
    await user.keyboard('1.000{Enter}');
    await user.click(screen.getByRole('button', { name: '1 Änderung speichern' }));
    await waitFor(() => expect(mock.lastCall('POST', p.thingsBulkEdit)).toBeTruthy());
    expect(mock.lastCall('POST', p.thingsBulkEdit)?.body).toEqual({
      edits: [
        { id: INV_IDS.thing.batteries, rowVersion: expect.any(Number), set: { quantity: 1000 } },
      ],
    });
  });
});

describe('the create sheet in German', () => {
  it('reads a quantity of "1.000" as a thousand', async () => {
    const { user, mock } = await renderApp(`/t/${INV_IDS.thing.cableBox}`, { locale: 'de' });
    await findHeading('Cable box');
    await user.click(screen.getByRole('button', { name: 'Gegenstand hinzufügen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gegenstand hinzufügen' });
    await user.type(within(dialog).getByLabelText('Name'), 'Kabelbinder');
    const quantity = within(dialog).getByLabelText('Menge');
    await user.clear(quantity);
    await user.type(quantity, '1.000');
    await user.click(within(dialog).getByRole('button', { name: 'Hinzufügen' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.things)?.body).toMatchObject({
        name: 'Kabelbinder',
        quantity: 1000,
      }),
    );
  });
});
