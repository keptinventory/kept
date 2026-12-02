/**
 * A rack on its page (#373): its elevation top to bottom in rack units, gear placed at a unit,
 * and the refusals: two pieces in the same unit, a piece past the top of the rack. The thing page
 * says where a piece sits. Against the mock server, which runs the same rules (packages/shared
 * racks.ts).
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StoredPlace, StoredThing } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import type { FromTemplateBody } from '@/api/inventory/types';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { plainText } from '@/lib/bidi';
import { findHeading, renderApp } from '@/test/app';

const RACK = '01970000-0000-7000-8000-00000000a001';
const SWITCH = '01970000-0000-7000-8000-00000000a101';
const MINI_PC = '01970000-0000-7000-8000-00000000a102';

const region = () => screen.getByRole('region', { name: 'Notifications' });
const said = (sentence: string) => (content: string) => plainText(content) === sentence;

/** A 12U wall rack in the office: a switch at U11, a mini PC in it but not placed yet. */
function withRack(numbering: 'bottom' | 'top' = 'bottom') {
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
    rackLayout: { kind: 'rack', units: 12, width: 19, numbering, mount: 'wall' },
    ownCodes: ['WALL1'],
  });
  const base = state.inventory.things.find((x) => x.id === INV_IDS.thing.tv) as StoredThing;
  const gear = (over: Partial<StoredThing>): StoredThing => ({
    ...base,
    shortCode: null,
    placeId: RACK,
    containerId: null,
    rowVersion: 1,
    ...over,
  });
  state.inventory.things.push(
    gear({
      id: SWITCH,
      name: 'Switch',
      rackUnits: 1,
      rackAt: { rackId: RACK, u: 11, face: 'front', full: true },
    }),
    gear({ id: MINI_PC, name: 'Mini PC', rackUnits: 2 }),
  );
  return state;
}

/** Each row of the elevation: its units and what is there (not its buttons). */
const rows = () =>
  within(screen.getByRole('list', { name: 'Rack' }))
    .getAllByRole('listitem')
    .map((li) =>
      plainText(
        Array.from(li.firstElementChild?.children ?? [])
          .slice(0, 2)
          .map((c) => c.textContent)
          .join(''),
      ),
    );

describe('making a rack', () => {
  it('makes a rack from Furniture with compartments, in units, with no compartments', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    await user.click(await screen.findByRole('button', { name: 'Room or spot' }));
    const place = await screen.findByRole('dialog', { name: /^Add a room or spot to/ });
    await user.click(within(place).getByRole('button', { name: 'Furniture with compartments…' }));
    const dialog = await screen.findByRole('dialog', { name: /^Add furniture to/ });
    await within(dialog).findByLabelText('Name');
    await user.click(within(dialog).getByRole('button', { name: /Template$/ }));
    await user.click(await screen.findByRole('option', { name: '19-inch rack, 42U' }));
    expect(within(dialog).getByLabelText('Name')).toHaveValue('19-inch rack, 42U');
    // A rack has no compartment names or codes to give.
    expect(within(dialog).queryByLabelText('Compartment names')).toBeNull();
    const units = within(dialog).getByLabelText('Units');
    await user.clear(units);
    await user.type(units, '24');
    await user.click(within(dialog).getByRole('radio', { name: 'The top' }));
    expect(within(dialog).getByText('24 units, U1 at the top')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await within(region()).findByText(said('Added 19-inch rack, 42U'))).toBeVisible();
    const sent = mock.lastCall('POST', p.placesFromTemplate(IDS.home))?.body as FromTemplateBody;
    expect(sent).toMatchObject({
      template: { builtin: 'rack_19_42' },
      units: 24,
      numbering: 'top',
    });
    expect(sent.compartmentName).toBeUndefined();
    const made = mock.state.inventory.places.find((x) => x.name === '19-inch rack, 42U');
    expect(made?.rackLayout).toMatchObject({ units: 24, numbering: 'top' });
  });
});

