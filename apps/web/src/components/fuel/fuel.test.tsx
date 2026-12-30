/**
 * Fuel and charging: the summary with the designs' Corolla numbers, imperial units as
 * mpg, `whyNone` in words for each reason, Log fuel full and partial (the request body, the
 * Idempotency-Key, a backwards odometer refused with the neighbour), the list's filter in the URL,
 * the viewer (litres and consumption, no money, no Log fuel), Fuel off, offline, and Arabic. Edit
 * a fill (#740): the sheet filled in, only what changed sent with If-Match, who may, and Undo.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { ensureVehiclesSeeded } from '@/api/vehicles/mock';
import { acceptedReadings, COROLLA, vehiclesOf } from '@/api/vehicles/mock/state';
import { vehiclePaths } from '@/api/vehicles/paths';
import type { CreateFuelBody, FuelSummary } from '@/api/vehicles/types';
import { toastQueue } from '@/components/ui/toast';
import { setRegion } from '@/lib/prefs';
import { expectLogicalOnly } from '@/test/render';
import { renderThingPart } from '@/test/thing-part';
import { VehicleFuel } from './fuel-tab';

vi.setConfig({ testTimeout: 20_000 });

function seeded(patch?: (s: MockState) => void): MockState {
  const s = ownerScenario();
  ensureVehiclesSeeded(s);
  patch?.(s);
  return s;
}
const garage = (s: MockState) => {
  const g = s.locations.find((l) => l.id === IDS.garage);
  if (!g) throw new Error('fixture');
  return g;
};
const render = (
  state = seeded(),
  opts: Omit<Parameters<typeof renderThingPart>[1], 'thingId' | 'state'> = {},
) =>
  renderThingPart(<VehicleFuel />, { thingId: COROLLA.thing, state, digits: 'western', ...opts });

afterEach(() => {
  vi.unstubAllGlobals();
  for (const t of toastQueue.visibleToasts) toastQueue.close(t.key);
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('the Fuel tab', () => {
  it("shows the board's figures: 7.3 L/100 km over the last 5 full fills, cost per km and a month", async () => {
    await render();
    const card = await screen.findByRole('region', { name: 'Fuel' });
    expect(await within(card).findByText('7.3 L/100 km')).toBeInTheDocument();
    expect(within(card).getByText('the last 5 full fills')).toBeInTheDocument();
    expect(within(card).getByText('fuel only')).toBeInTheDocument();
    expect(within(card).getByText(/EGP.*\/km/)).toBeInTheDocument();
    expect(within(card).getByText(/^≈ EGP/)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Log fuel' })).toBeEnabled();
  });

  it('reads consumption in mpg for a reader on imperial units, the fills as stored', async () => {
    await render(
      seeded((s) => {
        // A copy: the fixtures share one profile object between scenarios.
        s.me.profile = { ...s.me.profile, units: 'imperial' };
      }),
    );
    const card = await screen.findByRole('region', { name: 'Fuel' });
    expect(await within(card).findByText(/^\d+\.\d mpg$/)).toBeInTheDocument();
    expect(within(card).queryByText(/L\/100 km/)).toBeNull();
    // The fills keep their litres.
    const list = await screen.findByRole('list', { name: 'Fills and charges' });
    expect(within(list).getAllByText(/ L$/).length).toBeGreaterThan(0);
  });

  it.each([
    ['too_few_full_fills', 'Consumption needs two full fills with odometer readings.'],
    ['missed_fill', /A missed fill-up breaks the count/],
    ['mixed_units', /two full fills in the same unit/],
    ['no_readings', /needs the odometer on the fills/],
  ] as const)('says why there is no consumption: %s', async (why, words) => {
    const summary: FuelSummary = {
      byUnit: [{ unit: 'L', consumption: null, whyNone: why, trend: [] }],
    };
    await render(seeded(), {
      setup: (mock) => mock.on('GET', vehiclePaths.thingFuelSummary(':id'), () => summary),
    });
    const card = await screen.findByRole('region', { name: 'Fuel' });
    expect(await within(card).findByText(words)).toBeInTheDocument();
  });

  it('logs a full fill with its cost, station and odometer, once, with an Idempotency-Key', async () => {
    const { user, mock } = await render();
    await user.click(await screen.findByRole('button', { name: 'Log fuel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Log fuel' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Amount, Litres' }), '40');
    await user.type(within(dialog).getByRole('textbox', { name: 'Cost' }), '960');
    await user.type(within(dialog).getByRole('textbox', { name: 'Odometer, km' }), '52700');
    await user.type(within(dialog).getByRole('combobox', { name: 'Station' }), 'Corniche Station');
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const call = mock.lastCall('POST', vehiclePaths.thingFuel(COROLLA.thing));
    const body = call?.body as CreateFuelBody;
    expect(body).toMatchObject({
      amount: '40',
      unit: 'L',
      isFull: true,
      cost: '960',
      currency: 'EGP',
      vendor: { name: 'Corniche Station' },
      reading: { value: '52700' },
    });
    expect(body.missedBefore).toBeUndefined();
    expect(call?.headers['idempotency-key']).toBe(body.id);
    expect(await screen.findByText('Fuel logged')).toBeInTheDocument();
  });

  it.each([
    ['imperial', 'Amount, US gallons'],
    ['metric', 'Amount, Litres'],
  ] as const)('starts a first fill in the reader’s units: %s (#859)', async (units, amount) => {
    const { user } = await render(
      seeded((s) => {
        s.me.profile = { ...s.me.profile, units };
      }),
      {
        setup: (mock) =>
          mock.on('GET', vehiclePaths.thingFuel(':id'), () => ({ items: [], next_cursor: null })),
      },
    );
    await user.click(
      (await screen.findAllByRole('button', { name: 'Log fuel' }))[0] as HTMLElement,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Log fuel' });
    expect(within(dialog).getByRole('textbox', { name: amount })).toBeInTheDocument();
  });

  it('logs a partial fill after a missed fill-up', async () => {
    const { user, mock } = await render();
    await user.click(await screen.findByRole('button', { name: 'Log fuel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Log fuel' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Amount, Litres' }), '15.5');
    await user.click(within(dialog).getByRole('radio', { name: 'Partial' }));
    await user.click(
      within(dialog).getByRole('switch', { name: 'I missed a fill-up before this one' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const body = mock.lastCall('POST', vehiclePaths.thingFuel(COROLLA.thing))?.body;
    expect(body).toMatchObject({ amount: '15.5', isFull: false, missedBefore: true });
  });

  it('refuses an odometer lower than the reading before it, with the neighbour, nothing saved', async () => {
    const state = seeded();
    // The neighbour is the latest reading taken by now: the fills are on fixed dates and Home's
    // fixture readings are days ago, so which one it is depends on today's date.
    const now = new Date().toISOString();
    const before = acceptedReadings(state, COROLLA.meter)
      .filter((r) => r.takenAt <= now)
      .at(-1);
    const named = Number(before?.value).toLocaleString('en');
    const { user } = await render(state);
    await user.click(await screen.findByRole('button', { name: 'Log fuel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Log fuel' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Amount, Litres' }), '30');
    await user.type(within(dialog).getByRole('textbox', { name: 'Odometer, km' }), '40000');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(`Lower than the reading before it (${named} km)`, {
        exact: false,
      }),
    ).toBeInTheDocument();
  });

  it('filters the fills by the URL: partial only', async () => {
    await render(seeded(), { search: '?f.full=0' });
    const list = await screen.findByRole('list', { name: 'Fills and charges' });
    await waitFor(() => expect(within(list).getAllByText('Partial')).toHaveLength(1));
    expect(within(list).queryByText('Full')).toBeNull();
  });

  it('shows a viewer the litres and consumption, never the money, and no Log fuel', async () => {
    await render(seeded((s) => (garage(s).role = 'viewer')));
    const card = await screen.findByRole('region', { name: 'Fuel' });
    await waitFor(() => expect(card.textContent).toMatch(/Hidden in this location/));
    expect(await within(card).findByText('7.3 L/100 km')).toBeInTheDocument();
    expect(within(card).queryByText(/EGP/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Log fuel' })).toBeNull();
    const list = await screen.findByRole('list', { name: 'Fills and charges' });
    expect(within(list).queryByText(/EGP/)).toBeNull();
  });

  it('says Fuel & charging is off in this location, with Turn on for an owner', async () => {
    await render(
      seeded((s) => {
        const g = garage(s);
        g.modules = g.modules.filter((m) => m !== 'fuel');
        if (g.effectiveModules) g.effectiveModules = g.effectiveModules.filter((m) => m !== 'fuel');
      }),
    );
    expect(await screen.findByText(/Off in this location/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turn on' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log fuel' })).toBeNull();
  });

  it('offline, Log fuel is off and says why', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await render();
    expect(await screen.findByRole('button', { name: 'Log fuel' })).toBeDisabled();
    expect(screen.getByText('Needs a connection: it has money.')).toBeInTheDocument();
  });

  it('reads right to left in Arabic, with the charts drawn left to right by geometry', async () => {
    await render(seeded(), { locale: 'ar', digits: 'eastern' });
    const list = await screen.findByRole('list', { name: /.+/ });
    expect(list).toBeInTheDocument();
    await waitFor(() =>
      expect(document.querySelectorAll('svg[role="group"]').length).toBeGreaterThan(0),
    );
    for (const svg of document.querySelectorAll<SVGElement>('svg[role="group"]'))
      expect(svg.style.direction).toBe('ltr');
    expect(document.body.textContent).toMatch(/[٠-٩]/);
    expectLogicalOnly();
  });
});

describe('Edit a fill (#740)', () => {
  type User = Awaited<ReturnType<typeof render>>['user'];
  /** The Corolla's fills, newest first, as the list shows them: the first is Ibrahim's. */
  const fillsOf = (s: MockState) =>
    vehiclesOf(s)
      .fills.filter((f) => f.thingId === COROLLA.thing)
      .sort((a, b) => b.takenAt.localeCompare(a.takenAt));
  const newest = (s: MockState) => {
    const f = fillsOf(s)[0];
    if (!f) throw new Error('fixture');
    return f;
  };
  const rows = async () =>
    within(await screen.findByRole('list', { name: 'Fills and charges' })).findAllByRole(
      'listitem',
    );
  /** A row's Edit, from its More menu (the phone's), and the sheet it opens. */
  const openEdit = async (user: User, index = 0) => {
    const row = (await rows())[index] as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'More' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    return within(await screen.findByRole('dialog', { name: 'Edit the fill' }));
  };
  const retype = async (user: User, field: HTMLElement, text: string) => {
    await user.clear(field);
    await user.type(field, text);
  };
  const patched = (mock: Awaited<ReturnType<typeof render>>['mock'], id: string) =>
    mock.lastCall('PATCH', vehiclePaths.fuelEntry(id));

  it('opens the sheet filled in; Save sends only what changed with If-Match, and Undo puts it back', async () => {
    const state = seeded();
    const fill = newest(state);
    Object.assign(fill, { note: 'Full tank', rowVersion: 3 });
    const { amount } = fill;
    const { user, mock } = await render(state);
    const form = await openEdit(user);
    const field = (name: string) => form.getByRole('textbox', { name });
    expect(field('Amount, Litres')).toHaveValue(String(Number(amount)));
    expect(field('Cost')).toHaveValue(String(Number(fill.cost)));
    expect(field('Odometer, km')).toHaveValue('52541');
    expect(field('Note')).toHaveValue('Full tank');
    expect(form.getByRole('combobox', { name: 'Station' })).toHaveValue('Ring Road Station');
    expect(form.getByRole('radio', { name: 'Full tank' })).toBeChecked();
    await retype(user, field('Amount, Litres'), '12.5');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Fuel changed')).toBeInTheDocument();
    expect(patched(mock, fill.id)?.body).toEqual({ amount: '12.5' });
    expect(patched(mock, fill.id)?.headers['if-match']).toMatch(/3/);
    expect(mock.lastCall('POST', vehiclePaths.thingFuel(COROLLA.thing))).toBeUndefined();
    expect(await within((await rows())[0] as HTMLElement).findByText('12.5 L')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(newest(state).amount).toBe(amount));
  });

  it('sends every field that changed: the fill, the station, the cost, the odometer and the note', async () => {
    const state = seeded();
    const fill = newest(state);
    // Home's fixture readings are days ago, so whether one follows the fill depends on today's date.
    const odo = state.inventory.readings;
    odo[COROLLA.meter] = (odo[COROLLA.meter] ?? []).filter((r) => r.takenAt <= fill.takenAt);
    const { user, mock } = await render(state);
    const form = await openEdit(user);
    const field = (name: string) => form.getByRole('textbox', { name });
    await user.click(form.getByRole('radio', { name: 'Partial' }));
    await user.click(form.getByRole('switch', { name: 'I missed a fill-up before this one' }));
    await retype(user, field('Cost'), '700.25');
    await retype(user, field('Odometer, km'), '52542');
    await retype(user, form.getByRole('combobox', { name: 'Station' }), 'Corniche Station');
    await user.keyboard('{Escape}');
    await user.type(field('Note'), 'Read it again');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(patched(mock, fill.id)?.body).toEqual({
      isFull: false,
      missedBefore: true,
      cost: '700.25',
      vendor: { name: 'Corniche Station' },
      reading: { value: '52542' },
      note: 'Read it again',
    });
  });

  it('clears the cost, the station and the note when they are emptied', async () => {
    const state = seeded();
    const fill = newest(state);
    fill.note = 'Full tank';
    const { user, mock } = await render(state);
    const form = await openEdit(user);
    await user.clear(form.getByRole('textbox', { name: 'Cost' }));
    await user.clear(form.getByRole('combobox', { name: 'Station' }));
    await user.keyboard('{Escape}');
    await user.clear(form.getByRole('textbox', { name: 'Note' }));
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(patched(mock, fill.id)?.body).toEqual({ cost: null, vendor: null, note: null });
    const row = (await rows())[0] as HTMLElement;
    await waitFor(() => expect(within(row).queryByText(/Ring Road/)).toBeNull());
  });

  it('asks for the odometer again when it is emptied: a fill keeps its reading', async () => {
    const state = seeded();
    const fill = newest(state);
    const { user, mock } = await render(state);
    const form = await openEdit(user);
    await user.clear(form.getByRole('textbox', { name: 'Odometer, km' }));
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findByText('Enter a number, like 52340.')).toBeInTheDocument();
    expect(patched(mock, fill.id)).toBeUndefined();
  });

  it('Save with nothing changed sends nothing', async () => {
    const state = seeded();
    const fill = newest(state);
    const { user, mock } = await render(state);
    const form = await openEdit(user);
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(patched(mock, fill.id)).toBeUndefined();
    expect(screen.queryByText('Fuel changed')).toBeNull();
  });

  it('keeps the receipt it has unless another is picked', async () => {
    const state = seeded();
    const fill = fillsOf(state)[1];
    if (!fill?.receipt) throw new Error('fixture');
    const { user, mock } = await render(state);
    const form = await openEdit(user, 1);
    expect(form.getByRole('button', { name: 'Replace the receipt' })).toBeInTheDocument();
    await user.type(form.getByRole('textbox', { name: 'Note' }), 'Checked.');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(patched(mock, fill.id)?.body).toEqual({ note: 'Checked.' }));
  });

  it('fills in the German way, and reads the numbers back the same', async () => {
    const state = seeded();
    const fill = newest(state);
    fill.amount = '38.125';
    fill.cost = '1250.5';
    const { user, mock } = await render(state);
    act(() => setRegion('DE'));
    const form = await openEdit(user);
    expect(form.getByRole('textbox', { name: 'Amount, Litres' })).toHaveValue('38,125');
    expect(form.getByRole('textbox', { name: 'Cost' })).toHaveValue('1250,5');
    await user.type(form.getByRole('textbox', { name: 'Note' }), 'Checked.');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(patched(mock, fill.id)?.body).toEqual({ note: 'Checked.' }));
  });

  it('refuses an odometer lower than the reading before it, on the field, the fill as it was', async () => {
    const state = seeded();
    const fill = newest(state);
    const { user } = await render(state);
    const form = await openEdit(user);
    await retype(user, form.getByRole('textbox', { name: 'Odometer, km' }), '40000');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(
      await form.findByText('Lower than the reading before it', { exact: false }),
    ).toBeInTheDocument();
    expect(acceptedReadings(state, COROLLA.meter).find((r) => r.id === fill.readingId)?.value).toBe(
      '52541',
    );
  });

  it('where money is hidden, an admin edits without the cost or the receipt, and neither is sent', async () => {
    const state = seeded((s) => {
      const g = garage(s);
      g.modules = g.modules.filter((m) => m !== 'money');
      if (g.effectiveModules) g.effectiveModules = g.effectiveModules.filter((m) => m !== 'money');
    });
    const fill = newest(state);
    const { user, mock } = await render(state);
    const form = await openEdit(user);
    expect(form.queryByRole('textbox', { name: 'Cost' })).toBeNull();
    expect(form.queryByRole('button', { name: /receipt/i })).toBeNull();
    await retype(user, form.getByRole('textbox', { name: 'Amount, Litres' }), '20');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(patched(mock, fill.id)?.body).toEqual({ amount: '20' }));
  });

  it('offers Edit to who logged it and to the admins: a member their own, a viewer none', async () => {
    const state = seeded((s) => (garage(s).role = 'member'));
    await render(state);
    const [mine, others] = await rows();
    expect(within(mine as HTMLElement).getByRole('button', { name: 'More' })).toBeInTheDocument();
    expect(within(others as HTMLElement).queryByRole('button', { name: 'More' })).toBeNull();
  });

  it('a viewer gets no actions on a fill', async () => {
    await render(seeded((s) => (garage(s).role = 'viewer')));
    for (const row of await rows())
      expect(within(row).queryByRole('button', { name: 'More' })).toBeNull();
  });
});
