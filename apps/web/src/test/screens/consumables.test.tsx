/**
 * Consumables: the AA batteries (12 left, keep at least
 * 16, in Home's kitchen) listed as low with Adjust; Adjust in Eastern digits with the Undo toast;
 * the viewer, module-off, offline and Arabic variants; the thing page's "Keep at least"; and
 * Home's "Low stock" row, last in the attention panel.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { pt } from '@/api/portability/mock/state';
import { parseAmount } from '@/components/consumables/stock.household';
import { FSI, PDI } from '@/lib/bidi';
import { expectLogicalOnly } from '@/test/render';
import { findHeading, renderApp } from '../app';

const BATTERIES = 'AA batteries';
/** The sheet's title, its name isolated (lib/bidi). */
const ADJUST = /^Adjust .AA batteries.$/;
const isolated = (before: string, name: string) => `${before} ${FSI}${name}${PDI}`;

afterEach(() => {
  vi.restoreAllMocks();
});

const row = (name = BATTERIES) => screen.findByRole('article', { name }, { timeout: 3000 });

function homeOff(state: MockState = ownerScenario()) {
  const home = state.locations.find((l) => l.id === IDS.home);
  if (!home) throw new Error('no Home');
  home.modules = home.modules.filter((m) => m !== 'consumables');
  if (home.effectiveModules)
    home.effectiveModules = home.effectiveModules.filter((m) => m !== 'consumables');
  return state;
}

describe('parsing a count', () => {
  it('takes Western and Eastern digits, and the Arabic decimal mark', () => {
    expect(parseAmount('20')).toBe(20);
    expect(parseAmount('٢٠')).toBe(20);
    expect(parseAmount('١٫٥')).toBe(1.5);
    expect(parseAmount('0')).toBe(0);
    expect(parseAmount('-1')).toBeNull();
    expect(parseAmount('a few')).toBeNull();
  });
});

describe('the consumables list', { timeout: 20_000 }, () => {
  it('lists the batteries as low, with what’s left, the minimum and where', async () => {
    await renderApp('/consumables', { digits: 'western' });
    await findHeading('Consumables');
    const batteries = within(await row());
    expect(batteries.getByText('Low')).toBeInTheDocument();
    expect(batteries.getByText(/12 left/)).toHaveTextContent(
      /^12 left.+keep at least 16.+Kitchen$/,
    );
    expect(batteries.getByRole('button', { name: `Adjust ${BATTERIES}` })).toBeEnabled();
  });

  it('adjusts the count in Eastern digits, with Undo', async () => {
    const { user, mock } = await renderApp('/consumables', { digits: 'western' });
    await user.click(within(await row()).getByRole('button', { name: `Adjust ${BATTERIES}` }));
    const sheet = await screen.findByRole('dialog', { name: ADJUST });
    const count = await within(sheet).findByRole('textbox', { name: 'How many are left' });
    expect(count).toHaveValue('12');
    await user.click(within(sheet).getByRole('button', { name: 'One more' }));
    expect(count).toHaveValue('13');
    await user.clear(count);
    await user.type(count, '٢٠');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    const thing = mock.state.inventory.things.find((t) => t.id === INV_IDS.thing.batteries);
    await waitFor(() => expect(thing?.quantity).toBe(20));
    expect(await screen.findByText(isolated('Adjusted', BATTERIES))).toBeVisible();
    // 20 is enough: no longer low.
    await waitFor(async () => expect(within(await row()).queryByText('Low')).toBeNull());
    expect(screen.getByText('Enough')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(thing?.quantity).toBe(12));
  });

  it('changes and removes the minimum from the same sheet', async () => {
    const { user, mock } = await renderApp('/consumables', { digits: 'western' });
    await user.click(within(await row()).getByRole('button', { name: `Adjust ${BATTERIES}` }));
    const sheet = await screen.findByRole('dialog', { name: ADJUST });
    const min = await within(sheet).findByRole('textbox', { name: 'Keep at least' });
    expect(min).toHaveValue('16');
    await user.clear(min);
    await user.type(min, '10');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(pt(mock.state).stockRules[0]?.minQuantity).toBe(10));
    expect(
      mock.lastCall('PUT', `/api/v1/things/${INV_IDS.thing.batteries}/stock-rule`)?.body,
    ).toEqual({ minQuantity: 10 });
  });

  it('a viewer sees the list and no Adjust', async () => {
    const state = ownerScenario();
    for (const l of state.locations) l.role = 'viewer';
    await renderApp('/consumables', { state });
    const batteries = within(await row());
    expect(batteries.queryByRole('button', { name: /Adjust/ })).toBeNull();
  });

  it('says so where the module is off', async () => {
    await renderApp('/consumables', { state: homeOff() });
    expect(
      await screen.findByText('Things you run out of is off in your locations'),
    ).toBeInTheDocument();
  });

  it('says so in the location chosen, with Turn on for its admins', async () => {
    await renderApp(`/consumables?f.location=${IDS.home}`, { state: homeOff() });
    expect(
      await screen.findByText('Things you run out of is off in this location'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turn on' })).toHaveAttribute(
      'href',
      `/settings/location/${IDS.home}/track`,
    );
  });

  it('offline, Adjust says it needs a connection', async () => {
    await renderApp('/consumables');
    await row();
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      window.dispatchEvent(new Event('offline'));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Needs a connection' })).toBeDisabled(),
      );
    } finally {
      offline.mockRestore();
      window.dispatchEvent(new Event('online'));
    }
  });

  it('reads right to left in Arabic, in Eastern digits', async () => {
    await renderApp('/consumables', { locale: 'ar' });
    const batteries = await row();
    expect(document.documentElement.dir).toBe('rtl');
    expect(batteries.textContent).toContain('١٢');
    expectLogicalOnly();
  });
});