describe('a rack', () => {
  it('shows its units top to bottom, gear at its units and the free units in runs', async () => {
    await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    expect(await screen.findByText('12 units, U1 at the bottom')).toBeVisible();
    expect(rows()).toEqual(['U12Empty', 'U11Switch', 'U1–U10Empty']);
    expect(screen.getByText('Not placed yet')).toBeVisible();
  });

  it('places gear at a unit, and refuses a unit that is taken or past the top', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Place it' }));
    const sheet = await screen.findByRole('dialog', { name: /Mini PC.*in.*Wall rack/ });
    const start = within(sheet).getByRole('textbox', { name: 'Starts at' });
    const save = within(sheet).getByRole('button', { name: 'Save' });
    // It suggests the lowest free units for its height.
    expect(start).toHaveValue('1');

    // U10 and U11: the switch is at U11.
    await user.clear(start);
    await user.type(start, '10');
    expect(
      within(sheet).getByText((t) => plainText(t) === 'U11 is taken by Switch at the front.'),
    ).toBeVisible();
    expect(save).toBeDisabled();

    // U12 and past it.
    await user.clear(start);
    await user.type(start, '12');
    expect(within(sheet).getByText("It doesn't fit: the rack is 12 units high.")).toBeVisible();
    expect(save).toBeDisabled();

    await user.clear(start);
    await user.type(start, '5');
    await user.click(within(sheet).getByRole('radio', { name: 'Half depth' }));
    await user.click(save);
    expect(await within(region()).findByText(said('Placed Mini PC'))).toBeVisible();
    expect(mock.lastCall('PATCH', p.thing(MINI_PC))?.body).toEqual({
      rackUnits: 2,
      rackAt: { u: 5, face: 'front', full: false },
    });
    await waitFor(() =>
      expect(rows()).toEqual([
        'U12Empty',
        'U11Switch',
        'U7–U10Empty',
        'U5–U6Mini PCHalf depth',
        'U1–U4Empty',
      ]),
    );
  });

  it('shows the server’s refusal when the unit was taken meanwhile', async () => {
    const state = withRack();
    const { user, mock } = await renderApp(`/p/${RACK}`, { state, digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Place it' }));
    const sheet = await screen.findByRole('dialog', { name: /Mini PC.*in.*Wall rack/ });
    // Someone else puts the switch at U1 before this sheet saves.
    const sw = mock.state.inventory.things.find((x) => x.id === SWITCH) as StoredThing;
    sw.rackAt = { rackId: RACK, u: 1, face: 'front', full: true };
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(
      await within(sheet).findByText((t) => plainText(t) === 'U1 is taken by Switch at the front.'),
    ).toBeVisible();
  });

  it('names gear the page has not seen in the server’s refusal', async () => {
    const state = withRack();
    const { user, mock } = await renderApp(`/p/${RACK}`, { state, digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Place it' }));
    const sheet = await screen.findByRole('dialog', { name: /Mini PC.*in.*Wall rack/ });
    // Someone else moves a NAS into the rack, at U1, before this sheet saves.
    const sw = mock.state.inventory.things.find((x) => x.id === SWITCH) as StoredThing;
    mock.state.inventory.things.push({
      ...sw,
      id: '01970000-0000-7000-8000-00000000a103',
      name: 'NAS',
      rackAt: { rackId: RACK, u: 1, face: 'front', full: true },
    });
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(
      await within(sheet).findByText((t) => plainText(t) === 'U1 is taken by NAS at the front.'),
    ).toBeVisible();
  });

  it('says on the thing page where a piece sits', async () => {
    await renderApp(`/t/${SWITCH}`, { state: withRack(), digits: 'western' });
    await findHeading('Switch');
    expect(await screen.findByText('In the rack')).toBeVisible();
    expect(screen.getByText('U11')).toBeVisible();
    expect(screen.getByText('Full depth')).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'Wall rack' }).length).toBeGreaterThan(0);
  });
});

