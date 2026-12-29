/**
 * The thing page's Details list only what has a value (#672, from discussion #183): no row for a
 * size, a last-seen date or a type that was never given, none for text that is only spaces, and
 * no Details at all when nothing is left. A value someone chose stays, even 0 or No. Writers keep
 * the Size row with "Add a size": the Edit form has no size, so it is the one way to give one.
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StoredThing } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import type { ResolvedField } from '@/api/inventory/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 15_000 });

const TV = INV_IDS.thing.tv;
const TV_NAME = 'Samsung TV, 55″';

/** A copy of the owner's demo with the TV changed, as a writer or as a viewer of Home. */
function withTv(patch: (tv: StoredThing) => void, role: 'owner' | 'viewer' = 'owner'): MockState {
  const state = ownerScenario();
  const tv = state.inventory.things.find((x) => x.id === TV);
  if (!tv) throw new Error('fixture');
  patch(tv);
  if (role === 'viewer') {
    const home = state.locations.find((l) => l.id === IDS.home);
    if (!home) throw new Error('fixture');
    home.role = 'viewer';
  }
  return state;
}

/** Nothing recorded: no type, no size, never seen, quantity 1, no custom values. */
function bare(tv: StoredThing) {
  Object.assign(tv, {
    type: null,
    fields: [],
    custom: {},
    archivedCustom: {},
    quantity: 1,
    brand: null,
    model: null,
    serial: null,
    barcode: null,
    colour: null,
    condition: null,
    size: null,
    rackAt: null,
    belongsTo: null,
    aliases: {},
    expiresOn: null,
    manualUrl: null,
    acquiredFrom: null,
    lastSeenAt: null,
    shortCode: null,
    notes: null,
  });
}

let fieldSort = 0;
function field(key: string, kind: ResolvedField['kind'], extra: Partial<ResolvedField> = {}) {
  fieldSort += 1;
  return {
    id: `f-${key}`,
    key,
    label: key,
    labelKey: null,
    kind,
    unit: null,
    options: null,
    repeatable: false,
    required: false,
    secret: false,
    sort: fieldSort,
    archivedAt: null,
    source: { typeId: 't-test', via: 'own' },
    rowVersion: 1,
    ...extra,
  } satisfies ResolvedField;
}

/** The Details list's row labels, in order (`details`: its name in the reader's language). */
function rows(details = 'Details') {
  const list = document.querySelector(`dl[aria-label="${details}"]`);
  if (!list) return [];
  return [...list.querySelectorAll(':scope > div > dt')].map((dt) => dt.textContent);
}

/** The value beside a row's label. */
function valueBeside(label: string) {
  const list = document.querySelector('dl[aria-label="Details"]');
  const dt = [...(list?.querySelectorAll(':scope > div > dt') ?? [])].find(
    (x) => x.textContent === label,
  );
  const dd = dt?.parentElement?.querySelector('dd');
  if (!(dd instanceof HTMLElement)) throw new Error(`no ${label} row`);
  return dd;
}

