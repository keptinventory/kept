/**
 * Dragging things onto a place in the tree (#545, D414): a thing's row dropped on a place or a box
 * in the place tree, beside the page or inside it, moves it there by the move picker's own move
 * (POST /things/move, Undo from the toast). With Select on, a ticked row takes the whole
 * selection. A drop is refused onto where they already are, a box onto itself, a viewer's tree or
 * another location's. One thing on a rack opens its position sheet. The keyboard's way is the
 * picker: Select, tick, Move. Against the mock server.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredPlace } from '@/api/inventory/mock/db';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths } from '@/api/inventory/paths';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi } from '@/api/mock/server';
import { AppProviders } from '@/app-providers';
import { usePlaceTree } from '@/components/places/api';
import { ContentsList, contentsSearch } from '@/components/places/contents-list';
import { PlacesPanel } from '@/components/places/tree';
import { activateLocale } from '@/i18n/i18n';
import { plainText } from '@/lib/bidi';
import { findHeading, renderApp } from '@/test/app';

const P = INV_IDS.place;
const T = INV_IDS.thing;
const RACK = '01970000-0000-7000-8000-00000000a001';

/** A screen 1280 px wide: the place tree stands beside the page. */
function wide() {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: ['(min-width: 768px)', '(min-width: 1024px)', '(min-width: 1280px)'].includes(q),
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}
afterEach(() => vi.unstubAllGlobals());

/** The browser's DataTransfer as a drag carries it: data written at the start, types listed. */
function transfer() {
  const store: Record<string, string> = {};
  const dataTransfer = {
    types: [] as string[],
    setData: (k: string, v: string) => {
      store[k] = v;
      dataTransfer.types.push(k);
    },
    getData: (k: string) => store[k] ?? '',
    effectAllowed: 'none',
    dropEffect: 'none',
  };
  return dataTransfer;
}

/**
 * Drags `from` onto `to`: start, enter, over, drop. Returns whether the target took it, as the
 * browser asks: a target that cancels dragover accepts the drop.
 */
function drag(from: HTMLElement, to: HTMLElement) {
  const dataTransfer = transfer();
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragEnter(to, { dataTransfer });
  const took = !fireEvent.dragOver(to, { dataTransfer });
  fireEvent.drop(to, { dataTransfer });
  fireEvent.dragEnd(from, { dataTransfer });
  return took;
}

const panel = () => screen.findByRole('navigation', { name: 'Places in Home' });
const contents = () => screen.findByRole('list', { name: /^Contents of/ });
const moves = (mock: { calls: { method: string; path: string }[] }) =>
  mock.calls.filter((c) => c.method === 'POST' && c.path === inventoryPaths.move);

function asViewer(state: MockState = ownerScenario()) {
  const home = state.locations.find((l) => l.id === IDS.home);
  if (home) home.role = 'viewer';
  return state;
}

/** An empty 12U rack in the office (as racks.test.tsx makes one). */
function withRack() {
  const state = ownerScenario();
  const office = state.inventory.places.find((x) => x.id === P.office) as StoredPlace;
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
    ownCodes: ['WALL1'],
  });
  return state;
}