describe('a rack numbered from the top', () => {
  /** The top-numbered wall rack with the mini PC placed at `u` (counted from the bottom). */
  function placed(units: number, u: number) {
    const state = withRack('top');
    const pc = state.inventory.things.find((x) => x.id === MINI_PC) as StoredThing;
    pc.rackUnits = units;
    pc.rackAt = { rackId: RACK, u, face: 'front', full: true };
    return state;
  }

  async function saveUnchanged(units: number, u: number) {
    const { user, mock } = await renderApp(`/p/${RACK}`, {
      state: placed(units, u),
      digits: 'western',
    });
    await findHeading('Wall rack');
    const row = within(screen.getByRole('list', { name: 'Rack' }))
      .getAllByRole('listitem')
      .find((li) => li.textContent?.includes('Mini PC')) as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Change' }));
    const sheet = await screen.findByRole('dialog', { name: /Mini PC.*in.*Wall rack/ });
    expect(within(sheet).getByRole('textbox', { name: 'Starts at' })).toHaveValue('11');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText(said('Placed Mini PC'))).toBeVisible();
    return mock.lastCall('PATCH', p.thing(MINI_PC))?.body as { rackAt: { u: number } };
  }

  it('saving a 1.5U piece at U1 unchanged keeps it at U1', async () => {
    expect((await saveUnchanged(1.5, 1)).rackAt.u).toBe(1);
  });

  it('saving a 1U piece at 1.5 unchanged keeps it at 1.5', async () => {
    expect((await saveUnchanged(1, 1.5)).rackAt.u).toBe(1.5);
  });

  it('names a taken unit as the rails print it', async () => {
    const { user } = await renderApp(`/p/${RACK}`, { state: withRack('top'), digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Place it' }));
    const sheet = await screen.findByRole('dialog', { name: /Mini PC.*in.*Wall rack/ });
    const start = within(sheet).getByRole('textbox', { name: 'Starts at' });
    // The switch is at unit 11 from the bottom: U2 from the top.
    await user.clear(start);
    await user.type(start, '2');
    expect(
      within(sheet).getByText((t) => plainText(t) === 'U2 is taken by Switch at the front.'),
    ).toBeVisible();
  });

  it('a new top unit keeps the piece’s half-unit offset', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, {
      state: placed(1.5, 1),
      digits: 'western',
    });
    await findHeading('Wall rack');
    const row = within(screen.getByRole('list', { name: 'Rack' }))
      .getAllByRole('listitem')
      .find((li) => li.textContent?.includes('Mini PC')) as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Change' }));
    const sheet = await screen.findByRole('dialog', { name: /Mini PC.*in.*Wall rack/ });
    const start = within(sheet).getByRole('textbox', { name: 'Starts at' });
    // U7 from the top is unit 6 from the bottom: the piece covers 5 to 6.5.
    await user.clear(start);
    await user.type(start, '7');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText(said('Placed Mini PC'))).toBeVisible();
    expect(mock.lastCall('PATCH', p.thing(MINI_PC))?.body).toMatchObject({
      rackAt: { u: 5 },
    });
  });
});

/** The row of the elevation whose text includes `text`. */
const rowWith = (text: string) =>
  within(screen.getByRole('list', { name: 'Rack' }))
    .getAllByRole('listitem')
    .find((li) => plainText(li.textContent ?? '').includes(text)) as HTMLElement;

const stored = (mock: { state: { inventory: { things: StoredThing[] } } }, id: string) =>
  mock.state.inventory.things.find((x) => x.id === id) as StoredThing;

