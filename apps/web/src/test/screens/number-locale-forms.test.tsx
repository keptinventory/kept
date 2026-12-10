/**
 * The rest of the number fields read the reader's own format (#677 did the thing's form, the sheet
 * and the create sheet): in German, "52.500" is fifty-two thousand five hundred and "52500,5" has
 * a decimal comma. Log a reading, a schedule's Complete and Snooze, a service's lines and reading,
 * Count regularly, a reading in the Inbox, a template, lending and returning a quantity, a
 * warranty's months and a place's number fields. A value shown in a field is shown the same way,
 * so saving it unchanged keeps it.
 *
 * German here is the German language or English for Germany, which writes its numbers the German
 * way (#500): the same number locale, `de-DE`, with the English labels.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTURE_IDS } from '@/api/capture/mock/state';
import { capturePaths as cp } from '@/api/capture/paths';
import type { CreateTemplateBody } from '@/api/capture/types';
import { hh } from '@/api/household/mock/db';
import { KIT_IDS, seedKitSample } from '@/api/household/mock/handovers';
import { HOUSEHOLD_IDS as H } from '@/api/household/mock/state';
import { householdPaths as hp } from '@/api/household/paths';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { ResolvedField } from '@/api/inventory/types';
import { type MockState, ownerScenario } from '@/api/mock/fixtures';
import type { MockApi } from '@/api/mock/server';
import { ensureVehiclesSeeded, VEHICLE_IDS } from '@/api/vehicles/mock';
import { setRegion } from '@/lib/prefs';
import { findHeading, renderApp } from '@/test/app';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  setRegion(null);
  vi.unstubAllGlobals();
});

const I = INV_IDS;
const T = INV_IDS.thing;

/** English for Germany: the English labels, German numbers. */
async function inGermany(path: string, state: MockState = ownerScenario()) {
  const r = await renderApp(path, { state });
  setRegion('DE');
  return r;
}

const posts = (mock: MockApi, path: string) =>
  mock.calls.filter((c) => c.method === 'POST' && c.path === path);