/** The batteries at 2.5 with a minimum of 0.5: the decimal mark is on screen. */
function halves(): MockState {
  const state = ownerScenario();
  const thing = state.inventory.things.find((t) => t.id === INV_IDS.thing.batteries);
  const rule = pt(state).stockRules.find((r) => r.thingId === INV_IDS.thing.batteries);
  if (!thing || !rule) throw new Error('no batteries');
  thing.quantity = 2.5;
  rule.minQuantity = 0.5;
  return state;
}

/** Each language's labels, from its catalogue. */
const ADJUST_IN = [
  {
    locale: 'de',
    adjust: /anpassen$/,
    count: 'Wie viele noch da sind',
    min: 'Mindestens behalten',
    more: 'Eins mehr',
    save: 'Speichern',
    shown: ['2,5', '0,5', '3,5'],
    typed: '1,5',
  },
  {
    locale: 'fr',
    adjust: /^Ajuster/,
    count: 'Combien il en reste',
    min: 'Garder au moins',
    more: 'Un de plus',
    save: 'Enregistrer',
    shown: ['2,5', '0,5', '3,5'],
    typed: '1,5',
  },
  {
    locale: 'en',
    adjust: /^Adjust/,
    count: 'How many are left',
    min: 'Keep at least',
    more: 'One more',
    save: 'Save',
    shown: ['2.5', '0.5', '3.5'],
    typed: '1.5',
  },
  {
    locale: 'ar',
    adjust: /^تعديل/,
    count: 'كم تبقّى',
    min: 'الاحتفاظ بما لا يقل عن',
    more: 'واحد أكثر',
    save: 'حفظ',
    shown: ['٢٫٥', '٠٫٥', '٣٫٥'],
    typed: '١٫٥',
  },
] as const;

describe.each(ADJUST_IN)('Adjust in $locale keeps the decimal mark', { timeout: 20_000 }, (l) => {
  async function open() {
    const app = await renderApp('/consumables', { state: halves(), locale: l.locale });
    await app.user.click(within(await row()).getByRole('button', { name: l.adjust }));
    const sheet = await screen.findByRole('dialog');
    const count = await within(sheet).findByRole('textbox', { name: l.count });
    const min = within(sheet).getByRole('textbox', { name: l.min });
    return { ...app, sheet, count, min };
  }

  it(`shows ${l.shown[0]} and ${l.shown[1]}, and + gives ${l.shown[2]}`, async () => {
    const { user, sheet, count, min } = await open();
    expect(count).toHaveValue(l.shown[0]);
    expect(min).toHaveValue(l.shown[1]);
    await user.click(within(sheet).getByRole('button', { name: l.more }));
    expect(count).toHaveValue(l.shown[2]);
  });

  it('a new minimum alone leaves the count as it was', async () => {
    const { user, mock, sheet, min } = await open();
    await user.clear(min);
    await user.type(min, l.typed);
    await user.click(within(sheet).getByRole('button', { name: l.save }));
    await waitFor(() => expect(pt(mock.state).stockRules[0]?.minQuantity).toBe(1.5));
    expect(
      mock.lastCall('PUT', `/api/v1/things/${INV_IDS.thing.batteries}/stock-rule`)?.body,
    ).toEqual({ minQuantity: 1.5 });
    expect(mock.calls.filter((c) => c.path.endsWith('/adjust'))).toEqual([]);
    const thing = mock.state.inventory.things.find((t) => t.id === INV_IDS.thing.batteries);
    expect(thing?.quantity).toBe(2.5);
  });
});

describe('Keep at least on the thing page', { timeout: 20_000 }, () => {
  it('shows the minimum and Low, with Adjust', async () => {
    await renderApp(`/t/${INV_IDS.thing.batteries}`, { digits: 'western' });
    await findHeading(BATTERIES);
    const heading = await screen.findByRole(
      'heading',
      { name: 'Keep at least' },
      { timeout: 3000 },
    );
    const section = heading.closest('section') as HTMLElement;
    expect(within(section).getByText(/12 left/)).toBeInTheDocument();
    expect(within(section).getByText('Low')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: `Adjust ${BATTERIES}` })).toBeEnabled();
  });

  it('is absent where the module is off', async () => {
    await renderApp(`/t/${INV_IDS.thing.batteries}`, { state: homeOff() });
    await findHeading(BATTERIES);
    await screen.findByRole('heading', { name: 'Details' });
    expect(screen.queryByRole('heading', { name: 'Keep at least' })).toBeNull();
  });
});

describe('Home’s Low stock tile', { timeout: 20_000 }, () => {
  it('counts the batteries, last of the six tiles, and opens Consumables', async () => {
    await renderApp('/');
    const heading = await screen.findByRole('heading', { name: 'Needs you' }, { timeout: 3000 });
    const panel = heading.closest('section') as HTMLElement;
    const low = within(panel).getByRole('link', { name: /^Low stock/ });
    const fixed = within(panel)
      .getAllByRole('link')
      .map((r) => r.querySelector('[data-title]')?.textContent)
      .slice(0, 6);
    expect(fixed.at(-1)).toBe('Low stock');
    expect(low).toHaveAttribute('href', '/consumables?f.state=low');
    expect(low).not.toHaveAttribute('data-zero');
  });

  it('is hidden where the module is off', async () => {
    await renderApp('/', { state: homeOff() });
    const heading = await screen.findByRole('heading', { name: 'Needs you' }, { timeout: 3000 });
    const panel = heading.closest('section') as HTMLElement;
    expect(within(panel).queryByText('Low stock')).toBeNull();
  });
});
