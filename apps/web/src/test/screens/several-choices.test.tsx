/**
 * A "Several choices" field in the edit form (#820): the type's options in a drop-down that keeps
 * several, each chosen one removable by itself. Without options it stays a text box, as a
 * repeatable field of another kind is (repeatable-fields.test.tsx).
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { ResolvedField } from '@/api/inventory/types';
import { type MockState, ownerScenario } from '@/api/mock/fixtures';
import type { MockApi } from '@/api/mock/server';
import { ChoicesInput } from '@/components/things/choices-input';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly, renderUI } from '@/test/render';

vi.setConfig({ testTimeout: 15_000 });

const TV = INV_IDS.thing.tv;
const PORTS = ['USB-A', 'USB-C', 'Micro-USB', 'HDMI'];

const patches = (mock: MockApi) =>
  mock.calls.filter((c) => c.method === 'PATCH' && c.path === p.thing(TV));

function withPorts(value: string[] | undefined, options: string[] | null = PORTS): MockState {
  const state = ownerScenario();
  const thing = state.inventory.things.find((t) => t.id === TV);
  if (!thing) throw new Error('fixture');
  thing.fields = [
    ...thing.fields,
    {
      id: '01926f00-0000-7000-8000-0000000fb820',
      key: 'ports',
      label: 'Ports',
      labelKey: null,
      kind: 'multi_select',
      unit: null,
      options,
      repeatable: false,
      required: false,
      secret: false,
      sort: 999,
      archivedAt: null,
      source: { typeId: thing.type?.id ?? 'none', via: 'own' },
      rowVersion: 1,
    } as ResolvedField,
  ];
  if (value) thing.custom = { ...thing.custom, ports: value };
  return state;
}

async function openEdit(state: MockState) {
  const r = await renderApp(`/t/${TV}`, { state });
  await findHeading('Samsung TV, 55″');
  await r.user.click(screen.getByRole('button', { name: 'Edit' }));
  const save = async () => {
    const name = await screen.findByRole('textbox', { name: 'Name' });
    const form = name.closest('form') as HTMLFormElement;
    await r.user.click(within(form).getByRole('button', { name: 'Save' }));
  };
  return { ...r, save };
}

const box = () => screen.findByRole('combobox', { name: 'Ports' });
const chosen = () =>
  within(screen.getByRole('list', { name: 'Ports' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('a Several choices field', () => {
  it("lists the type's options, filters them as typed, and keeps several", async () => {
    const { user, mock, save } = await openEdit(withPorts(undefined));
    const input = await box();
    await user.click(input);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(PORTS);
    await user.type(input, 'usb');
    await waitFor(() =>
      expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
        'USB-A',
        'USB-C',
        'Micro-USB',
      ]),
    );
    await user.click(screen.getByRole('option', { name: 'USB-C' }));
    // Still open for the next one.
    await user.clear(input);
    await user.click(await screen.findByRole('option', { name: 'HDMI' }));
    await user.keyboard('{Escape}');
    expect(chosen()).toEqual(['USB-C', 'HDMI']);
    expectLogicalOnly();
    await save();
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { ports: ['USB-C', 'HDMI'] } });
  });

  it('a choice made just before Tab is kept and saved', async () => {
    const { user, mock, save } = await openEdit(withPorts(['USB-A']));
    await user.click(await box());
    await user.click(await screen.findByRole('option', { name: 'HDMI' }));
    await user.tab();
    expect(chosen()).toEqual(['USB-A', 'HDMI']);
    await save();
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { ports: ['USB-A', 'HDMI'] } });
  });

  it('tells a screen reader in the box what is chosen', async () => {
    await openEdit(withPorts(['USB-A', 'HDMI']));
    expect(await box()).toHaveAccessibleDescription('USB-A HDMI');
  });

  it('keeps what is being typed when the form is drawn again', async () => {
    const value = ['USB-A'];
    let redraw = (_: string) => {};
    function Field() {
      const [error, setError] = useState<string>();
      redraw = setError;
      return (
        <ChoicesInput
          label="Ports"
          options={PORTS}
          value={value}
          onChange={() => {}}
          id="ports"
          autoFocus={false}
          {...(error ? { errorMessage: error } : {})}
        />
      );
    }
    const { user } = await renderUI(<Field />);
    await user.click(await box());
    await user.keyboard('micro');
    act(() => redraw('This needs a value.'));
    expect(screen.getByText('This needs a value.')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('micro');
  });

  it('an option the type lists twice is offered and saved once', async () => {
    const { user, mock, save } = await openEdit(withPorts(undefined, ['HDMI', 'USB-C', 'HDMI']));
    await user.click(await box());
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['HDMI', 'USB-C']);
    await user.click(screen.getByRole('option', { name: 'HDMI' }));
    await user.keyboard('{Escape}');
    await save();
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { ports: ['HDMI'] } });
  });

  it('takes the chosen ones off one at a time, and the focus stays in the field', async () => {
    const { user, mock, save } = await openEdit(withPorts(['USB-A', 'USB-C', 'HDMI']));
    await box();
    expect(chosen()).toEqual(['USB-A', 'USB-C', 'HDMI']);
    await user.click(screen.getByRole('button', { name: 'Remove USB-C' }));
    expect(chosen()).toEqual(['USB-A', 'HDMI']);
    expect(screen.getByRole('button', { name: 'Remove HDMI' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove USB-A' })).toHaveFocus();
    await save();
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { ports: ['USB-A'] } });
  });

  it('the last one off empties the field', async () => {
    const { user, mock, save } = await openEdit(withPorts(['HDMI']));
    await user.click(await screen.findByRole('button', { name: 'Remove HDMI' }));
    expect(screen.queryByRole('list', { name: 'Ports' })).toBeNull();
    expect(await box()).toHaveFocus();
    await save();
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { ports: null } });
  });

  it('a value the type no longer offers is shown, and has to go before a change is saved', async () => {
    const { user, mock, save } = await openEdit(withPorts(['SCART', 'HDMI']));
    const input = await box();
    expect(chosen()).toEqual(['SCART', 'HDMI']);
    await user.click(input);
    await user.click(await screen.findByRole('option', { name: 'USB-C' }));
    await user.keyboard('{Escape}');
    expect(chosen()).toEqual(['SCART', 'HDMI', 'USB-C']);
    await save();
    expect(
      await screen.findByText('“SCART” is no longer a choice. Remove it to save.'),
    ).toBeInTheDocument();
    expect(patches(mock)).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Remove SCART' }));
    await save();
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { ports: ['HDMI', 'USB-C'] } });
  });

  it('without options it is a text box, its values separated by commas', async () => {
    const { user, mock } = await openEdit(withPorts(undefined, null));
    const input = await screen.findByRole('textbox', { name: 'Ports' });
    await user.type(input, 'USB-C, HDMI{Enter}');
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { ports: ['USB-C', 'HDMI'] } });
  });
});