describe('Details: only fields with a value (#672)', () => {
  it('a thing with no size and no last-seen date has no such rows', async () => {
    const state = withTv((tv) => {
      tv.size = null;
      tv.lastSeenAt = null;
      tv.model = 'QE55';
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toContain('Model');
    expect(rows()).not.toContain('Size');
    expect(rows()).not.toContain('Last seen');
  });

  it('a size with neither box is no size', async () => {
    const state = withTv((tv) => {
      tv.size = {};
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toContain('Type');
    expect(rows()).not.toContain('Size');
  });

  it('a thing with those values shows them', async () => {
    const state = withTv((tv) => {
      tv.size = { outside: { w: 1230, d: 80, h: 720 } };
      tv.model = 'QE55';
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toEqual(expect.arrayContaining(['Type', 'Model', 'Size', 'Last seen']));
    expect(valueBeside('Model').textContent).toBe('QE55');
  });

  it('a writer keeps the Size row to add one: the Edit form has no size', async () => {
    const state = withTv((tv) => {
      tv.size = null;
    });
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toContain('Size');
    expect(within(valueBeside('Size')).getByRole('button', { name: 'Add a size' })).toBeVisible();
  });

  it('no type leaves no Type row, rather than "No type"', async () => {
    const state = withTv((tv) => {
      tv.type = null;
      tv.fields = [];
      tv.model = 'QE55';
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toContain('Model');
    expect(rows()).not.toContain('Type');
  });

  it('a quantity of 0 still shows', async () => {
    const state = withTv((tv) => {
      tv.quantity = 0;
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(valueBeside('Quantity').textContent).toBe('0');
  });

  it('text that is only spaces, and lists of nothing, leave no row', async () => {
    const state = withTv((tv) => {
      tv.model = '   ';
      tv.colour = ' ';
      tv.acquiredFrom = '  ';
      tv.aliases = { en: ['  ', ''] };
      tv.fields = [field('panel', 'text'), field('ports', 'text', { repeatable: true })];
      tv.custom = { panel: '   ', ports: ['', ' '] };
      tv.serial = 'SN-1';
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toContain('Serial number');
    for (const label of ['Model', 'Colour', 'Came from', 'Also called', 'panel', 'ports'])
      expect(rows()).not.toContain(label);
  });

  it('a type field left out for being blank counts among the empty ones', async () => {
    const state = withTv((tv) => {
      tv.fields = [
        field('panel', 'text'),
        field('ports', 'text', { repeatable: true }),
        field('stand', 'text'),
        field('hdmi_ports', 'number'),
      ];
      tv.custom = { panel: '   ', ports: ['', ' '], hdmi_ports: 4 };
    });
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toContain('hdmi_ports');
    expect(
      await screen.findByText('3 more fields for this type are empty. Edit to fill them in.'),
    ).toBeTruthy();
  });

  it('a value someone chose stays: No for a yes-or-no field, 0 for a number', async () => {
    const state = withTv((tv) => {
      tv.fields = [field('wall_mounted', 'boolean'), field('hdmi_ports', 'number')];
      tv.custom = { wall_mounted: false, hdmi_ports: 0 };
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(valueBeside('wall_mounted').textContent).toBe('No');
    expect(valueBeside('hdmi_ports').textContent).toBe('0');
  });

  it('with nothing recorded, there is no Details section and no empty box', async () => {
    const state = withTv(bare, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(screen.queryByRole('heading', { name: 'Details' })).toBeNull();
    expect(document.querySelector('dl[aria-label="Details"]')).toBeNull();
    expect(screen.queryByText('Nothing recorded yet.')).toBeNull();
  });
});

describe('Fields keep their own names (#709)', () => {
  /** The archived values' row labels, the section opened. */
  async function archivedRows(user: { click: (el: Element) => Promise<void> }, count: number) {
    await user.click(await screen.findByRole('button', { name: `Archived fields, ${count}` }));
    const list = document.querySelector('dl[aria-label="Archived fields"]');
    return [...(list?.querySelectorAll(':scope > div > dt') ?? [])].map((dt) => dt.textContent);
  }

  it('an archived value keyed like a built-in field is not shown under its name', async () => {
    const state = withTv((tv) => {
      tv.archivedCustom = { size: 'M', fit: 'Slim', chemistry: 'NiMH' };
    }, 'viewer');
    // An account's own type with a "Size" keyed `size`, as the built-in batteries' "Battery size".
    const [base] = state.inventory.types;
    if (!base) throw new Error('fixture');
    state.inventory.types.push({
      ...structuredClone(base),
      id: 't-clothing',
      name: 'Clothing',
      builtinKey: null,
      fields: [
        field('size', 'text', { label: 'Size' }),
        field('fit', 'text', { label: 'Fit (EU)' }),
      ],
    });
    const { user } = await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    const labels = await archivedRows(user, 3);
    // `size` could be either field: the key itself, never "Battery size". `fit` is only
    // Clothing's, `chemistry` only the built-in's.
    expect(labels).toEqual(['Size', 'Fit (EU)', 'Chemistry']);
  });

  it('beside a type field called Size, the real size reads Dimensions', async () => {
    const state = withTv((tv) => {
      tv.size = { outside: { w: 1230, d: 80, h: 720 } };
      tv.fields = [field('fit_size', 'text', { label: 'size' })];
      tv.custom = { fit_size: 'M' };
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows()).toEqual(expect.arrayContaining(['Dimensions', 'size']));
    expect(rows()).not.toContain('Size');
  });

  it('not when a field already reads Dimensions: a rug under the built-in furniture', async () => {
    const state = withTv((tv) => {
      tv.size = { outside: { w: 2000, d: 3000, h: 10 } };
      tv.fields = [
        field('dimensions', 'text', { label: null, labelKey: 'dimensions' }),
        field('pile', 'text', { label: 'Size' }),
      ];
      tv.custom = { dimensions: '2 × 3 m', pile: 'Large' };
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(TV_NAME);
    expect(rows().filter((x) => x === 'Dimensions')).toHaveLength(1);
    expect(rows().filter((x) => x === 'Size')).toHaveLength(2);
  });

  it('in Italian the built-in Dimensions field reads as Size does, so the real size moves aside', async () => {
    const state = withTv((tv) => {
      tv.size = { outside: { w: 2000, d: 3000, h: 10 } };
      tv.fields = [field('dimensions', 'text', { label: null, labelKey: 'dimensions' })];
      tv.custom = { dimensions: '2 × 3 m' };
    }, 'viewer');
    await renderApp(`/t/${TV}`, { state, locale: 'it', digits: 'western' });
    await findHeading(TV_NAME);
    // "Size" and the built-in `dimensions` are both "Dimensioni" there.
    expect(rows('Dettagli')).toEqual(expect.arrayContaining(['Dimensioni', 'Misure']));
    expect(rows('Dettagli').filter((x) => x === 'Dimensioni')).toHaveLength(1);
  });
});