describe('dropping onto the place tree beside the page', () => {
  it('moves a thing onto a place by the move route, and Undo puts it back', async () => {
    wide();
    const { user, mock } = await renderApp(`/p/${P.homeUnplaced}`);
    const tree = await panel();
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });
    const kitchen = within(tree).getByRole('link', { name: 'Kitchen' });

    expect(drag(phone, kitchen)).toBe(true);
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: P.kitchen },
      }),
    );
    expect(mock.state.inventory.things.find((x) => x.id === T.phone)?.placeId).toBe(P.kitchen);

    const toast = await screen.findByText('Moved Galaxy S23 to Kitchen');
    const region = toast.closest('[role="alertdialog"], [role="region"]') as HTMLElement;
    await user.click(within(region).getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(
        mock.calls.filter((c) => c.method === 'POST' && /\/audit\/[^/]+\/undo$/.test(c.path)),
      ).toHaveLength(1),
    );
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(mock.state.inventory.things.find((x) => x.id === T.phone)?.placeId).toBe(P.homeUnplaced);
  });

  it('moves a thing into a box in the tree', async () => {
    wide();
    const { mock } = await renderApp(`/p/${P.homeUnplaced}`);
    const tree = await panel();
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });
    const box = within(tree).getByRole('link', { name: /^Box 3/ });

    expect(drag(phone, box)).toBe(true);
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { containerId: T.box3 },
      }),
    );
    expect(await screen.findByText('Moved Galaxy S23 to Box 3')).toBeInTheDocument();
  });

  it('with Select on, dragging a ticked thing moves every ticked thing, with one Undo', async () => {
    wide();
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    const tree = await panel();
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Samsung TV, 55″' }));
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });

    expect(drag(phone, within(tree).getByRole('link', { name: 'Kitchen' }))).toBe(true);
    await waitFor(() => expect(moves(mock)).toHaveLength(1));
    const body = mock.lastCall('POST', inventoryPaths.move)?.body as {
      thingIds: string[];
      to: unknown;
    };
    expect([...body.thingIds].sort()).toEqual([T.phone, T.tv].sort());
    expect(body.to).toEqual({ placeId: P.kitchen });
    expect(await screen.findByText('Moved 2 things to Kitchen')).toBeInTheDocument();
    // The selection is done with, as after Move.
    expect(await screen.findByRole('button', { name: 'Select' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select Galaxy S23' })).toBeNull();
  });

  it('with Select on and one thing ticked, dragging it moves it and ends Select', async () => {
    wide();
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    const tree = await panel();
    await contents();
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });

    expect(drag(phone, within(tree).getByRole('link', { name: 'Kitchen' }))).toBe(true);
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: P.kitchen },
      }),
    );
    expect(await screen.findByText('Moved Galaxy S23 to Kitchen')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Select' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select Galaxy S23' })).toBeNull();
  });

  it('a thing dropped on a rack goes in, and its position sheet opens for a unit', async () => {
    wide();
    const { mock } = await renderApp(`/p/${P.homeUnplaced}`, { state: withRack() });
    const tree = await panel();
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });

    expect(drag(phone, within(tree).getByRole('link', { name: 'Wall rack' }))).toBe(true);
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: RACK },
      }),
    );
    // The names are isolated in the title (lib/bidi.ts).
    const sheet = await screen.findByRole('dialog', {
      name: (n) => plainText(n) === 'Galaxy S23 in Wall rack',
    });
    expect(within(sheet).getByLabelText('Starts at')).toBeInTheDocument();
  });

  it('a place inside the page (All places, on a narrower screen) takes a drop too', async () => {
    const { mock } = await renderApp(`/p/${P.homeUnplaced}`);
    await findHeading(/Unplaced/);
    const outline = (
      await screen.findByText(
        (_, el) => el?.tagName === 'SUMMARY' && el.textContent === 'All places',
      )
    ).closest('details') as HTMLElement;
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });

    expect(drag(phone, within(outline).getByRole('link', { name: 'Kitchen' }))).toBe(true);
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: P.kitchen },
      }),
    );
  });
});

