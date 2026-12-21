/**
 * Furniture from a place template (#238): "Room or spot" → "Furniture with compartments…", a
 * built-in or the account's own template, built as the unit stands with a preview numbered top
 * left to bottom right, codes from the furniture's own code, one request and one Undo; and the
 * account's own place templates in Settings → Account → Templates. Against the mock server.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isApiError, written } from '@/api/client';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { mockPlaceTemplates } from '@/api/inventory/mock/place-templates';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { inventoryApi } from '@/api/inventory/queries';
import type { AddCompartmentsBody, FromTemplateBody } from '@/api/inventory/types';
import { mapKeys } from '@/api/map/queries';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { err, PASS } from '@/api/mock/kit';
import { createMockApi } from '@/api/mock/server';
import { findHeading, renderApp } from '@/test/app';
import { fakeVisualViewport, overlayOf } from '@/test/visual-viewport';

const P = INV_IDS.place;
const region = () => screen.getByRole('region', { name: 'Notifications' });

async function openFurniture(user: Awaited<ReturnType<typeof renderApp>>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Room or spot' }));
  const place = await screen.findByRole('dialog', { name: /^Add a room or spot to/ });
  await user.click(within(place).getByRole('button', { name: 'Furniture with compartments…' }));
  return screen.findByRole('dialog', { name: /^Add furniture to/ });
}

const cells = (dialog: HTMLElement) =>
  within(within(dialog).getByRole('list', { name: 'Compartments' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('Furniture with compartments', () => {
  it('makes a cube shelf on its side, numbered as it stands, and one Undo takes it all back', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    const dialog = await openFurniture(user);

    // The default is the 2 × 4 cube shelf, upright: 2 across, 4 up.
    expect(await within(dialog).findByLabelText('Name')).toHaveValue('Cube shelf 2 × 4');
    expect(
      within(dialog).getByText('2 across, 4 up, counted from the top left, row by row'),
    ).toBeVisible();
    expect(cells(dialog)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    await user.click(within(dialog).getByRole('radio', { name: 'On its side' }));
    expect(
      within(dialog).getByText('4 across, 2 up, counted from the top left, row by row'),
    ).toBeVisible();
    expect(within(dialog).getByText('Cube 1')).toBeVisible();
    expect(within(dialog).getByText('Cube 8')).toBeVisible();

    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Cube shelf 01');
    await user.type(within(dialog).getByLabelText('Its own code (optional)'), 'KX01');
    await user.type(
      within(dialog).getByLabelText('Compartment codes (optional)'),
      '{{parent}-F{{col:02}{{row:02}',
    );
    expect(within(dialog).getByText('KX01-F0101 … KX01-F0402')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await within(region()).findByText('Added Cube shelf 01')).toBeVisible();
    expect(within(region()).getByText('With 8 places inside')).toBeVisible();
    const sent = mock.lastCall('POST', p.placesFromTemplate(IDS.home))?.body as FromTemplateBody;
    expect(sent).toMatchObject({
      template: { builtin: 'cube_2x4' },
      name: 'Cube shelf 01',
      orientation: 'side',
      compartmentName: 'Cube {n}',
      code: 'KX01',
      codePattern: '{parent}-F{col:02}{row:02}',
    });
    const furniture = mock.state.inventory.places.find((x) => x.name === 'Cube shelf 01');
    expect(furniture).toBeDefined();
    const inside = mock.state.inventory.places.filter((x) => x.parentId === furniture?.id);
    expect(inside.map((x) => x.name)).toEqual([
      'Cube 1',
      'Cube 2',
      'Cube 3',
      'Cube 4',
      'Cube 5',
      'Cube 6',
      'Cube 7',
      'Cube 8',
    ]);

    await user.click(within(region()).getByRole('button', { name: 'Undo' }));
    expect(await within(region()).findByText('Undone')).toBeVisible();
    await waitFor(() =>
      expect(
        mock.state.inventory.places
          .filter((x) => x.id === furniture?.id || x.parentId === furniture?.id)
          .every((x) => x.deletedAt),
      ).toBe(true),
    );
  });

  it('offers the count for a bookcase, no side for one, and names a refused code', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`);
    const dialog = await openFurniture(user);
    await user.click(within(dialog).getByRole('button', { name: /Template$/ }));
    await user.click(await screen.findByRole('option', { name: 'Bookcase' }));
    expect(within(dialog).queryByRole('radio', { name: 'On its side' })).toBeNull();
    const shelves = within(dialog).getByLabelText('Shelves');
    expect(shelves).toHaveValue('6');
    await user.clear(shelves);
    await user.type(shelves, '5');
    expect(cells(dialog)).toEqual(['1', '2', '3', '4', '5']);

    // A pattern that needs the furniture's own code says so before anything is sent.
    await user.type(
      within(dialog).getByLabelText('Compartment codes (optional)'),
      '{{parent}-{{n}',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(
      within(dialog).getByText('Give the furniture its own code first: these codes start with it.'),
    ).toBeVisible();
    expect(mock.lastCall('POST', p.placesFromTemplate(IDS.home))).toBeUndefined();

    // The server's refusal names the code.
    mock.on('POST', p.placesFromTemplate(IDS.home), () =>
      err(409, 'conflict', 'That conflicts with the current state.', undefined, {
        failed: { code: 'BK01-3', reason: 'taken' },
      }),
    );
    await user.type(within(dialog).getByLabelText('Its own code (optional)'), 'BK01');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(
      await within(dialog).findByText('BK01-3 is already on something else here.'),
    ).toBeVisible();
  });

  it("lists the account's own template and uses its names and codes", async () => {
    const state = ownerScenario();
    mockPlaceTemplates(state.inventory).push({
      id: '01900000-0000-7000-8000-00000000c0be',
      name: 'Wide cube shelf',
      layout: { kind: 'grid', across: 3, up: 2 },
      kindKey: 'furniture',
      compartmentKindKey: 'cube',
      compartmentName: 'Fach {n}',
      codePattern: '{parent}-{n:02}',
      locations: [{ id: IDS.home, name: 'Home' }],
      rowVersion: 1,
    });
    const { user, mock } = await renderApp(`/loc/${IDS.home}`, { state });
    await findHeading('Home');
    const dialog = await openFurniture(user);
    await user.click(within(dialog).getByRole('button', { name: /Template$/ }));
    await user.click(await screen.findByRole('option', { name: 'Wide cube shelf' }));
    expect(within(dialog).getByLabelText('Compartment names')).toHaveValue('Fach {n}');
    expect(within(dialog).getByLabelText('Compartment codes (optional)')).toHaveValue(
      '{parent}-{n:02}',
    );
    await user.type(within(dialog).getByLabelText('Its own code (optional)'), 'kx05');
    expect(within(dialog).getByText('KX05-01 … KX05-06')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(region()).findByText('Added Wide cube shelf')).toBeVisible();
    expect(mock.lastCall('POST', p.placesFromTemplate(IDS.home))?.body).toMatchObject({
      template: { id: '01900000-0000-7000-8000-00000000c0be' },
      orientation: 'upright',
      code: 'KX05',
    });
  });
});

describe('Settings → Account → Templates → Furniture', () => {
  it('adds a place template of drawers, shared with a location', async () => {
    const { user, mock } = await renderApp('/settings/account/templates?for=places');
    expect(await screen.findByText(/^Built in: Cube shelf 1 × 4/)).toBeVisible();
    expect(await screen.findByText('No place templates of your own yet')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New place template' }));
    const dialog = await screen.findByRole('dialog', { name: 'New place template' });
    await user.type(within(dialog).getByLabelText('Name'), 'Tall chest');
    await user.click(within(dialog).getByRole('radio', { name: 'Drawers' }));
    expect(within(dialog).getByLabelText('Compartment names')).toHaveValue('Drawer {n}');
    const drawers = within(dialog).getByLabelText('How many');
    await user.clear(drawers);
    await user.type(drawers, '12');
    await user.click(within(dialog).getByRole('button', { name: /Share with$/ }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText('Added Tall chest')).toBeVisible();
    const accountId = mock.state.inventory.accountOf[IDS.home] as string;
    expect(mock.lastCall('POST', p.accountPlaceTemplates(accountId))?.body).toEqual({
      name: 'Tall chest',
      layout: { kind: 'drawers', count: 12 },
      kindKey: 'furniture',
      compartmentKindKey: 'drawer',
      compartmentName: 'Drawer {n}',
      codePattern: null,
      locationIds: [IDS.home],
      productUrl: null,
      outerSize: null,
    });
  });

  // #432: a picture, a product link and an outer size; names with the furniture's code.
  it('adds a template with a picture, a product link and an outer size', async () => {
    const { user, mock } = await renderApp('/settings/account/templates?for=places');
    expect(await screen.findByText('No place templates of your own yet')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New place template' }));
    const dialog = await screen.findByRole('dialog', { name: 'New place template' });
    await user.type(within(dialog).getByLabelText('Name'), 'Alex, 9 drawers');
    await user.click(within(dialog).getByRole('radio', { name: 'Drawers' }));
    const names = within(dialog).getByLabelText('Compartment names');
    await user.clear(names);
    await user.type(names, '{{parent}-S{{n:02}');
    await user.click(within(dialog).getByRole('button', { name: /Share with$/ }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    await user.keyboard('{Escape}');
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    await user.upload(
      input,
      new File([new Uint8Array([0xff, 0xd8, 0xff, 1])], 'alex.jpg', { type: 'image/jpeg' }),
    );
    expect(await within(dialog).findByRole('img', { name: /looks/ })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Change the picture' })).toBeVisible();
    await user.type(within(dialog).getByLabelText('Product link (optional)'), 'not a link');
    await user.type(within(dialog).getByLabelText('Width'), '36');
    await user.type(within(dialog).getByLabelText('Height'), '70');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('A product link is a web page, starting with https://'),
    ).toBeVisible();
    const link = within(dialog).getByLabelText('Product link (optional)');
    await user.clear(link);
    await user.type(link, 'https://www.ikea.com/de/de/p/alex-00473546/');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText('Added Alex, 9 drawers')).toBeVisible();
    const accountId = mock.state.inventory.accountOf[IDS.home] as string;
    const sent = mock.lastCall('POST', p.accountPlaceTemplates(accountId))?.body as Record<
      string,
      unknown
    >;
    expect(sent).toMatchObject({
      compartmentName: '{parent}-S{n:02}',
      productUrl: 'https://www.ikea.com/de/de/p/alex-00473546/',
      outerSize: { widthCm: 36, heightCm: 70 },
      pictureFileId: expect.any(String),
    });
    // The picture is the file just uploaded.
    expect(mock.state.inventory.files[sent.pictureFileId as string]?.mime).toBe('image/jpeg');
  });

  it('copies a template into the form, picture and all, and starts one from a built-in', async () => {
    const state = ownerScenario();
    state.inventory.files['01900000-0000-7000-8000-0000000f11e5'] = {
      id: '01900000-0000-7000-8000-0000000f11e5',
      sha256: 'a'.repeat(64),
      bytes: 4,
      mime: 'image/jpeg',
      class: 'photo',
      hasGps: false,
      width: 1,
      height: 1,
      derivativeState: 'ready',
      thumbUrl: 'data:image/png;base64,AA==',
      displayUrl: 'data:image/png;base64,AA==',
    };
    mockPlaceTemplates(state.inventory).push({
      id: '01900000-0000-7000-8000-00000000c0be',
      name: 'Alex, 5 drawers',
      layout: { kind: 'drawers', count: 5 },
      kindKey: 'furniture',
      compartmentKindKey: 'drawer',
      compartmentName: 'S{n:02}',
      codePattern: '{parent}-S{n:02}',
      productUrl: 'https://www.ikea.com/de/de/p/alex-00473546/',
      outerSize: { widthCm: 36 },
      picture: {
        fileId: '01900000-0000-7000-8000-0000000f11e5',
        thumbUrl: 'data:image/png;base64,AA==',
        displayUrl: 'data:image/png;base64,AA==',
      },
      locations: [{ id: IDS.home, name: 'Home' }],
      rowVersion: 1,
    });
    const { user, mock } = await renderApp('/settings/account/templates?for=places', { state });
    await user.click(await screen.findByRole('button', { name: 'Copy Alex, 5 drawers' }));
    const dialog = await screen.findByRole('dialog', { name: 'New place template' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Alex, 5 drawers (copy)');
    expect(within(dialog).getByLabelText('Width')).toHaveValue('36');
    expect(within(dialog).getByRole('img', { name: /looks/ })).toBeVisible();
    const count = within(dialog).getByLabelText('How many');
    await user.clear(count);
    await user.type(count, '9');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText('Added Alex, 5 drawers (copy)')).toBeVisible();
    const accountId = mock.state.inventory.accountOf[IDS.home] as string;
    expect(mock.lastCall('POST', p.accountPlaceTemplates(accountId))?.body).toMatchObject({
      name: 'Alex, 5 drawers (copy)',
      layout: { kind: 'drawers', count: 9 },
      codePattern: '{parent}-S{n:02}',
      pictureFileId: '01900000-0000-7000-8000-0000000f11e5',
      locationIds: [IDS.home],
    });

    // A new one can start from a built-in.
    await user.click(screen.getByRole('button', { name: 'New place template' }));
    const fresh = await screen.findByRole('dialog', { name: 'New place template' });
    await user.click(within(fresh).getByRole('button', { name: /Start from/ }));
    await user.click(await screen.findByRole('option', { name: 'Cube shelf 4 × 4' }));
    expect(within(fresh).getByLabelText('Name')).toHaveValue('Cube shelf 4 × 4 (copy)');
    expect(within(fresh).getByLabelText('Across')).toHaveValue('4');
    expect(within(fresh).getByLabelText('Compartment names')).toHaveValue('Cube {n}');
  });

  it('leaves a copied picture out when it is kept in a location the copy isn’t shared with', async () => {
    const state = ownerScenario();
    mockPlaceTemplates(state.inventory).push({
      id: '01900000-0000-7000-8000-00000000c0c1',
      name: 'Billy',
      layout: { kind: 'levels', count: 6 },
      kindKey: 'furniture',
      compartmentKindKey: 'shelf',
      compartmentName: 'Shelf {n}',
      codePattern: null,
      picture: {
        fileId: '01900000-0000-7000-8000-0000000f11e7',
        thumbUrl: 'data:image/png;base64,AA==',
        displayUrl: 'data:image/png;base64,AA==',
        locationId: '01900000-0000-7000-8000-0000000000ff',
      },
      locations: [{ id: IDS.home, name: 'Home' }],
      rowVersion: 1,
    });
    const { user, mock } = await renderApp('/settings/account/templates?for=places', { state });
    await user.click(await screen.findByRole('button', { name: 'Copy Billy' }));
    const dialog = await screen.findByRole('dialog', { name: 'New place template' });
    expect(
      within(dialog).getByText(/Not saved with it: this picture is kept in a location/),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(region()).findByText('Added Billy (copy)')).toBeVisible();
    const accountId = mock.state.inventory.accountOf[IDS.home] as string;
    const sent = mock.lastCall('POST', p.accountPlaceTemplates(accountId))?.body as Record<
      string,
      unknown
    >;
    expect(sent).not.toHaveProperty('pictureFileId');
  });

  it('opens a template’s form from a link (MCP’s attach_link for its picture)', async () => {
    const state = ownerScenario();
    mockPlaceTemplates(state.inventory).push({
      id: '01900000-0000-7000-8000-00000000c0bf',
      name: 'Kallax',
      layout: { kind: 'grid', across: 2, up: 2 },
      kindKey: 'furniture',
      compartmentKindKey: 'cube',
      compartmentName: 'Cube {n}',
      codePattern: null,
      locations: [{ id: IDS.home, name: 'Home' }],
      rowVersion: 1,
    });
    await renderApp(
      '/settings/account/templates?for=places&edit=01900000-0000-7000-8000-00000000c0bf',
      { state },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Edit place template' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Kallax');
    expect(within(dialog).getByRole('button', { name: 'Add a picture' })).toBeVisible();
  });
});

describe('Furniture made from a template with a picture (#432)', () => {
  it('shows the template’s picture, marked, until it has a photo of its own', async () => {
    const state = ownerScenario();
    mockPlaceTemplates(state.inventory).push({
      id: '01900000-0000-7000-8000-00000000c0c0',
      name: 'Alex',
      layout: { kind: 'drawers', count: 3 },
      kindKey: 'furniture',
      compartmentKindKey: 'drawer',
      compartmentName: '{parent_name} {n}',
      codePattern: null,
      picture: {
        fileId: '01900000-0000-7000-8000-0000000f11e6',
        thumbUrl: 'data:image/png;base64,AA==',
        displayUrl: 'data:image/png;base64,AA==',
      },
      locations: [{ id: IDS.home, name: 'Home' }],
      rowVersion: 1,
    });
    const first = await renderApp(`/loc/${IDS.home}`, { state });
    const { user, mock } = first;
    await findHeading('Home');
    const dialog = await openFurniture(user);
    await user.click(await within(dialog).findByRole('button', { name: /Template$/ }));
    await user.click(await screen.findByRole('option', { name: 'Alex' }));
    expect(within(dialog).getByText('Alex 1')).toBeVisible();
    expect(within(dialog).getByText('Alex 3')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(region()).findByText('Added Alex')).toBeVisible();
    const made = mock.state.inventory.places.find((x) => x.name === 'Alex' && x.layout);
    const inside = mock.state.inventory.places.filter((x) => x.parentId === made?.id);
    expect(inside.map((x) => x.name)).toEqual(['Alex 1', 'Alex 2', 'Alex 3']);

    first.unmount();
    const page = await renderApp(`/p/${made?.id}`, { state: mock.state });
    expect(await screen.findByText('From the template')).toBeVisible();
    expect(screen.getByRole('img', { name: /made from this template/ })).toBeVisible();
    page.unmount();

    // The location's list marks its picture as the template's (#435's tile and row).
    const list = await renderApp(`/loc/${IDS.home}`, { state: mock.state });
    await findHeading('Home');
    expect(await screen.findByTitle('From the template')).toBeInTheDocument();
    list.unmount();

    // A real photo wins: no mark, no placeholder.
    const furniture = made as NonNullable<typeof made>;
    mock.state.inventory.attachments.push({
      id: 'alex-photo',
      locationId: furniture.locationId,
      role: 'photo',
      sort: 0,
      file: {
        id: 'alex-photo-file',
        sha256: 'b'.repeat(64),
        bytes: 1,
        mime: 'image/png',
        class: 'photo',
        hasGps: false,
        width: 1,
        height: 1,
        derivativeState: 'ready',
        thumbUrl: 'data:image/png;base64,AB==',
        displayUrl: 'data:image/png;base64,AB==',
      },
      url: null,
      subject: { placeId: furniture.id },
      createdBy: { displayName: 'Ibrahim' },
      rowVersion: 1,
    } as never);
    await renderApp(`/p/${furniture.id}`, { state: mock.state });
    expect(await screen.findByRole('img', { name: /^The cover of/ })).toBeVisible();
    expect(screen.queryByText('From the template')).not.toBeInTheDocument();
    expect(screen.queryByTitle('From the template')).not.toBeInTheDocument();
  });
});

/** The office and the bedroom as closets: a place of the kind Room can't take compartments. */
function notRooms<S extends ReturnType<typeof ownerScenario>>(state: S): S {
  for (const x of state.inventory.places)
    if (x.id === P.office || x.id === P.bedroom) x.kindKey = 'closet';
  return state;
}