describe('moving gear (#484)', () => {
  it('moves a piece with the keyboard, saying each step, and puts it down on Enter', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    const move = await screen.findByRole('button', { name: 'Move Switch' });
    move.focus();
    await user.keyboard('{Enter}');
    const status = () =>
      screen.getByText(
        (_, el) => el?.getAttribute('role') === 'status' && !!el.textContent?.startsWith('U'),
      );
    const picked = screen.getByRole('button', { name: 'Put Switch down here' });
    expect(picked).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(plainText(status().textContent ?? '')).toBe('U9, full depth');
    // Nothing is saved while it is moved.
    expect(mock.lastCall('PATCH', p.thing(SWITCH))).toBeUndefined();
    expect(rows()).toEqual(['U10–U12Empty', 'U9Switch', 'U1–U8Empty']);
    await user.keyboard('{Enter}');
    expect(await within(region()).findByText(said('Moved Switch to U9'))).toBeVisible();
    expect(mock.lastCall('PATCH', p.thing(SWITCH))?.body).toEqual({
      rackAt: { u: 9, face: 'front', full: true },
    });
    expect(stored(mock, SWITCH).rackAt?.u).toBe(9);
  });

  it('puts it back on Escape, and stops at the top', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    (await screen.findByRole('button', { name: 'Move Switch' })).focus();
    await user.keyboard('{Enter}{ArrowUp}{ArrowUp}');
    expect(screen.getByText('It is as high as it goes.')).toBeInTheDocument();
    expect(rows()).toEqual(['U12Switch', 'U1–U11Empty']);
    await user.keyboard('{Escape}');
    expect(screen.getByText('Put back at U11.')).toBeInTheDocument();
    expect(rows()).toEqual(['U12Empty', 'U11Switch', 'U1–U10Empty']);
    expect(mock.lastCall('PATCH', p.thing(SWITCH))).toBeUndefined();
  });

  it('puts a picked-up piece back when the focus leaves it, and says so', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    (await screen.findByRole('button', { name: 'Move Switch' })).focus();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(rows()).toEqual(['U11–U12Empty', 'U10Switch', 'U1–U9Empty']);
    // The row moved, and the piece kept the focus.
    expect(screen.getByRole('button', { name: 'Put Switch down here' })).toHaveFocus();
    await user.tab();
    expect(await screen.findByText('Put back at U11.')).toBeInTheDocument();
    expect(rows()).toEqual(['U12Empty', 'U11Switch', 'U1–U10Empty']);
    expect(mock.lastCall('PATCH', p.thing(SWITCH))).toBeUndefined();
  });

  it('steps past other gear to the next spot it fits', async () => {
    const state = withRack();
    const pc = state.inventory.things.find((x) => x.id === MINI_PC) as StoredThing;
    pc.rackAt = { rackId: RACK, u: 9, face: 'front', full: true };
    const { user } = await renderApp(`/p/${RACK}`, { state, digits: 'western' });
    await findHeading('Wall rack');
    (await screen.findByRole('button', { name: 'Move Switch' })).focus();
    await user.keyboard('{Enter}{ArrowDown}');
    // The mini PC takes U9–U10: the switch goes to U8.
    expect(rows()).toEqual(['U11–U12Empty', 'U9–U10Mini PC', 'U8Switch', 'U1–U7Empty']);
  });

  it('drags a piece onto free units, and refuses a drop on other gear', async () => {
    const state = withRack();
    const pc = state.inventory.things.find((x) => x.id === MINI_PC) as StoredThing;
    pc.rackAt = { rackId: RACK, u: 1, face: 'front', full: true };
    const { mock } = await renderApp(`/p/${RACK}`, { state, digits: 'western' });
    await findHeading('Wall rack');
    await screen.findByRole('button', { name: 'Move Switch' });
    const data = { setData: () => {}, getData: () => SWITCH };
    fireEvent.dragStart(rowWith('Switch'), { dataTransfer: data });
    fireEvent.dragOver(rowWith('Mini PC'), { dataTransfer: data });
    fireEvent.drop(rowWith('Mini PC'), { dataTransfer: data });
    // Said under the row, and aloud.
    expect(
      await within(rowWith('Mini PC')).findByText(
        (t) => plainText(t) === 'U1 is taken by Mini PC at the front.',
      ),
    ).toBeVisible();
    expect(mock.lastCall('PATCH', p.thing(SWITCH))).toBeUndefined();
    // The run U3–U10: dropped at its top edge, the switch goes to U10.
    fireEvent.dragStart(rowWith('Switch'), { dataTransfer: data });
    fireEvent.dragOver(rowWith('U3–U10'), { dataTransfer: data });
    fireEvent.drop(rowWith('U3–U10'), { dataTransfer: data });
    await waitFor(() => expect(mock.lastCall('PATCH', p.thing(SWITCH))).toBeDefined());
    expect(await within(region()).findByText(said('Moved Switch to U10'))).toBeVisible();
    expect(stored(mock, SWITCH).rackAt?.u).toBe(10);
  });

  it('offers no moving to a viewer', async () => {
    const state = withRack();
    const loc = state.locations.find(
      (l) => l.id === state.inventory.places.find((x) => x.id === RACK)?.locationId,
    );
    if (loc) loc.role = 'viewer';
    await renderApp(`/p/${RACK}`, { state, digits: 'western' });
    await findHeading('Wall rack');
    await screen.findByText('12 units, U1 at the bottom');
    expect(screen.queryByRole('button', { name: /Move|Put something|Change rack/ })).toBeNull();
  });
});