describe('refused drops', () => {
  it('onto the place it is already in: nothing lights up, nothing moves', async () => {
    wide();
    const { mock } = await renderApp(`/p/${P.kitchen}`);
    const tree = await panel();
    const extinguisher = within(await contents()).getByRole('link', { name: /Fire extinguisher/ });
    expect(extinguisher.closest('[draggable="true"]')).not.toBeNull();
    const kitchen = within(tree).getByRole('link', { name: 'Kitchen' });

    expect(drag(extinguisher, kitchen)).toBe(false);
    expect(kitchen.closest('[data-drop-target]')).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(moves(mock)).toHaveLength(0);
  });

  it('a box onto itself', async () => {
    wide();
    const { mock } = await renderApp(`/p/${P.hallwayCloset}`);
    const tree = await panel();
    const box = within(await contents()).getByRole('link', { name: /^Box 3/ });
    expect(box.closest('[draggable="true"]')).not.toBeNull();

    expect(drag(box, within(tree).getByRole('link', { name: /^Box 3/ }))).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(moves(mock)).toHaveLength(0);
  });

  it('a viewer: the rows are not draggable and the tree takes nothing', async () => {
    wide();
    const { mock } = await renderApp(`/p/${P.homeUnplaced}`, { state: asViewer() });
    const tree = await panel();
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });
    expect(phone.closest('[draggable="true"]')).toBeNull();

    expect(drag(phone, within(tree).getByRole('link', { name: 'Kitchen' }))).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(moves(mock)).toHaveLength(0);
  });

  it("another location's places: the picker's warning comes first, so a drop never skips it", async () => {
    const mock = createMockApi(ownerScenario());
    vi.stubGlobal('fetch', mock.fetch);
    await activateLocale('en', 'western');
    const root = createRootRoute({ component: Outlet });
    const page = createRoute({
      getParentRoute: () => root,
      path: '/',
      validateSearch: contentsSearch,
      component: function Both() {
        const garage = usePlaceTree(IDS.garage);
        return (
          <>
            <ContentsList
              parent={{ kind: 'place', id: P.homeUnplaced, locationId: IDS.home, name: 'Unplaced' }}
              canEdit
            />
            {garage.data ? (
              <PlacesPanel
                places={garage.data.places}
                boxes={garage.data.boxes}
                location={{ id: IDS.garage, name: 'Garage' }}
              />
            ) : null}
          </>
        );
      },
    });
    const others = ['/p/$id', '/t/$id', '/loc/$id'].map((path) =>
      createRoute({ getParentRoute: () => root, path, component: () => null }),
    );
    const router = createRouter({
      routeTree: root.addChildren([page, ...others]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <AppProviders locale="en">
        <QueryClientProvider client={qc}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AppProviders>,
    );
    const garage = await screen.findByRole('navigation', { name: 'Places in Garage' });
    const phone = within(await contents()).getByRole('link', { name: /Galaxy S23/ });

    expect(drag(phone, within(garage).getByRole('link', { name: 'Shelves' }))).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(moves(mock)).toHaveLength(0);
  });

  it('a drag that came from another tab or app (nothing dragged here)', async () => {
    wide();
    const { mock } = await renderApp(`/p/${P.homeUnplaced}`);
    const kitchen = within(await panel()).getByRole('link', { name: 'Kitchen' });
    const dataTransfer = transfer();
    dataTransfer.setData('application/x-kept-thing', T.phone);
    expect(fireEvent.dragOver(kitchen, { dataTransfer })).toBe(true);
    fireEvent.drop(kitchen, { dataTransfer });
    await new Promise((r) => setTimeout(r, 50));
    expect(moves(mock)).toHaveLength(0);
  });
});

describe('without dragging', () => {
  it('the keyboard moves a thing to a place in the tree: Select, tick, Move, pick, Move here', async () => {
    wide();
    const { user, mock } = await renderApp(`/p/${P.homeUnplaced}`);
    await panel();
    await contents();
    screen.getByRole('button', { name: 'Select' }).focus();
    await user.keyboard('{Enter}');
    (await screen.findByRole('checkbox', { name: 'Select Galaxy S23' })).focus();
    await user.keyboard(' ');
    screen.getByRole('button', { name: 'Move' }).focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Move to…' });
    const kitchen = await within(dialog).findByRole('radio', { name: /^Kitchen/ });
    kitchen.focus();
    await user.keyboard(' ');
    expect(kitchen).toBeChecked();
    within(dialog).getByRole('button', { name: 'Move here' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: P.kitchen },
      }),
    );
    expect(await screen.findByText('Moved to Kitchen')).toBeInTheDocument();
  });
});