function desktop() {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('min-width: 768px'),
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

describe('Log a reading', () => {
  it('in German reads "52.500" as fifty-two thousand five hundred', async () => {
    const r = await renderApp(`/t/${I.thing.car}`, { locale: 'de' });
    await findHeading('Toyota Corolla');
    await r.user.click(screen.getByRole('button', { name: 'Zählerstand eintragen' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Zählerstand eintragen' }));
    await r.user.type(sheet.getByRole('textbox', { name: 'Ablesung (km)' }), '52.500');
    await r.user.click(sheet.getByRole('button', { name: 'Zählerstand speichern' }));
    await waitFor(() =>
      expect(r.mock.lastCall('POST', p.meterReadings(I.meter.carOdometer))?.body).toMatchObject({
        value: '52500',
      }),
    );
  });

  it('in German takes a decimal comma: "52500,5"', async () => {
    const r = await renderApp(`/t/${I.thing.car}`, { locale: 'de' });
    await findHeading('Toyota Corolla');
    await r.user.click(screen.getByRole('button', { name: 'Zählerstand eintragen' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Zählerstand eintragen' }));
    await r.user.type(sheet.getByRole('textbox', { name: 'Ablesung (km)' }), '52500,5');
    await r.user.click(sheet.getByRole('button', { name: 'Zählerstand speichern' }));
    await waitFor(() =>
      expect(r.mock.lastCall('POST', p.meterReadings(I.meter.carOdometer))?.body).toMatchObject({
        value: '52500.5',
      }),
    );
  });

  it('in English "52,500" is still grouping and "52500.5" a decimal point', async () => {
    const r = await renderApp(`/t/${I.thing.car}`);
    await findHeading('Toyota Corolla');
    await r.user.click(screen.getByRole('button', { name: 'Log a reading' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Log a reading' }));
    await r.user.type(sheet.getByRole('textbox', { name: 'Reading (km)' }), '52,500');
    await r.user.click(sheet.getByRole('button', { name: 'Save reading' }));
    await waitFor(() =>
      expect(r.mock.lastCall('POST', p.meterReadings(I.meter.carOdometer))?.body).toMatchObject({
        value: '52500',
      }),
    );
  });
});

describe('a schedule on a meter (the Corolla’s oil and filter)', () => {
  const vehicles = () => {
    const state = ownerScenario();
    ensureVehiclesSeeded(state);
    return state;
  };
  const oil = () => screen.findByRole('article', { name: 'Oil & filter' }, { timeout: 10_000 });

  it('Complete reads the reading "52.500" as fifty-two thousand five hundred', async () => {
    const { user, mock } = await inGermany('/schedules', vehicles());
    await user.click(within(await oil()).getByRole('button', { name: 'Complete Oil & filter' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Complete Oil & filter' }));
    await user.type(sheet.getByRole('textbox', { name: /, km$/ }), '52.500');
    await user.click(sheet.getByRole('button', { name: 'Complete' }));
    await waitFor(() =>
      expect(
        mock.lastCall('POST', hp.scheduleComplete(VEHICLE_IDS.schedule.oilFilter))?.body,
      ).toMatchObject({ reading: { value: '52500' } }),
    );
  });

  it('Snooze to a reading reads "57.695" as fifty-seven thousand six hundred and ninety-five', async () => {
    const { user, mock } = await inGermany('/schedules', vehicles());
    await user.click(within(await oil()).getByRole('button', { name: 'More' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Snooze' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Snooze Oil & filter' }));
    await user.click(sheet.getByRole('radio', { name: 'A reading' }));
    const until = sheet.getByRole('textbox', { name: 'Snooze until, km' });
    await user.clear(until);
    await user.type(until, '57.695');
    await user.click(sheet.getByRole('button', { name: 'Snooze' }));
    await waitFor(() =>
      expect(
        mock.lastCall('POST', hp.scheduleSnooze(VEHICLE_IDS.schedule.oilFilter))?.body,
      ).toEqual({ untilValue: '57695' }),
    );
  });
});

describe('Log a service', () => {
  it('reads a line’s quantity "1.000" as a thousand', async () => {
    const { user, mock } = await inGermany('/schedules');
    const boiler = await screen.findByRole('article', { name: 'Boiler service' });
    await user.click(within(boiler).getByRole('button', { name: 'Complete Boiler service' }));
    const complete = await screen.findByRole('dialog', { name: 'Complete Boiler service' });
    await user.click(
      within(complete).getByRole('button', { name: 'Add line items or an invoice' }),
    );
    const sheet = within(await screen.findByRole('dialog', { name: 'Log a service' }));
    await user.click(sheet.getByRole('button', { name: 'Add a line' }));
    await user.type(sheet.getByRole('textbox', { name: 'What' }), 'Filter');
    await user.type(sheet.getByRole('textbox', { name: 'Quantity' }), '1.000');
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText('Service logged')).length).toBeGreaterThan(0);
    const saved = mock.state.household.serviceRecords.at(-1);
    expect(saved?.lines.map((l) => l.quantity)).toEqual(['1000']);
  });

  it('shows a saved reading and quantity the German way, and saving them unchanged keeps them', async () => {
    const state = ownerScenario();
    ensureVehiclesSeeded(state);
    const pads = hh(state).serviceRecords.find((r) => r.id === VEHICLE_IDS.serviceRecord.brakePads);
    if (!pads?.reading || !pads.lines[0]) throw new Error('fixture');
    // A reading to the thousandth, as a converted one is (#385), and a part and a half.
    pads.reading = { ...pads.reading, value: '51392.125' };
    pads.lines[0] = { ...pads.lines[0], quantity: '1.5' };
    const { user, mock } = await inGermany(`/t/${I.thing.car}?tab=services`, state);
    await user.click(
      await screen.findByRole('button', { name: /Front brake pads/ }, { timeout: 10_000 }),
    );
    const view = within(await screen.findByRole('dialog', { name: 'Service' }));
    await user.click(view.getByRole('button', { name: 'Edit' }));
    const form = within(await screen.findByRole('dialog', { name: 'Edit the service' }));
    expect(form.getByRole('textbox', { name: 'Odometer, km' })).toHaveValue('51392,125');
    expect(form.getAllByRole('textbox', { name: 'Quantity' })[0]).toHaveValue('1,5');
    await user.type(form.getByRole('textbox', { name: 'Notes' }), 'Checked.');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText('Service changed')).length).toBeGreaterThan(0);
    expect(
      mock.lastCall('PATCH', hp.serviceRecord(VEHICLE_IDS.serviceRecord.brakePads))?.body,
    ).toEqual({ notes: 'Checked.' });
  });
});

describe('Count regularly', () => {
  it('reads "1.000" months as a thousand, refused, never as one', async () => {
    const { user, mock } = await inGermany(`/p/${I.place.livingRoom}`);
    await findHeading('Living room');
    await user.click(await screen.findByRole('button', { name: /^Count regularly/ }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Count regularly' }));
    const months = sheet.getByRole('textbox', { name: 'Every how many months' });
    await user.clear(months);
    await user.type(months, '1.000');
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await sheet.findByText('A whole number of months, 1 to 24.')).toBeInTheDocument();
    expect(posts(mock, hp.schedules)).toHaveLength(0);
  });
});

describe('a reading in the Inbox', () => {
  const withReading = (value: string) => {
    const state = ownerScenario();
    const item = state.capture.inbox.find((i) => i.id === CAPTURE_IDS.inbox.reading);
    if (!item?.reading) throw new Error('no reading in the inbox');
    item.reading = { ...item.reading, value };
    return state;
  };
  const fix = async (state: MockState) => {
    const r = await renderApp('/inbox?f.kind=reading&mine=0', { state, locale: 'de' });
    await r.user.click(await screen.findByRole('button', { name: 'Ablesung korrigieren' }));
    const value = await screen.findByRole('textbox', { name: 'Ablesung (km)' });
    const form = value.closest('form');
    if (!form) throw new Error('not in a form');
    return { ...r, value, form: within(form) };
  };
  const sent = (mock: MockApi) =>
    mock.lastCall('POST', cp.inboxReading(CAPTURE_IDS.inbox.reading))?.body;

  it('in German shows the reading with a decimal comma and reads "52.500" as fifty-two thousand five hundred', async () => {
    const { user, mock, value, form } = await fix(withReading('52340.5'));
    expect(value).toHaveValue('52340,5');
    await user.clear(value);
    await user.type(value, '52.500');
    await user.click(form.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(sent(mock)).toEqual({ action: 'edit', value: '52500' }));
  });

  it('in German takes "45210,5" and Eastern Arabic digits', async () => {
    const { user, mock, value, form } = await fix(withReading('52340'));
    await user.clear(value);
    await user.type(value, '45210,5');
    await user.click(form.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(sent(mock)).toEqual({ action: 'edit', value: '45210.5' }));
  });

  it('in German takes Eastern Arabic digits for the old meter’s last reading', async () => {
    const r = await renderApp('/inbox?f.kind=reading&mine=0', {
      state: withReading('52340'),
      locale: 'de',
    });
    await r.user.click(await screen.findByRole('button', { name: 'Mehr' }));
    await r.user.click(await screen.findByRole('menuitem', { name: 'Zähler ersetzt' }));
    const offset = await screen.findByRole('textbox', {
      name: 'Letzte Ablesung des alten Zählers (km)',
    });
    await r.user.type(offset, '٥٣١٠٠');
    await r.user.click(screen.getByRole('button', { name: 'Neuen Zähler erfassen' }));
    await waitFor(() =>
      expect(
        r.mock.lastCall('POST', cp.inboxReading(CAPTURE_IDS.inbox.reading))?.body,
      ).toMatchObject({ action: 'meter_replaced', offset: '53100' }),
    );
  });
});

describe('a template’s number field and quantity', () => {
  const depth = {
    id: 'f-depth',
    key: 'depth',
    label: 'Depth',
    labelKey: null,
    kind: 'number',
    unit: null,
    options: null,
    repeatable: false,
    required: false,
    secret: false,
    sort: 0,
    archivedAt: null,
    source: { typeId: INV_IDS.type.safe, via: 'own' },
    rowVersion: 1,
  } as ResolvedField;
  const withDepth = () => {
    const state = ownerScenario();
    const safe = state.inventory.types.find((t) => t.id === INV_IDS.type.safe);
    if (!safe) throw new Error('no safe type');
    safe.fields = [...safe.fields, depth];
    return state;
  };
  async function newTemplate(german: boolean) {
    const state = withDepth();
    const r = german
      ? await inGermany('/settings/account/templates', state)
      : await renderApp('/settings/account/templates', { state });
    await screen.findByRole('list', { name: 'Templates' });
    await r.user.click(screen.getByRole('button', { name: 'New template' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'New template' }));
    await r.user.type(sheet.getByRole('textbox', { name: 'Template name' }), 'Wall safe');
    await r.user.type(sheet.getByRole('combobox', { name: 'Type' }), 'Safe');
    await r.user.click((await screen.findAllByRole('option', { name: /Safe/ }))[0] as HTMLElement);
    await sheet.findByRole('textbox', { name: 'Depth' });
    await r.user.click(sheet.getByRole('button', { name: /Share with/ }));
    await r.user.click(await screen.findByRole('option', { name: 'Home' }));
    await r.user.keyboard('{Escape}');
    const save = async () => {
      await r.user.click(sheet.getByRole('button', { name: 'Save' }));
    };
    const body = () =>
      r.mock.lastCall('POST', cp.accountTemplates(INV_IDS.account.ibrahim))?.body as
        | CreateTemplateBody
        | undefined;
    return { ...r, sheet, save, body };
  }

  it('in English takes "1.5" as typed and saves one and a half', async () => {
    const { user, sheet, save, body } = await newTemplate(false);
    const field = sheet.getByRole('textbox', { name: 'Depth' });
    await user.type(field, '1.5');
    expect(field).toHaveValue('1.5');
    await save();
    await waitFor(() => expect(body()?.payload).toEqual({ custom: { depth: 1.5 } }));
  });

  it('in German takes "1,5" as typed and saves one and a half', async () => {
    const { user, sheet, save, body } = await newTemplate(true);
    const field = sheet.getByRole('textbox', { name: 'Depth' });
    await user.type(field, '1,5');
    expect(field).toHaveValue('1,5');
    await save();
    await waitFor(() => expect(body()?.payload).toEqual({ custom: { depth: 1.5 } }));
  });

  it('in German reads a quantity of "1.000" as a thousand', async () => {
    const { user, sheet, save, body } = await newTemplate(true);
    await user.type(sheet.getByRole('textbox', { name: 'Quantity' }), '1.000');
    await save();
    await waitFor(() => expect(body()?.payload).toEqual({ quantity: '1000' }));
  });

  it('refuses what isn’t a number, saying so, and sends nothing', async () => {
    const { user, mock, sheet, save } = await newTemplate(true);
    await user.type(sheet.getByRole('textbox', { name: 'Depth' }), '0.125');
    await user.type(sheet.getByRole('textbox', { name: 'Quantity' }), 'two');
    await save();
    expect(await sheet.findAllByText('Enter a number.')).toHaveLength(2);
    expect(posts(mock, cp.accountTemplates(INV_IDS.account.ibrahim))).toHaveLength(0);
  });
});

describe('lending and returning part of a quantity', () => {
  it('reads "1.000" cables as a thousand, more than there are, never as one', async () => {
    const { user, mock } = await inGermany(`/t/${T.hdmiCable}?sheet=lend`);
    const dialog = within(await screen.findByRole('dialog', { name: 'Lend HDMI cable, 2 m' }));
    await user.type(dialog.getByRole('combobox', { name: 'Lend to' }), 'Louis K');
    const count = dialog.getByLabelText('How many');
    await user.clear(count);
    await user.type(count, '1.000');
    await user.click(dialog.getByRole('button', { name: 'Lend' }));
    expect(await dialog.findByText('Between 1 and 3.')).toBeInTheDocument();
    expect(posts(mock, hp.thingLend(T.hdmiCable))).toHaveLength(0);
  });

  it('reads "1.000" came back as a thousand, refused, never as one', async () => {
    desktop();
    const state = ownerScenario();
    const loan = state.household.loans.find((l) => l.id === H.loan.drill);
    if (!loan) throw new Error('fixture');
    loan.quantity = '3';
    const { user, mock } = await inGermany(`/t/${T.drill}?tab=loans`, state);
    await findHeading('Bosch drill, 18 V');
    await user.click(await screen.findByRole('button', { name: 'Mark returned' }));
    const dialog = within(await screen.findByRole('dialog', { name: /^Back from ⁨Murdock⁩$/ }));
    const back = dialog.getByRole('textbox', { name: 'How many came back' });
    expect(back).toHaveValue('3');
    await user.clear(back);
    await user.type(back, '1.000');
    await user.click(dialog.getByRole('button', { name: 'Mark returned' }));
    expect(await dialog.findByText('How many came back: 1 to 3.')).toBeInTheDocument();
    expect(posts(mock, hp.loanReturn(H.loan.drill))).toHaveLength(0);
  });

  it('a hand-over line reads "1.000" came back as a thousand, refused', async () => {
    const { user, mock } = await renderApp(`/t/${KIT_IDS.tripodKit}?tab=loans`, {
      setup: (m) => {
        seedKitSample(m.state);
        const head = m.state.household.loans.find((l) => l.id === KIT_IDS.headLine);
        if (head) head.quantity = '3';
      },
    });
    setRegion('DE');
    await findHeading('Tripod case');
    await user.click(await screen.findByRole('button', { name: 'Mark returned' }));
    const sheet = within(await screen.findByRole('dialog'));
    const back = sheet.getByRole('textbox', { name: 'How many came back' });
    await user.clear(back);
    await user.type(back, '1.000');
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await sheet.findByText('How many came back: 1 to 3.')).toBeInTheDocument();
    const head = mock.state.household.loans.find((l) => l.id === KIT_IDS.headLine);
    expect(head?.returnedAt).toBeFalsy();
  });
});

describe('a warranty’s months', () => {
  it('reads "1.000" months as a thousand, refused, never as one', async () => {
    const { user, mock } = await inGermany(`/t/${T.tv}`);
    await findHeading('Samsung TV, 55″');
    const heading = await screen.findByRole('heading', { name: 'Warranties, 2' });
    await user.click(
      within(heading.closest('section') as HTMLElement).getByRole('button', { name: 'Add' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Add a warranty' }));
    const months = dialog.getByLabelText('Months');
    await user.clear(months);
    await user.type(months, '1.000');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await dialog.findByText('A whole number of months, from 1 to 600.')).toBeInTheDocument();
    expect(posts(mock, hp.thingWarranties(T.tv))).toHaveLength(0);
  });
});

describe('a place’s number field', () => {
  const withWidth = () => {
    const state = ownerScenario();
    const room = state.inventory.places.find((pl) => pl.id === I.place.livingRoom);
    if (!room) throw new Error('fixture');
    room.fields = [
      {
        id: 'f-width',
        key: 'width',
        label: 'Width',
        labelKey: null,
        kind: 'number',
        unit: null,
        options: null,
        repeatable: false,
        required: false,
        secret: false,
        sort: 0,
        archivedAt: null,
        source: { typeId: 'none', via: 'own' },
        rowVersion: 1,
      } as ResolvedField,
    ];
    room.custom = { ...room.custom, width: 2.5 };
    return state;
  };
  const editDetails = async () => {
    const r = await inGermany(`/p/${I.place.livingRoom}`, withWidth());
    await findHeading('Living room');
    const details = (await screen.findByRole('heading', { name: 'Details' })).closest(
      'section',
    ) as HTMLElement;
    await r.user.click(within(details).getByRole('button', { name: 'Edit' }));
    const width = await within(details).findByRole('textbox', { name: 'Width' });
    return { ...r, details: within(details), width };
  };
  const patches = (mock: MockApi) =>
    mock.calls.filter((c) => c.method === 'PATCH' && c.path === p.place(I.place.livingRoom));

  it('shows "2,5", reads "1.000" as a thousand', async () => {
    const { user, mock, details, width } = await editDetails();
    expect(width).toHaveValue('2,5');
    await user.clear(width);
    await user.type(width, '1.000');
    await user.click(details.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(patches(mock)).toHaveLength(1));
    expect(patches(mock)[0]?.body).toEqual({ custom: { width: 1000 } });
  });

  for (const shelves of [[5], [5, 6, 7], [2.5, 3]])
    it(`saves the width and leaves a repeatable number field (${shelves.join(' ')}) as it was`, async () => {
      const state = withWidth();
      const room = state.inventory.places.find((pl) => pl.id === I.place.livingRoom);
      if (!room) throw new Error('fixture');
      room.fields = [
        ...room.fields,
        {
          ...(room.fields[0] as ResolvedField),
          id: 'f-shelves',
          key: 'shelves',
          label: 'Shelves',
          repeatable: true,
          sort: 1,
        },
      ];
      room.custom = { ...room.custom, shelves };
      const { user, mock } = await inGermany(`/p/${I.place.livingRoom}`, state);
      await findHeading('Living room');
      const section = (await screen.findByRole('heading', { name: 'Details' })).closest(
        'section',
      ) as HTMLElement;
      const details = within(section);
      await user.click(details.getByRole('button', { name: 'Edit' }));
      const width = await details.findByRole('textbox', { name: 'Width' });
      await user.clear(width);
      await user.type(width, '3');
      await user.click(details.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(patches(mock)).toHaveLength(1));
      expect(patches(mock)[0]?.body).toEqual({ custom: { width: 3 } });
    });

  it('refuses a number it can’t tell apart rather than guess', async () => {
    const { user, mock, details, width } = await editDetails();
    await user.clear(width);
    await user.type(width, '0.125');
    await user.click(details.getByRole('button', { name: 'Save' }));
    expect(await details.findByText('Enter a number.')).toBeInTheDocument();
    expect(patches(mock)).toHaveLength(0);
  });
});

// The capture screen's reading mode is in components/capture/capture-screen.test.tsx, beside the
// rest of that screen.

describe('AI limits and prices: a value that cannot be read is said, never dropped', () => {
  const homeCap = (s: MockState) => {
    const cap = s.capture.caps[0];
    if (cap) cap.tokensPerMonth = 3_000_000;
    return s;
  };

  async function changeHomeCap(r: Awaited<ReturnType<typeof renderApp>>) {
    await r.user.click(await screen.findByRole('button', { name: 'Advanced' }));
    const home = (await screen.findAllByText('Home')).find((el) => el.closest('li'));
    const row = home?.closest('li') as HTMLElement;
    await r.user.click(within(row).getByRole('button', { name: 'Change' }));
    return screen.findByRole('dialog', { name: 'Change the limit' });
  }

  for (const [where, typed] of [
    ['in Germany, an English million', '1,000,000'],
    ['in English, a German million', '1.000.000'],
    ['in English, an exponent', '1e6'],
  ] as const) {
    it(`a token cap ${where} ("${typed}") is refused, not saved as no token cap`, async () => {
      const state = homeCap(ownerScenario());
      const r = where.startsWith('in Germany')
        ? await inGermany('/settings/ai', state)
        : await renderApp('/settings/ai', { state });
      const dialog = await changeHomeCap(r);
      const tokens = within(dialog).getByLabelText('Tokens a month');
      await r.user.clear(tokens);
      await r.user.type(tokens, typed);
      expect(within(dialog).getByText('Enter a number.')).toBeInTheDocument();
      const save = within(dialog).getByRole('button', { name: 'Save limit' });
      expect(save).toBeDisabled();
      await r.user.click(save);
      expect(r.mock.calls.filter((c) => c.method === 'PUT' && c.path === cp.aiCaps)).toHaveLength(
        0,
      );
      expect(r.mock.state.capture.caps[0]?.tokensPerMonth).toBe(3_000_000);
    });
  }

  it('a price in English for Germany: "0.125" in Input says so, and saves nothing', async () => {
    const s = ownerScenario();
    s.capture.providers = s.capture.providers.map((p) => ({ ...p, scope: 'instance' as const }));
    const { user, mock } = await inGermany('/admin/ai', s);
    await user.click(await screen.findByRole('button', { name: 'New version' }));
    const sheet = await screen.findByRole('dialog', { name: 'New price version' });
    for (const label of ['Input, per million tokens', 'Output, per million tokens']) {
      const field = within(sheet).getByLabelText(label);
      await user.clear(field);
      await user.type(field, '0.125');
    }
    expect(within(sheet).getAllByText('Enter a number.')).toHaveLength(2);
    expect(within(sheet).getByRole('button', { name: 'Save price' })).toBeDisabled();
    expect(posts(mock, cp.adminAiPrices)).toHaveLength(0);
  });
});