describe('putting something on free units (#484)', () => {
  it('places a thing already in the rack at the units asked on', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Put something in U1–U10' }));
    const put = await screen.findByRole('dialog', { name: 'Put something in U1–U10' });
    await user.type(within(put).getByRole('searchbox', { name: 'Find a thing' }), 'Mini');
    await user.click(await within(put).findByRole('button', { name: /Mini PC/ }));
    const sheet = await screen.findByRole('dialog', { name: /Mini PC.*in.*Wall rack/ });
    // 2U, its top at the top of the run.
    expect(within(sheet).getByRole('textbox', { name: 'Starts at' })).toHaveValue('9');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText(said('Placed Mini PC'))).toBeVisible();
    expect(stored(mock, MINI_PC).rackAt).toMatchObject({ u: 9, face: 'front' });
    expect(mock.lastCall('POST', p.move)).toBeUndefined();
  });

  it('moves a thing from elsewhere in when its position is saved, one Undo for both', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    const tv = stored(mock, INV_IDS.thing.tv);
    await user.click(await screen.findByRole('button', { name: 'Put something in U12' }));
    const put = await screen.findByRole('dialog', { name: 'Put something in U12' });
    await user.type(within(put).getByRole('searchbox', { name: 'Find a thing' }), tv.name ?? '');
    await user.click(await within(put).findByRole('button', { name: new RegExp(tv.name ?? '') }));
    const sheet = await screen.findByRole('dialog', { name: /in.*Wall rack/ });
    expect(within(sheet).getByRole('textbox', { name: 'Starts at' })).toHaveValue('12');
    // Nothing moves until Save.
    expect(stored(mock, tv.id).placeId).not.toBe(RACK);
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await within(region()).findByText(said(`Placed ${tv.name}`));
    expect(mock.lastCall('POST', p.move)?.body).toEqual({
      thingIds: [tv.id],
      to: { placeId: RACK },
    });
    expect(stored(mock, tv.id)).toMatchObject({
      placeId: RACK,
      rackAt: { rackId: RACK, u: 12 },
    });
  });

  it('takes the move back when the unit is refused after a thing moved in', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    const tv = stored(mock, INV_IDS.thing.tv);
    const was = tv.placeId;
    await user.click(await screen.findByRole('button', { name: 'Put something in U12' }));
    const put = await screen.findByRole('dialog', { name: 'Put something in U12' });
    await user.type(within(put).getByRole('searchbox', { name: 'Find a thing' }), tv.name ?? '');
    await user.click(await within(put).findByRole('button', { name: new RegExp(tv.name ?? '') }));
    const sheet = await screen.findByRole('dialog', { name: /in.*Wall rack/ });
    // Someone puts the switch at U12 before this sheet saves.
    stored(mock, SWITCH).rackAt = { rackId: RACK, u: 12, face: 'front', full: true };
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(
      await within(sheet).findByText(
        (t) => plainText(t) === 'U12 is taken by Switch at the front.',
      ),
    ).toBeVisible();
    await waitFor(() => expect(stored(mock, tv.id).placeId).toBe(was));
    expect(stored(mock, tv.id).rackAt ?? null).toBeNull();
  });

  it('adds a new thing at the units asked on', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Put something in U12' }));
    const put = await screen.findByRole('dialog', { name: 'Put something in U12' });
    await user.type(
      within(put).getByRole('textbox', { name: 'Or add a new thing' }),
      'Patch panel',
    );
    await user.click(within(put).getByRole('button', { name: 'Add it here' }));
    const sheet = await screen.findByRole('dialog', { name: /Patch panel.*in.*Wall rack/ });
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await within(region()).findByText(said('Placed Patch panel'));
    const made = mock.state.inventory.things.find((x) => x.name === 'Patch panel');
    expect(made).toMatchObject({ placeId: RACK, rackAt: { u: 12 } });
  });
});

