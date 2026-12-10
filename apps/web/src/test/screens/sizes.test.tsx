/**
 * Does it fit here? (#484): a thing's size given on its page, all three sides or none; the plain
 * answer when moving it somewhere with an inside ("Too wide by 4 cm"), never a block; a cube's
 * inside from its furniture; and rack gear against its rack. Against the mock server, which works
 * out insides as the server does.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StoredPlace, StoredThing } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { ownerScenario } from '@/api/mock/fixtures';
import { plainText } from '@/lib/bidi';
import { findHeading, renderApp } from '@/test/app';

const TV = INV_IDS.thing.tv;
const DRAWER = INV_IDS.place.deskDrawer;
const RACK = '01970000-0000-7000-8000-00000000a001';
const PANEL = '01970000-0000-7000-8000-00000000a101';

const box = (w: number, d: number, h: number) => ({ w, d, h });
const text = (sentence: string) => (content: string) => plainText(content) === sentence;

function withSizes() {
  const state = ownerScenario();
  const tv = state.inventory.things.find((x) => x.id === TV) as StoredThing;
  tv.size = { outside: box(370, 300, 200) };
  const drawer = state.inventory.places.find((x) => x.id === DRAWER) as StoredPlace;
  drawer.size = { inside: box(330, 390, 330) };
  return state;
}

describe('a thing’s size', () => {
  it('is given on its page, all three sides or none, in centimetres', async () => {
    const { user, mock } = await renderApp(`/t/${TV}`, { digits: 'western' });
    await findHeading(/TV/);
    await user.click(await screen.findByRole('button', { name: 'Add a size' }));
    const sheet = await screen.findByRole('dialog', { name: /^Size of/ });
    const outside = within(sheet).getByRole('group', { name: 'Outside' });
    await user.type(within(outside).getByRole('textbox', { name: 'Width' }), '123.5');
    await user.type(within(outside).getByRole('textbox', { name: 'Height' }), '72');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(within(sheet).getByText('Give all three, or none.')).toBeVisible();
    expect(mock.lastCall('PATCH', p.thing(TV))).toBeUndefined();

    await user.type(within(outside).getByRole('textbox', { name: 'Depth' }), '8');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', p.thing(TV))?.body).toEqual({
        size: { outside: box(1235, 80, 720) },
      }),
    );
    // On the page, and in its history.
    expect((await screen.findAllByText(text('123.5 × 8 × 72 cm')))[0]).toBeVisible();
  });

  it('is the one row called Size on a battery’s page; the type’s own field reads Battery size (#704)', async () => {
    await renderApp(`/t/${INV_IDS.thing.batteries}`, { digits: 'western' });
    await findHeading(/AA batteries/);
    const details = await screen.findByLabelText('Details');
    const rows = within(details)
      .getAllByRole('term')
      .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(rows.filter(([label]) => label === 'Size')).toHaveLength(1);
    expect(rows.filter(([label]) => label === 'Battery size')).toEqual([['Battery size', 'AA']]);
  });
});

describe('in inches', () => {
  it('keeps a box nobody touched exactly as it was', async () => {
    const state = ownerScenario();
    state.me.profile = { ...state.me.profile, units: 'imperial' };
    const tv = state.inventory.things.find((x) => x.id === TV) as StoredThing;
    tv.isContainer = true;
    // 335 mm shows as 13.25 in, which reads back as 337 mm.
    tv.size = { outside: box(335, 390, 330) };
    const { user, mock } = await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(/TV/);
    await user.click(await screen.findByRole('button', { name: 'Change' }));
    const sheet = await screen.findByRole('dialog', { name: /^Size of/ });
    expect(within(sheet).getByText('In inches.')).toBeVisible();
    const inside = within(sheet).getByRole('group', { name: 'Inside' });
    await user.type(within(inside).getByRole('textbox', { name: 'Width' }), '12');
    await user.type(within(inside).getByRole('textbox', { name: 'Depth' }), '14');
    await user.type(within(inside).getByRole('textbox', { name: 'Height' }), '12');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', p.thing(TV))?.body).toEqual({
        size: { outside: box(335, 390, 330), inside: box(305, 356, 305) },
      }),
    );
  });
});

describe('moving it', () => {
  const pick = async (user: Awaited<ReturnType<typeof renderApp>>['user']) => {
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog', { name: /^Move/ });
    await user.click(within(dialog).getByRole('combobox', { name: 'Room, spot or box' }));
    await user.keyboard('Desk');
    await user.click(await screen.findByRole('option', { name: /Desk drawer/ }));
    return dialog;
  };

  it('fits turned: a quarter turn on the floor, never on its side', async () => {
    const { user } = await renderApp(`/t/${TV}`, { state: withSizes(), digits: 'western' });
    await findHeading(/TV/);
    expect(screen.getByText(text('37 × 30 × 20 cm'))).toBeVisible();
    const dialog = await pick(user);
    // 37 cm wide in a 33 cm drawer; turned, 30 wide and 37 deep fits its 39 cm.
    expect(await within(dialog).findByText('Fits turned')).toBeVisible();
  });

  it('says it is too wide, by how much, and still moves it', async () => {
    const state = withSizes();
    const tv = state.inventory.things.find((x) => x.id === TV) as StoredThing;
    tv.size = { outside: box(370, 400, 200) };
    const { user, mock } = await renderApp(`/t/${TV}`, { state, digits: 'western' });
    await findHeading(/TV/);
    const dialog = await pick(user);
    expect(
      await within(dialog).findByText(text('Too wide by 4 cm and too deep by 1 cm')),
    ).toBeVisible();
    expect(within(dialog).getByText('It can still go here.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Move here' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', p.move)?.body).toMatchObject({
        thingIds: [TV],
        to: { placeId: DRAWER },
      }),
    );
  });
});

describe('a place’s inside', () => {
  it('a room has none: its size is its rectangle on the map', async () => {
    await renderApp(`/p/${INV_IDS.place.office}`, { digits: 'western' });
    await findHeading('Office');
    expect(screen.queryByRole('button', { name: 'Add a size' })).toBeNull();
  });

  it('shows its own inside, and changes it', async () => {
    const state = withSizes();
    const { user, mock } = await renderApp(`/p/${DRAWER}`, { state, digits: 'western' });
    await findHeading('Desk drawer');
    expect(await screen.findByText(text('33 × 39 × 33 cm'))).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    const sheet = await screen.findByRole('dialog', { name: /^Size of/ });
    const inside = within(sheet).getByRole('group', { name: 'Inside' });
    const width = within(inside).getByRole('textbox', { name: 'Width' });
    expect(width).toHaveValue('33');
    await user.clear(width);
    await user.type(width, '40');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', p.place(DRAWER))?.body).toEqual({
        size: { inside: box(400, 390, 330) },
      }),
    );
  });
});

describe('rack gear', () => {
  it('says gear is too wide for a 19-inch rack, and lets it be placed', async () => {
    const state = ownerScenario();
    const office = state.inventory.places.find((x) => x.id === INV_IDS.place.office) as StoredPlace;
    state.inventory.places.push({
      id: RACK,
      locationId: office.locationId,
      parentId: office.id,
      name: 'Wall rack',
      kindKey: 'furniture',
      icon: null,
      isUnplaced: false,
      shortCode: null,
      fields: [],
      custom: {},
      secrets: [],
      rowVersion: 1,
      sort: 0,
      deletedAt: null,
      trashBatchId: null,
      deletedBy: null,
      rackLayout: { kind: 'rack', units: 12, width: 19, numbering: 'bottom', mount: 'wall' },
    });
    const base = state.inventory.things.find((x) => x.id === TV) as StoredThing;
    state.inventory.things.push({
      ...base,
      id: PANEL,
      name: 'Old panel',
      shortCode: null,
      placeId: RACK,
      containerId: null,
      rowVersion: 1,
      rackUnits: 1,
      size: { outside: box(482, 200, 44) },
    });
    const { user } = await renderApp(`/p/${RACK}`, { state, digits: 'western' });
    await findHeading('Wall rack');
    expect(await screen.findByText(text('Too wide by 3.2 cm'))).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Place it' }));
    const sheet = await screen.findByRole('dialog', { name: /Old panel.*in.*Wall rack/ });
    expect(within(sheet).getByText(text('Too wide by 3.2 cm'))).toBeVisible();
    expect(within(sheet).getByText('It can still go here.')).toBeVisible();
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeEnabled();
  });
});
