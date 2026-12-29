/**
 * A repeatable field in the edit form (#664): what is typed stays as typed while the field has
 * focus, spaces and commas included, and is split into its values when the field is left or the
 * form is saved. In a number field, a decimal comma is kept in every language that writes one.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { ResolvedField } from '@/api/inventory/types';
import { type MockState, ownerScenario } from '@/api/mock/fixtures';
import type { MockApi } from '@/api/mock/server';
import { type Locale, type Region, setRegion } from '@/lib/prefs';
import { findHeading, renderApp } from '@/test/app';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const TV = INV_IDS.thing.tv;
const LIGHTS = INV_IDS.thing.lights;

const patches = (mock: MockApi, id: string) =>
  mock.calls.filter((c) => c.method === 'PATCH' && c.path === p.thing(id));

/** A repeatable number field on `id`, labelled as written, so every language finds it. */
function withLengths(id: string): MockState {
  const state = ownerScenario();
  const thing = state.inventory.things.find((t) => t.id === id);
  if (!thing) throw new Error('fixture');
  const lengths: ResolvedField = {
    id: '01926f00-0000-7000-8000-0000000fb664',
    key: 'lengths',
    label: 'Lengths',
    labelKey: null,
    kind: 'number',
    unit: null,
    options: null,
    repeatable: true,
    required: false,
    secret: false,
    sort: 999,
    archivedAt: null,
    source: { typeId: thing.type?.id ?? 'none', via: 'own' },
    rowVersion: 1,
  } as ResolvedField;
  thing.fields = [...thing.fields, lengths];
  return state;
}

async function openEdit({
  id = TV,
  name = 'Samsung TV, 55″',
  state,
  locale = 'en',
  region,
  edit = 'Edit',
}: {
  id?: string;
  name?: string;
  state?: MockState;
  locale?: Locale;
  region?: Region;
  edit?: string;
} = {}) {
  const r = await renderApp(`/t/${id}`, { ...(state ? { state } : {}), locale });
  if (region) setRegion(region);
  await findHeading(name);
  await r.user.click(screen.getByRole('button', { name: edit }));
  // The field named, in the edit form (the page has other forms).
  const field = async (label: string) => {
    const input = await screen.findByRole('textbox', { name: label });
    const form = input.closest('form');
    if (!form) throw new Error('not in a form');
    return { input, form };
  };
  return { ...r, field };
}

describe('typing in a repeatable text field', () => {
  it('keeps spaces and commas while the field has focus', async () => {
    const { user, field } = await openEdit();
    const { input: macs } = await field('MAC address');
    await user.type(macs, 'Vitamin D3 25 mcg, Magnesium 200 mg,');
    expect(macs).toHaveFocus();
    expect(macs).toHaveValue('Vitamin D3 25 mcg, Magnesium 200 mg,');
  });

  it('leaving the field writes the values as a list', async () => {
    const { user, mock, field } = await openEdit();
    const { input: macs, form } = await field('MAC address');
    await user.type(macs, ' aa:01 ,, bb:02 ،cc:03 , ');
    await user.tab();
    expect(macs).not.toHaveFocus();
    expect(macs).toHaveValue('aa:01, bb:02, cc:03');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(patches(mock, TV)).toHaveLength(1));
    expect(patches(mock, TV)[0]?.body).toEqual({
      custom: { mac_address: ['aa:01', 'bb:02', 'cc:03'] },
    });
  });

  it('Save without leaving the field still sends the values as a list', async () => {
    const { user, mock, field } = await openEdit();
    const { input: macs } = await field('MAC address');
    await user.type(macs, 'Vitamin D3 25 mcg, Magnesium 200 mg{Enter}');
    await waitFor(() => expect(patches(mock, TV)).toHaveLength(1));
    expect(patches(mock, TV)[0]?.body).toEqual({
      custom: { mac_address: ['Vitamin D3 25 mcg', 'Magnesium 200 mg'] },
    });
  });

  it('Save and next sends the values as a list too', async () => {
    const { user, mock, field } = await openEdit({
      id: LIGHTS,
      name: 'Christmas lights',
      state: withLengths(LIGHTS),
    });
    await screen.findByText('1 of 2');
    const { input: lengths } = await field('Lengths');
    await user.type(lengths, '2.5, 10');
    await user.click(screen.getByRole('button', { name: 'Save and next' }));
    await findHeading('Winter scarves');
    expect(patches(mock, LIGHTS)[0]?.body).toEqual({ custom: { lengths: [2.5, 10] } });
  });
});

/** Each comma-decimal language's Edit button, from its catalogue. */
const COMMA_DECIMAL: { language: string; locale: Locale; region?: Region; edit: string }[] = [
  { language: 'de', locale: 'de', edit: 'Bearbeiten' },
  { language: 'es', locale: 'es', edit: 'Editar' },
  { language: 'fr', locale: 'fr', edit: 'Modifier' },
  { language: 'it', locale: 'it', edit: 'Modifica' },
  { language: 'pl', locale: 'pl', edit: 'Edytuj' },
  { language: 'uk', locale: 'uk', edit: 'Редагувати' },
  { language: 'vi', locale: 'vi', edit: 'Sửa' },
  // English for Germany writes its numbers the German way (#500).
  { language: 'en for Germany', locale: 'en', region: 'DE', edit: 'Edit' },
];

describe.each(COMMA_DECIMAL)('a repeatable number field in $language', (c) => {
  it('keeps a decimal comma: 2,5, 3,75 is two values', async () => {
    const { language: _, ...opts } = c;
    const { user, mock, field } = await openEdit({ ...opts, state: withLengths(TV) });
    const { input: lengths } = await field('Lengths');
    await user.type(lengths, '2,5, 3,75');
    expect(lengths).toHaveValue('2,5, 3,75');
    await user.tab();
    expect(lengths).toHaveValue('2,5, 3,75');
    await user.type(lengths, '{Enter}');
    await waitFor(() => expect(patches(mock, TV)).toHaveLength(1));
    expect(patches(mock, TV)[0]?.body).toEqual({ custom: { lengths: [2.5, 3.75] } });
  });
});

describe('a repeatable number field where the decimal mark is a point', () => {
  it('in English a comma still separates: 2.5, 1,5 is three values', async () => {
    const { user, mock, field } = await openEdit({ state: withLengths(TV) });
    const { input: lengths } = await field('Lengths');
    await user.type(lengths, '2.5, 1,5{Enter}');
    await waitFor(() => expect(patches(mock, TV)).toHaveLength(1));
    expect(patches(mock, TV)[0]?.body).toEqual({ custom: { lengths: [2.5, 1, 5] } });
  });

  it('in Arabic ٫ is the decimal mark and ، separates', async () => {
    const { user, mock, field } = await openEdit({
      state: withLengths(TV),
      locale: 'ar',
      edit: 'تعديل',
    });
    const { input: lengths } = await field('Lengths');
    await user.type(lengths, '٢٫٥، ٣{Enter}');
    await waitFor(() => expect(patches(mock, TV)).toHaveLength(1));
    expect(patches(mock, TV)[0]?.body).toEqual({ custom: { lengths: [2.5, 3] } });
  });
});