describe('changing a rack after it is made (#484)', () => {
  it('refuses fewer units below its gear, then renumbers it, gear left where it is', async () => {
    const { user, mock } = await renderApp(`/p/${RACK}`, { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Change rack' }));
    const sheet = await screen.findByRole('dialog', { name: /Change.*Wall rack/ });
    const units = within(sheet).getByRole('textbox', { name: 'Units' });
    await user.clear(units);
    await user.type(units, '10');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(
      await within(sheet).findByText(
        (t) => plainText(t) === 'Switch is above U10: move it lower first.',
      ),
    ).toBeVisible();
    await user.clear(units);
    await user.type(units, '20');
    await user.click(within(sheet).getByRole('radio', { name: 'The top' }));
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText(said('Changed Wall rack'))).toBeVisible();
    expect(await screen.findByText('20 units, U1 at the top')).toBeVisible();
    const rack = mock.state.inventory.places.find((x) => x.id === RACK) as StoredPlace;
    expect(rack.rackLayout).toMatchObject({ units: 20, numbering: 'top' });
    // Stored from the bottom, U11 of 20 is U10 from the top.
    expect(stored(mock, SWITCH).rackAt?.u).toBe(11);
    await waitFor(() => expect(rows()).toContain('U10Switch'));
  });

  it('sets up a place drawn as a rack shape as a rack', async () => {
    const state = withRack();
    const rack = state.inventory.places.find((x) => x.id === RACK) as StoredPlace;
    delete rack.rackLayout;
    rack.mapModel = 'rack_wall_6u';
    const { user, mock } = await renderApp(`/p/${RACK}`, { state, digits: 'western' });
    await findHeading('Wall rack');
    await user.click(await screen.findByRole('button', { name: 'Set up as a rack' }));
    const sheet = await screen.findByRole('dialog', { name: /Set up.*Wall rack.*as a rack/ });
    expect(within(sheet).getByRole('textbox', { name: 'Units' })).toHaveValue('6');
    await user.click(within(sheet).getByRole('button', { name: 'Set up' }));
    expect(await screen.findByText('6 units, U1 at the bottom')).toBeVisible();
    expect(mock.lastCall('PATCH', p.place(RACK))?.body).toEqual({
      rack: { units: 6, numbering: 'bottom' },
    });
    expect(
      (mock.state.inventory.places.find((x) => x.id === RACK) as StoredPlace).rackLayout,
    ).toMatchObject({ units: 6, mount: 'wall' });
  });
});

describe('unit addresses (#484)', () => {
  it('opens the gear in a unit from its address', async () => {
    await renderApp('/l/WALL1-U11', { state: withRack(), digits: 'western' });
    await findHeading('Switch');
  });

  it('opens the rack at a free unit, marked', async () => {
    await renderApp('/l/wall1-u3', { state: withRack(), digits: 'western' });
    await findHeading('Wall rack');
    await waitFor(() => expect(rowWith('U1–U10')).toHaveAttribute('aria-current', 'location'));
  });

  it('finds the rack at that unit in a search', async () => {
    await renderApp('/search?q=WALL1-U3', { state: withRack(), digits: 'western' });
    const link = await screen.findByRole('link', { name: /Wall rack.*U3/ });
    expect(link.getAttribute('href')).toMatch(new RegExp(`/p/${RACK}\\?u=3$`));
  });
});