describe('Add compartments to a plain place (#436), against the mock', () => {
  afterEach(() => vi.unstubAllGlobals());

  const setup = () => {
    const state = notRooms(ownerScenario());
    const mock = createMockApi(state);
    vi.stubGlobal('fetch', mock.fetch);
    return { state, mock };
  };
  const add = (id: string, body: AddCompartmentsBody) =>
    written.post<{ place: Awaited<ReturnType<typeof inventoryApi.place>> }>(
      p.placeAddCompartments(id),
      body,
    );
  const refused = async (run: Promise<unknown>) => {
    const e = await run.then(
      () => null,
      (x: unknown) => x,
    );
    if (!isApiError(e)) throw new Error('expected a refusal');
    return e;
  };
  const RACK = { kind: 'rack', units: 12, width: 19, numbering: 'bottom', mount: 'floor' } as const;
  const SENTENCES = {
    unplaced: 'The Unplaced area can’t take compartments: it is where things wait for a place.',
    floor: 'A floor can’t take compartments: add a room or a piece of furniture to it instead.',
    room: 'A room can’t take compartments: if this is furniture, change its kind first.',
    rack: 'This place is a rack: it has units, not compartments.',
    furniture: 'This place already has compartments: change its layout instead.',
    compartment:
      'A compartment can’t have compartments of its own: add them to the furniture or to a place inside it.',
    holdsCompartments:
      'This place holds compartments of another piece of furniture: move them out first.',
  };

  it('offers a plain place, with its first own code, and nothing to the places that can’t take them', async () => {
    const { state } = setup();
    const places = state.inventory.places;
    const at = (id: string) => places.find((x) => x.id === id);
    const offer = async (id: string) => (await inventoryApi.place(id)).addCompartments;

    expect(await offer(P.office)).toEqual({ parentCode: null });
    (at(P.office) as NonNullable<ReturnType<typeof at>>).ownCodes = ['OF02', 'OF01'];
    expect(await offer(P.office)).toEqual({ parentCode: 'OF01' });
    // Not offered: the Unplaced area, a room, a floor, a rack.
    expect(await offer(P.homeUnplaced)).toBeNull();
    expect(await offer(P.livingRoom)).toBeNull();
    const floor = at(P.livingRoom) as NonNullable<ReturnType<typeof at>>;
    floor.kindKey = 'floor';
    expect(await offer(P.livingRoom)).toBeNull();
    const rack = at(P.kitchen) as NonNullable<ReturnType<typeof at>>;
    rack.kindKey = 'furniture';
    rack.rackLayout = RACK;
    expect(await offer(P.kitchen)).toBeNull();
    // Furniture, and a compartment of it.
    const made = await add(P.bedroom, { template: { builtin: 'cube_2x4' } });
    expect(made.body.place.addCompartments).toBeNull();
    const kid = places.find((x) => x.parentId === P.bedroom && x.cell);
    expect(await offer(kid?.id as string)).toBeNull();
  });

  it('refuses each of the six places with the server’s sentence, writing nothing', async () => {
    const { state } = setup();
    const places = state.inventory.places;
    const before = places.length;
    const body: AddCompartmentsBody = { template: { builtin: 'cube_2x4' } };
    const message = async (id: string) => (await refused(add(id, body))).hint;
    const status = async (id: string) => (await refused(add(id, body))).status;

    expect(await status(P.homeUnplaced)).toBe(409);
    expect(await message(P.homeUnplaced)).toBe(SENTENCES.unplaced);
    expect(await message(P.livingRoom)).toBe(SENTENCES.room);
    const floor = places.find((x) => x.id === P.livingRoom);
    if (floor) floor.kindKey = 'floor';
    expect(await message(P.livingRoom)).toBe(SENTENCES.floor);
    const rack = places.find((x) => x.id === P.kitchen);
    if (rack) Object.assign(rack, { kindKey: 'furniture', rackLayout: RACK });
    expect(await message(P.kitchen)).toBe(SENTENCES.rack);
    await add(P.bedroom, { template: { builtin: 'cube_2x4' } });
    expect(await message(P.bedroom)).toBe(SENTENCES.furniture);
    const kid = places.find((x) => x.parentId === P.bedroom && x.cell);
    expect(await message(kid?.id as string)).toBe(SENTENCES.compartment);
    expect(places.length).toBe(before + 8);
  });

  it('refuses a place that holds a compartment of another piece of furniture, writing nothing', async () => {
    const { state } = setup();
    const places = state.inventory.places;
    await add(P.bedroom, { template: { builtin: 'cube_2x4' } });
    const kids = places.filter((x) => x.parentId === P.bedroom && x.cell);
    // An old row: moved into the office before #756, when a Move kept the cell.
    const moved = kids[0];
    if (!moved || !kids[1]) throw new Error('fixture');
    moved.parentId = P.office;
    const before = places.length;
    expect((await inventoryApi.place(P.office)).addCompartments).toBeNull();
    const e = await refused(add(P.office, { template: { builtin: 'cube_2x4' } }));
    expect(e.status).toBe(409);
    expect(e.hint).toBe(SENTENCES.holdsCompartments);
    expect(places.length).toBe(before);
    // One in the trash doesn't count.
    moved.parentId = P.bedroom;
    kids[1].parentId = P.office;
    kids[1].deletedAt = new Date().toISOString();
    expect((await inventoryApi.place(P.office)).addCompartments).toEqual({ parentCode: null });
  });

  it('clears the cell of an old trashed child, so it is no hole in the new grid', async () => {
    const { state } = setup();
    const places = state.inventory.places;
    await add(P.bedroom, { template: { builtin: 'cube_2x4' } });
    const old = places.find((x) => x.parentId === P.bedroom && x.cell);
    if (!old) throw new Error('fixture');
    // An old row: trashed after a Move left its cell behind, under a plain place.
    old.parentId = P.office;
    old.deletedAt = new Date().toISOString();
    await add(P.office, { template: { builtin: 'cube_2x2' } });
    expect(old.cell).toBeUndefined();
    expect((await inventoryApi.place(P.office)).furniture?.trashed).toEqual([]);
  });

  it('makes the compartments as from-template does, after the last live child, and Undo takes them back', async () => {
    const { state, mock } = setup();
    const places = state.inventory.places;
    const office = places.find((x) => x.id === P.office);
    if (!office) throw new Error('fixture');
    office.childOrder = 'custom';
    office.ownCodes = ['OF01'];
    const desk = places.find((x) => x.id === P.deskDrawer);
    if (desk) desk.sort = 4;
    const made = await add(P.office, {
      template: { builtin: 'cube_2x4' },
      compartmentName: '{parent_name} {n}',
      codePattern: '{parent}-{n}',
    });
    const view = made.body.place;
    expect(view.name).toBe('Office');
    expect(view.childOrder).toBe('custom');
    expect(view.furniture?.layout.orientation).toBe('upright');
    expect(view.addCompartments).toBeNull();
    const kids = places.filter((x) => x.parentId === P.office && x.cell);
    expect(kids.map((x) => x.name)).toEqual(Array.from({ length: 8 }, (_, i) => `Office ${i + 1}`));
    // After the last live child (sort 4), the grid counted on from there.
    expect(kids.map((x) => x.sort)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(kids[0]?.ownCodes).toEqual(['OF01-1']);
    expect(desk?.cell).toBeUndefined();
    expect(mock.lastCall('POST', p.placeAddCompartments(P.office))?.body).toMatchObject({
      template: { builtin: 'cube_2x4' },
    });

    const event = state.inventory.events.at(-1);
    expect(event?.action).toBe('place.add_compartments');
    expect(event?.entity).toMatchObject({ type: 'place', id: P.office });

    // Undo: the compartments in the trash with no cell, the layout gone, the offer back.
    await written.post(p.undo(event?.id as string));
    expect(office.layout).toBeUndefined();
    expect(places.filter((x) => x.parentId === P.office && x.cell && !x.deletedAt)).toEqual([]);
    expect(places.filter((x) => x.parentId === P.office && x.deletedAt)).toHaveLength(8);
    expect((await inventoryApi.place(P.office)).addCompartments).toEqual({ parentCode: 'OF01' });
    expect(desk?.deletedAt).toBeNull();
  });

  it('refuses a template that isn’t furniture, a body that names the place’s own things, a side on a square grid and a count on a grid', async () => {
    const { state } = setup();
    const before = state.inventory.places.length;
    const status = async (body: unknown) =>
      (await refused(add(P.office, body as AddCompartmentsBody))).status;
    expect(await status({ template: { builtin: 'rack_19_42' } })).toBe(400);
    expect(await status({ template: { builtin: 'cube_2x4' }, name: 'Other' })).toBe(400);
    expect(await status({ template: { builtin: 'cube_2x4' }, units: 12 })).toBe(400);
    expect(await status({ template: { builtin: 'cube_2x2' }, orientation: 'side' })).toBe(400);
    expect(await status({ template: { builtin: 'cube_2x4' }, count: 3 })).toBe(400);
    // The server's answers: an unknown built-in is a 400, a template of another's an 404.
    const unknown = await refused(add(P.office, { template: { builtin: 'nonsense' } }));
    expect([unknown.status, unknown.hint]).toEqual([400, 'Check body.template.']);
    // A rack's key passes the schema (the server's enum holds both lists) and is no furniture.
    const rackKey = await refused(add(P.office, { template: { builtin: 'rack_19_42' } }));
    expect([rackKey.status, rackKey.hint]).toEqual([
      400,
      'Check body.template: there is no such built-in template.',
    ]);
    // A custom rack template is a rack, not a missing built-in.
    mockPlaceTemplates(state.inventory).push({
      id: '01900000-0000-7000-8000-00000000a4c4',
      name: 'Own rack',
      layout: { kind: 'rack', units: 24, width: 19, numbering: 'top', mount: 'floor' },
      kindKey: 'furniture',
      compartmentKindKey: null,
      compartmentName: null,
      codePattern: null,
      locations: [{ id: IDS.home, name: 'Home' }],
      rowVersion: 1,
    });
    const ownRack = await refused(
      add(P.office, { template: { id: '01900000-0000-7000-8000-00000000a4c4' } }),
    );
    expect([ownRack.status, ownRack.hint]).toEqual([
      400,
      'Check body.template: racks have units, not compartments.',
    ]);
    expect(await status({ template: { id: '01900000-0000-7000-8000-00000000dead' } })).toBe(404);
    expect(state.inventory.places.length).toBe(before);
  });

  it('answers 400, not 500, to an empty body or no template, and checks the body before anything else', async () => {
    const { state } = setup();
    const status = async (id: string, body?: unknown) =>
      (await refused(add(id, body as AddCompartmentsBody))).status;
    expect(await status(P.office)).toBe(400);
    expect(await status(P.office, {})).toBe(400);
    expect(await status(P.office, { template: {} })).toBe(400);
    // The body's schema comes first: `name` and an unknown template are 400 even on a place
    // that would be 409 (the Unplaced area) or 404 (no such place).
    expect(await status(P.homeUnplaced, { template: { builtin: 'nonsense' }, name: 'X' })).toBe(
      400,
    );
    // Both at once: the shape's issue first, then the unrecognised key (the server's order).
    const both = await refused(
      add(P.office, { template: { builtin: 'nonsense' }, name: 'X' } as AddCompartmentsBody),
    );
    expect(both.hint).toBe('Check body.template, body.');
    const extra = await refused(
      add(P.office, { template: { builtin: 'cube_2x4' }, name: 'X' } as AddCompartmentsBody),
    );
    expect(extra.hint).toBe('Check body.');
    expect(await status(P.homeUnplaced, { template: { builtin: 'cube_2x4' } })).toBe(409);
    // An unknown built-in fails the schema, before the place (404) and its offer (409): with no
    // `name` too.
    expect(await status(P.homeUnplaced, { template: { builtin: 'nonsense' } })).toBe(400);
    expect(
      await status('01900000-0000-7000-8000-00000000beef', { template: { builtin: 'nonsense' } }),
    ).toBe(400);
    expect(await status('01900000-0000-7000-8000-00000000beef', { name: 'X' })).toBe(400);
    expect(
      await status('01900000-0000-7000-8000-00000000beef', { template: { builtin: 'cube_2x4' } }),
    ).toBe(404);
    expect(state.inventory.places.find((x) => x.id === P.office)?.layout).toBeUndefined();
  });

  it('refuses a name over 120 characters and a code taken meanwhile, writing nothing', async () => {
    const { state } = setup();
    const places = state.inventory.places;
    const office = places.find((x) => x.id === P.office);
    if (!office) throw new Error('fixture');
    office.ownCodes = ['OF01'];
    const before = places.length;
    const long = await refused(
      add(P.office, { template: { builtin: 'cube_2x4' }, compartmentName: 'x'.repeat(121) }),
    );
    expect([long.status, long.hint]).toEqual([
      400,
      'Check body.compartmentName: each name is 1 to 120 characters.',
    ]);
    const needsCode = await refused(
      add(P.bedroom, { template: { builtin: 'cube_2x4' }, codePattern: '{parent}-{n}' }),
    );
    expect([needsCode.status, needsCode.hint]).toEqual([
      400,
      'Give the furniture its own code: the compartments’ codes start with it.',
    ]);
    // Another place in the location holds OF01-3 already.
    const other = places.find((x) => x.id === P.kitchen);
    if (other) other.ownCodes = ['OF01-3'];
    const taken = await refused(
      add(P.office, { template: { builtin: 'cube_2x4' }, codePattern: '{parent}-{n}' }),
    );
    expect([taken.status, taken.hint, taken.details]).toEqual([
      409,
      'OF01-3 is already on something else here.',
      { failed: { code: 'OF01-3', reason: 'taken' } },
    ]);
    expect(places.length).toBe(before);
    expect(office.layout).toBeUndefined();
  });
});

describe('Add compartments… on a place’s page (#436)', () => {
  const ENTRY = /^Add compartments…/;
  const RACK = { kind: 'rack', units: 12, width: 19, numbering: 'bottom', mount: 'floor' } as const;
  const planned = (code: string[] | null = null) => {
    const state = notRooms(ownerScenario());
    const office = state.inventory.places.find((x) => x.id === P.office);
    if (office && code) office.ownCodes = code;
    return state;
  };
  const rename = () => screen.findByRole('button', { name: /^Rename/ });
  /** The sheet in German (locales/de/messages.po). */
  const DE = {
    entry: /^Fächer hinzufügen…/,
    dialog: 'Fächer zu Office hinzufügen',
    template: /Vorlage$/,
    add: 'Hinzufügen',
    room: 'Ein Raum kann keine Fächer haben: Wenn das ein Möbelstück ist, ändere zuerst seine Art.',
  };
  async function openAdd(user: Awaited<ReturnType<typeof renderApp>>['user']) {
    await user.click(await screen.findByRole('button', { name: ENTRY }));
    const dialog = await screen.findByRole('dialog', { name: 'Add compartments to Office' });
    // The form is a chunk of its own, fetched when the sheet opens.
    await within(dialog).findByRole('button', { name: /Template$/ });
    return dialog;
  }

  it('shows Add compartments… on a plain place', async () => {
    await renderApp(`/p/${P.office}`, { state: planned() });
    await findHeading('Office');
    expect(await screen.findByRole('button', { name: ENTRY })).toBeVisible();
  });

  // Each kind of place the server won't take it for, made so by the mock as by the server.
  const refusedKinds = {
    furniture: async () => {
      await written.post(p.placeAddCompartments(P.bedroom), { template: { builtin: 'cube_2x4' } });
      return P.bedroom;
    },
    compartment: async (state: ReturnType<typeof planned>) => {
      await written.post(p.placeAddCompartments(P.bedroom), { template: { builtin: 'cube_2x4' } });
      return state.inventory.places.find((x) => x.parentId === P.bedroom && x.cell)?.id as string;
    },
    floor: async (state: ReturnType<typeof planned>) => {
      const floor = state.inventory.places.find((x) => x.id === P.livingRoom);
      if (floor) floor.kindKey = 'floor';
      return P.livingRoom;
    },
    room: async () => P.livingRoom,
    rack: async (state: ReturnType<typeof planned>) => {
      const rack = state.inventory.places.find((x) => x.id === P.kitchen);
      if (rack) Object.assign(rack, { kindKey: 'furniture', rackLayout: RACK });
      return P.kitchen;
    },
  };
  it.each(Object.keys(refusedKinds) as (keyof typeof refusedKinds)[])(
    'does not show Add compartments… on a %s',
    async (kind) => {
      const state = notRooms(ownerScenario());
      vi.stubGlobal('fetch', createMockApi(state).fetch);
      const id = await refusedKinds[kind](state);
      await renderApp(`/p/${id}`, { state });
      // Manage is drawn (Rename is in it), and the entry is not.
      await rename();
      expect(screen.queryByRole('button', { name: ENTRY })).toBeNull();
    },
  );

  it('says on a room to change its kind first, as a greyed-out row that is no button', async () => {
    const { user } = await renderApp(`/p/${P.livingRoom}`, { state: ownerScenario() });
    expect(await screen.findByText('If this is furniture, change its kind first')).toBeVisible();
    expect(screen.getByText('Add compartments…')).toHaveClass('text-ink-3');
    expect(screen.queryByRole('button', { name: ENTRY })).toBeNull();
    // Doing so, under Rename, turns it into the entry.
    await user.click(await rename());
    const dialog = await screen.findByRole('dialog', { name: 'Rename Living room' });
    await user.click(within(dialog).getByRole('radio', { name: 'Closet' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: ENTRY })).toBeVisible();
    expect(screen.queryByText('If this is furniture, change its kind first')).toBeNull();
  });

  it('the Unplaced area has no Manage section at all, so no entry (guarded by isUnplaced)', async () => {
    await renderApp(`/p/${P.homeUnplaced}`, { state: ownerScenario() });
    await findHeading(/Unplaced/);
    expect(screen.queryByRole('heading', { name: 'Manage' })).toBeNull();
    expect(screen.queryByRole('button', { name: ENTRY })).toBeNull();
  });

  it('a viewer does not see the entry', async () => {
    const state = planned();
    for (const l of state.locations) if (l.id === IDS.home) l.role = 'viewer';
    await renderApp(`/p/${P.office}`, { state });
    await findHeading('Office');
    expect(screen.queryByRole('button', { name: ENTRY })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Rename/ })).toBeNull();
  });

  it('the dialog has no Name and no own-code field, and no rack templates', async () => {
    const { user } = await renderApp(`/p/${P.office}`, { state: planned() });
    const dialog = await openAdd(user);
    expect(within(dialog).queryByLabelText('Name')).toBeNull();
    expect(within(dialog).queryByLabelText('Its own code (optional)')).toBeNull();
    expect(within(dialog).getByLabelText('Compartment names')).toBeVisible();
    expect(within(dialog).getByLabelText('Compartment codes (optional)')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: /Template$/ }));
    expect(await screen.findByRole('option', { name: 'Bookcase' })).toBeVisible();
    expect(screen.queryByRole('option', { name: /rack|\dU/ })).toBeNull();
  });

  it('previews the compartment codes from the place’s own code', async () => {
    const { user } = await renderApp(`/p/${P.office}`, { state: planned(['KX01']) });
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('radio', { name: 'On its side' }));
    await user.type(
      within(dialog).getByLabelText('Compartment codes (optional)'),
      '{{parent}-F{{col:02}{{row:02}',
    );
    expect(within(dialog).getByText('KX01-F0101 … KX01-F0402')).toBeVisible();
    await user.clear(within(dialog).getByLabelText('Compartment names'));
    await user.type(within(dialog).getByLabelText('Compartment names'), '{{parent_name} {{n}');
    expect(
      within(dialog).getByText(
        (_, el) => el?.tagName === 'P' && el.textContent === 'Office 1 … Office 8',
      ),
    ).toBeVisible();
  });

  it('posts the template, orientation, names and code pattern to the place, and offers Undo', async () => {
    const { user, mock, queryClient } = await renderApp(`/p/${P.office}`, {
      state: planned(['KX01']),
    });
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('radio', { name: 'On its side' }));
    await user.type(
      within(dialog).getByLabelText('Compartment codes (optional)'),
      '{{parent}-F{{col:02}{{row:02}',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));

    // The body first, before anything waits for a toast: what is the place's own is not sent.
    await waitFor(() =>
      expect(mock.lastCall('POST', p.placeAddCompartments(P.office))).toBeDefined(),
    );
    const call = mock.lastCall('POST', p.placeAddCompartments(P.office));
    for (const own of ['name', 'code', 'parentId', 'id'])
      expect(call?.body).not.toHaveProperty(own);
    expect(call?.body).toEqual({
      template: { builtin: 'cube_2x4' },
      orientation: 'side',
      compartmentName: 'Cube {n}',
      codePattern: '{parent}-F{col:02}{row:02}',
    });
    expect(await within(region()).findByText('Added compartments to Office')).toBeVisible();
    expect(within(region()).getByText('With 8 places inside')).toBeVisible();
    // The dialog closes; the page now offers no second round.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.queryByRole('button', { name: ENTRY })).toBeNull());
    expect(queryClient.isFetching()).toBe(0);

    await user.click(within(region()).getByRole('button', { name: 'Undo' }));
    expect(await within(region()).findByText('Undone')).toBeVisible();
    expect(await screen.findByRole('button', { name: ENTRY })).toBeVisible();
  });

  it('says the place needs a code when the pattern uses {parent} and it has none, and sends nothing', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`, { state: planned() });
    const dialog = await openAdd(user);
    await user.type(
      within(dialog).getByLabelText('Compartment codes (optional)'),
      '{{parent}-{{n}',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(
      within(dialog).getByText('Give the place its own code first: these codes start with it.'),
    ).toBeVisible();
    expect(mock.lastCall('POST', p.placeAddCompartments(P.office))).toBeUndefined();
  });

  it('names a refused code and keeps the dialog open', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`, { state: planned(['KX01']) });
    mock.on('POST', p.placeAddCompartments(P.office), () =>
      err(409, 'conflict', 'That conflicts with the current state.', undefined, {
        failed: { code: 'KX01-3', reason: 'taken' },
      }),
    );
    const dialog = await openAdd(user);
    await user.type(
      within(dialog).getByLabelText('Compartment codes (optional)'),
      '{{parent}-{{n}',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(
      await within(dialog).findByText('KX01-3 is already on something else here.'),
    ).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Add compartments to Office' })).toBeVisible();
  });

  it('says why the server refuses the place, by its problem, not its hint (#759)', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`, { state: planned() });
    mock.on('POST', p.placeAddCompartments(P.office), () =>
      err(409, 'conflict', 'That conflicts with the current state.', 'An English hint.', {
        problem: 'furniture',
      }),
    );
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(
      await within(dialog).findByText(
        'This place already has compartments: change its layout instead.',
      ),
    ).toBeVisible();
    expect(within(dialog).queryByText('An English hint.')).not.toBeInTheDocument();
  });

  it('never shows a hint worded for the API: a name too long says so in words (#759)', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`, { state: planned() });
    const HINT = 'Check body.compartmentName: each name is 1 to 120 characters.';
    mock.on('POST', p.placeAddCompartments(P.office), () =>
      err(400, 'validation', 'The request is not valid.', HINT, {
        problem: 'compartment_name_length',
      }),
    );
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(
      await within(dialog).findByText(
        "Each compartment's name is 1 to 120 characters. Make the names shorter.",
      ),
    ).toBeVisible();
    expect(within(dialog).queryByText(HINT)).not.toBeInTheDocument();
  });

  it('says it in the person’s language, never the server’s English (#759)', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`, {
      state: planned(),
      locale: 'de',
    });
    const HINT = 'A room can’t take compartments: if this is furniture, change its kind first.';
    mock.on('POST', p.placeAddCompartments(P.office), () =>
      err(409, 'conflict', 'That conflicts with the current state.', HINT, { problem: 'room' }),
    );
    await user.click(await screen.findByRole('button', { name: DE.entry }));
    const dialog = await screen.findByRole('dialog', { name: DE.dialog });
    await within(dialog).findByRole('button', { name: DE.template });
    await user.click(within(dialog).getByRole('button', { name: DE.add }));
    expect(await within(dialog).findByText(DE.room)).toBeVisible();
    expect(within(dialog).queryByText(HINT)).not.toBeInTheDocument();
  });

  it('closes cleanly once the compartments are in: the page is usable and focus is not lost', async () => {
    const { user } = await renderApp(`/p/${P.office}`, { state: planned() });
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await within(region()).findByText('Added compartments to Office');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Not inert any more, and focus is on something that is still on the page.
    expect(screen.getByRole('heading', { name: 'Office' })).toBeVisible();
    expect(document.activeElement?.isConnected).toBe(true);
    expect(document.activeElement).not.toBe(dialog);
    // And the sheet's open state was reset with it: when Undo brings the entry back, the
    // dialog does not open again by itself.
    await user.click(within(region()).getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: ENTRY })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays open while the lists refresh, even after the place no longer offers the entry', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`, { state: planned() });
    // The contents list is held back once Add is pressed: the place is back first, and it no
    // longer offers Add compartments…, while the success callback still waits for the lists.
    let held = false;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mock.on('GET', p.placeContents(P.office), async () => {
      if (held) await gate;
      return PASS;
    });
    const dialog = await openAdd(user);
    held = true;
    try {
      await user.click(within(dialog).getByRole('button', { name: 'Add' }));
      // hidden: the page behind the dialog is inert, so the entry is looked for there too.
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: ENTRY, hidden: true })).toBeNull(),
      );
      expect(screen.getByRole('dialog', { name: 'Add compartments to Office' })).toBeVisible();
      expect(screen.queryByText('Added compartments to Office')).toBeNull();
    } finally {
      // A failed check must not leave the gate shut.
      release();
    }
    await waitFor(() =>
      expect(within(region()).getByText('Added compartments to Office')).toBeVisible(),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Cancel closes the dialog and gives focus back to the menu entry', async () => {
    const { user } = await renderApp(`/p/${P.office}`, { state: planned() });
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: ENTRY })).toHaveFocus());
  });

  it('refreshes the map after adding', async () => {
    const { user, queryClient } = await renderApp(`/p/${P.office}`, { state: planned() });
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await within(region()).findByText('Added compartments to Office');
    expect(spy).toHaveBeenCalledWith({ queryKey: mapKeys.all });
  });

  describe('on a phone', () => {
    let phone: ReturnType<typeof fakeVisualViewport>;
    beforeEach(() => {
      phone = fakeVisualViewport(844);
    });
    afterEach(() => phone.restore());

    it('works at 375 px: the first field and the Add button stay reachable with a short viewport', async () => {
      const { user } = await renderApp(`/p/${P.office}`, { state: planned() });
      const dialog = await openAdd(user);
      // The keyboard opens: the overlay follows the visible box, the sheet scrolls inside it.
      phone.keyboard(380, 0);
      const overlay = overlayOf(dialog);
      expect(overlay.style.height).toBe('380px');
      const body = dialog.closest('[class*="rounded-t-2xl"]');
      expect(body?.className).toContain('max-h-[calc(var(--sheet-vh,100dvh)*0.92)]');
      expect(within(dialog).getByRole('button', { name: /Template$/ })).toBeVisible();
      expect(within(dialog).getByRole('button', { name: 'Add' })).toBeVisible();
      // Logical CSS only: nothing in the form pins a physical side.
      expect(dialog.innerHTML).not.toMatch(/\b(?:ml|mr|pl|pr|left|right)-/);
    });
  });
});
