/**
 * Browse: the Location, Place and Container views and every place operation, against the mock
 * server. Each screen is checked by keyboard, right to left, as a
 * viewer, and with the Labels module off.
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
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths } from '@/api/inventory/paths';
import type { ResolvedField } from '@/api/inventory/types';
import { IDS, type MockState, ownerScenario } from '@/api/mock/fixtures';
import { PASS } from '@/api/mock/kit';
import { createMockApi, MockReply } from '@/api/mock/server';
import { AppProviders } from '@/app-providers';
import { ContentsList, contentsSearch } from '@/components/places/contents-list';
import { PlaceIcon } from '@/components/places/place-icon';
import { activateLocale } from '@/i18n/i18n';
import { setPlaceTreeBeside, setSidebarPref } from '@/lib/prefs';
import { pageStore } from '@/pwa/page-store';
import { findHeading, pathOf, renderApp } from '@/test/app';
import { openFilters } from '@/test/filters';
import { expectLogicalOnly } from '@/test/render';

const P = INV_IDS.place;
const T = INV_IDS.thing;

/** Ibrahim with a different role in Home. */
function asRole(role: 'viewer' | 'member' | 'admin', state: MockState = ownerScenario()) {
  const home = state.locations.find((l) => l.id === IDS.home);
  if (home) home.role = role;
  return state;
}

const list = (name: string | RegExp) => screen.findByRole('list', { name });

/** GETs of a place's page or contents after the POST to `write` that ended it. */
function asksAgain(
  mock: { calls: { method: string; path: string }[] },
  write: string,
  id: string,
): string[] {
  const at = mock.calls.findIndex((c) => c.method === 'POST' && c.path === write);
  expect(at).toBeGreaterThan(-1);
  const gone = [inventoryPaths.place(id), inventoryPaths.placeContents(id)];
  return mock.calls
    .slice(at + 1)
    .filter((c) => c.method === 'GET' && gone.includes(c.path))
    .map((c) => c.path);
}

describe('the location page', () => {
  it('shows Add here, the Unplaced card, then places before things with their paths', async () => {
    await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    const add = await screen.findByRole('region', { name: 'Add here' });
    expect(
      within(add)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Thing', 'Box / container', 'Room or spot', 'Borrowed thing']);
    expect(screen.getByRole('link', { name: /Captured into Home/ })).toHaveAttribute(
      'href',
      `/p/${P.homeUnplaced}`,
    );
    expect(screen.getByRole('button', { name: 'Sort them' })).toBeInTheDocument();
    const rows = within(await list('Contents of Home')).getAllByRole('link');
    const names = rows.map((r) => r.textContent ?? '');
    // Places first, A to Z (never the Unplaced area as a row), then things.
    expect(names[0]).toMatch(/^Bedroom/);
    expect(names.findIndex((n) => n.startsWith('Kitchen'))).toBeLessThan(
      names.findIndex((n) => n.includes('Galaxy S23')),
    );
    expect(names.some((n) => n.startsWith('Unplaced'))).toBe(false);
    // A thing at depth says where it is.
    expect(
      screen.getByRole('link', { name: /HDMI cable, 2 m.*Office.*Desk drawer.*Cable box/ }),
    ).toBeInTheDocument();
    // The settings links are still there for the owner.
    expect(screen.getByRole('link', { name: /Members and roles/ })).toBeInTheDocument();
  });

  it("counts its things from the location itself, without waiting for Home's counts", async () => {
    const state = ownerScenario();
    const live = state.inventory.things.filter(
      (t) => t.locationId === IDS.home && !t.deletedAt,
    ).length;
    await renderApp(`/loc/${IDS.home}`, {
      state,
      setup: (mock) => mock.hang('GET', inventoryPaths.home),
    });
    await findHeading('Home');
    await waitFor(() =>
      expect(document.querySelector('main')?.textContent).toContain(`, ${live} things, `),
    );
  });

  it('search narrows places and things, and lives in the URL', async () => {
    const { user, router } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    await user.type(screen.getByRole('searchbox', { name: 'Search Home' }), 'kitch');
    await waitFor(() => expect(router.state.location.search).toMatchObject({ q: 'kitch' }));
    const rows = within(await list('Contents of Home')).getAllByRole('link');
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringMatching(/^Kitchen/)]);
  });

  it('the search box keeps the keyboard when Select and Export leave its row and come back', async () => {
    const { user, router } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    const box = screen.getByRole('searchbox', { name: 'Search Home' });
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument();
    await user.type(box, 'kitch');
    await waitFor(() => expect(router.state.location.search).toMatchObject({ q: 'kitch' }));
    await list('Contents of Home');
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
    expect(box).toHaveFocus();
    await user.clear(box);
    await screen.findByRole('button', { name: 'Select' });
    expect(box).toHaveFocus();
  });

  it('the Display button sorts Z to A and newest first, in the strip row', async () => {
    const { user, router } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    const thingNames = async () =>
      within(await list('Contents of Home'))
        .getAllByRole('link')
        .filter((r) => r.getAttribute('href')?.startsWith('/t/'))
        .map((r) => r.textContent ?? '');
    const before = await thingNames();
    const display = screen.getByRole('button', { name: /^Display options/ });
    expect(display).toHaveAccessibleName('Display options: sorted by Name, A to Z');
    expect(screen.queryByText('Sort by')).toBeNull();
    await user.click(display);
    let sheet = await screen.findByRole('dialog', { name: 'Display' });
    await user.click(within(sheet).getByRole('menuitemradio', { name: 'Z to A' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ dir: 'desc' }));
    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    await waitFor(async () => expect((await thingNames())[0]).not.toBe(before[0]));
    // A date sort starts at newest first, and turns around to oldest first.
    await user.click(screen.getByRole('button', { name: /^Display options/ }));
    sheet = await screen.findByRole('dialog', { name: 'Display' });
    await user.click(within(sheet).getByRole('menuitemradio', { name: 'Last seen' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ sort: 'lastSeen' }));
    expect(router.state.location.search).not.toHaveProperty('dir');
    await user.click(within(sheet).getByRole('menuitemradio', { name: 'Oldest first' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ dir: 'asc' }));
    // A location lays out as a list or a grid (1.1); a container's choice is list or photos.
    expect(within(sheet).getByText('Layout')).toBeInTheDocument();
    expect(within(sheet).getByRole('menuitemradio', { name: 'Grid' })).toBeInTheDocument();
  });

  it('the Unplaced chip narrows things to the Unplaced area', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    const sheet = await openFilters(user);
    await user.click(within(sheet).getByRole('option', { name: 'Unplaced' }));
    expect(
      await screen.findByRole('button', { name: 'Remove the Unplaced filter' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Contents of Home' }))
          .getAllByRole('link')
          .map((r) => r.textContent),
      ).toEqual([expect.stringMatching(/Untitled draft/), expect.stringMatching(/Galaxy S23/)]),
    );
  });

  it('adds a room or spot at the top level, by keyboard', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    (await screen.findByRole('button', { name: 'Room or spot' })).focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Add a room or spot to Home' });
    await user.keyboard('{Enter}');
    expect(
      within(dialog).getByText('Give it a name, like Shelf A or Balcony.'),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Name'), 'Balcony');
    expect(within(dialog).getByRole('radio', { name: 'Room' })).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: 'Spot' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.locationPlaces(IDS.home))?.body).toEqual({
        name: 'Balcony',
        kindKey: 'zone',
      }),
    );
    expect(
      await within(screen.getByRole('list', { name: 'Contents of Home' })).findByRole('link', {
        name: /^Balcony/,
      }),
    ).toBeInTheDocument();
  });

  it('adds a thing into the Unplaced area', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    await user.click(await screen.findByRole('button', { name: 'Thing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a thing to Home' });
    await user.type(within(dialog).getByLabelText('Name'), 'Umbrella{Enter}');
    // The full create sheet, with where already set to the Unplaced area.
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.things)?.body).toMatchObject({
        locationId: IDS.home,
        placeId: P.homeUnplaced,
        name: 'Umbrella',
      }),
    );
    expect(await screen.findByText('Added Umbrella')).toBeInTheDocument();
  });

  it('a box gets the built-in Box / bin type', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    await user.click(await screen.findByRole('button', { name: 'Box / container' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a box to Home' });
    await user.type(within(dialog).getByLabelText('Name'), 'Box 9');
    await waitFor(() => expect(mock.calls.some((c) => c.path.endsWith('/types'))).toBe(true));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.things)?.body).toMatchObject({
        name: 'Box 9',
        typeId: INV_IDS.type.boxBin,
      }),
    );
  });

  it('a viewer browses only: no Add here, no Select, no Sort them', async () => {
    await renderApp(`/loc/${IDS.home}`, { state: asRole('viewer') });
    await list('Contents of Home');
    expect(screen.queryByRole('region', { name: 'Add here' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sort them' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Captured into Home/ })).toBeInTheDocument();
  });

  it('renders right to left in Arabic', async () => {
    await renderApp(`/loc/${IDS.family}`, { locale: 'ar' });
    await findHeading('بيت العائلة');
    await screen.findByRole('list', { name: 'محتويات «بيت العائلة»' });
    expect(document.documentElement.dir).toBe('rtl');
    expectLogicalOnly();
  });
});

describe('Sort them', () => {
  it('walks the Unplaced things one at a time: Skip, then move', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    await user.click(await screen.findByRole('button', { name: 'Sort them' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sort Unplaced, 1 of 2' });
    expect(within(dialog).getByText('Untitled draft')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Skip' }));
    const second = await screen.findByRole('dialog', { name: 'Sort Unplaced, 2 of 2' });
    expect(within(second).getByText('Galaxy S23')).toBeInTheDocument();
    await user.click(await within(second).findByRole('radio', { name: 'Kitchen' }));
    await user.click(within(second).getByRole('button', { name: 'Move here' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: P.kitchen },
      }),
    );
    const done = await screen.findByRole('dialog', { name: 'Sort Unplaced' });
    expect(within(done).getByText('1 thing has a place now.')).toBeInTheDocument();
  });
});

describe('select and pick up (frame 7a)', () => {
  it('picks up several things at once into the carrying tray', async () => {
    await pageStore().setTray([]);
    const { user } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    const bar = screen.getByRole('toolbar', { name: 'Selection' });
    expect(within(bar).getByText('Choose things')).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Pick up' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Samsung TV, 55″' }));
    // Beside "Print labels".
    const buttons = within(bar)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(buttons.indexOf('Pick up')).toBe(buttons.indexOf('Print labels') - 1);
    await user.click(within(bar).getByRole('button', { name: 'Pick up' }));
    expect(await screen.findByText('Picked up 2 things')).toBeInTheDocument();
    expect(await pageStore().tray()).toEqual([T.phone, T.tv]);
    expect(await screen.findByRole('link', { name: 'Carrying 2' })).toBeInTheDocument();
    // The selection is done.
    expect(screen.queryByRole('checkbox', { name: 'Select Galaxy S23' })).toBeNull();
    await pageStore().setTray([]);
  });
});

describe('labels from a location (1.1)', () => {
  it('offers Print labels for what was never labelled there, to whoever may print', async () => {
    await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    const link = screen.getByRole('link', { name: 'Print labels' });
    const url = new URL(link.getAttribute('href') ?? '', 'http://x');
    expect(url.pathname).toBe('/labels');
    expect(Object.fromEntries(url.searchParams)).toEqual({ loc: IDS.home, unprinted: '1' });
  });

  it('offers nothing to a viewer, who can’t print', async () => {
    await renderApp(`/loc/${IDS.home}`, { state: asRole('viewer') });
    await list('Contents of Home');
    expect(screen.queryByRole('link', { name: 'Print labels' })).toBeNull();
  });
});

describe('switching locations (review finding, 2026-10-14)', () => {
  it('starts the next location with nothing selected, even one already visited', async () => {
    const { user, router } = await renderApp(`/loc/${IDS.garage}`);
    await list('Contents of Garage');
    await router.navigate({ to: '/loc/$id', params: { id: IDS.home } });
    await list('Contents of Home');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    expect(screen.getByRole('toolbar', { name: 'Selection' })).toBeInTheDocument();
    // Garage is in the query cache, so the page renders it at once: the selection must not follow.
    await router.navigate({ to: '/loc/$id', params: { id: IDS.garage } });
    await list('Contents of Garage');
    expect(screen.queryByRole('toolbar', { name: 'Selection' })).toBeNull();
  });
});

describe('collapsible Places and Things (1.1)', () => {
  it('folds a section away, keeps the other, and remembers it on this device', async () => {
    localStorage.clear();
    const { user, router } = await renderApp(`/loc/${IDS.home}`);
    const contents = await list('Contents of Home');
    const places = within(contents).getByRole('button', { name: /^Places/ });
    expect(places).toHaveAttribute('aria-expanded', 'true');
    const placeRows = () =>
      within(contents)
        .queryAllByRole('link')
        .filter((a) => a.getAttribute('href')?.startsWith('/p/'));
    expect(placeRows().length).toBeGreaterThan(0);
    await user.click(places);
    expect(places).toHaveAttribute('aria-expanded', 'false');
    expect(placeRows()).toEqual([]);
    expect(within(contents).getByText('Galaxy S23')).toBeInTheDocument();

    await router.navigate({ to: '/loc/$id', params: { id: IDS.garage } });
    await list('Contents of Garage');
    await router.navigate({ to: '/loc/$id', params: { id: IDS.home } });
    const again = await list('Contents of Home');
    expect(within(again).getByRole('button', { name: /^Places/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    localStorage.clear();
  });
});

describe('a grid of a location (1.1)', () => {
  it('shows places and things as tiles with view=grid, and rows again while selecting', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}?view=grid`);
    const contents = await list('Contents of Home');
    expect(contents.className).toContain('grid-cols-2');
    const hrefs = within(contents)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.some((h) => h.startsWith('/p/'))).toBe(true);
    expect(hrefs.some((h) => h.startsWith('/t/'))).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Select' }));
    expect((await list('Contents of Home')).className).not.toContain('grid-cols-2');
    expect(screen.getByRole('checkbox', { name: 'Select Galaxy S23' })).toBeInTheDocument();
  });
});

describe('a grid keeps places and things apart, in three sizes (#139)', () => {
  const contents = () => list('Contents of Home');
  const hrefsUnder = (ul: HTMLElement, prefix: string) =>
    within(ul)
      .queryAllByRole('link')
      .filter((a) => a.getAttribute('href')?.startsWith(prefix));
  const openDisplay = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: /^Display options/ }));
    return screen.findByRole('dialog', { name: 'Display' });
  };

  it('shows Places, N, then Things, N, as headings across the grid that fold away', async () => {
    localStorage.clear();
    const { user } = await renderApp(`/loc/${IDS.home}?view=grid`);
    const ul = await contents();
    const places = within(ul).getByRole('button', { name: /^Places, \d+$/ });
    const things = within(ul).getByRole('button', { name: /^Things, \d+\+?$/ });
    // The headings are rows of their own across the grid, Places before Things.
    expect(places.closest('li')).toHaveClass('col-span-full');
    expect(things.closest('li')).toHaveClass('col-span-full');
    expect(places.compareDocumentPosition(things) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const placeTiles = hrefsUnder(ul, '/p/');
    expect(places.textContent).toBe(`Places, ${placeTiles.length}`);
    expect(things.textContent).toBe(`Things, ${hrefsUnder(ul, '/t/').length}`);
    // Every place tile comes before the Things heading, every thing tile after it.
    for (const a of placeTiles)
      expect(a.compareDocumentPosition(things) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const a of hrefsUnder(ul, '/t/'))
      expect(things.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(places);
    expect(places).toHaveAttribute('aria-expanded', 'false');
    expect(hrefsUnder(ul, '/p/')).toEqual([]);
    expect(hrefsUnder(ul, '/t/').length).toBeGreaterThan(0);
    await user.click(things);
    expect(hrefsUnder(ul, '/t/')).toEqual([]);
    await user.click(places);
    expect(hrefsUnder(ul, '/p/').length).toBe(placeTiles.length);
    localStorage.clear();
  });

  it('List gets the same Things count', async () => {
    await renderApp(`/loc/${IDS.home}`);
    const ul = await contents();
    expect(within(ul).getByRole('button', { name: /^Things, \d+\+?$/ })).toBeInTheDocument();
  });

  it('groups things by type inside the grid, below Places', async () => {
    await renderApp(`/loc/${IDS.home}?view=grid&group=type`);
    const ul = await contents();
    const headings = within(ul)
      .getAllByRole('button', { expanded: true })
      .map((b) => b.closest('li'));
    expect(headings.length).toBeGreaterThan(2);
    for (const li of headings) expect(li).toHaveClass('col-span-full');
    expect(within(ul).getAllByRole('button', { expanded: true })[0]?.textContent).toBe('Places');
  });

  it('Size under Display: Small, Medium or Large, in the address, with 3, 2, 1 columns on a phone', async () => {
    localStorage.clear();
    const { user, router } = await renderApp(`/loc/${IDS.home}?view=grid`);
    let ul = await contents();
    expect(ul).toHaveAttribute('data-tile-size', 'medium');
    expect(ul.className).toContain('grid-cols-2');
    // Medium is the name and the tape of a printed label (the demo's phone has one).
    const galaxy = () => within(ul).getByRole('link', { name: /Galaxy S23/ });
    expect(within(galaxy()).getByRole('img')).toBeInTheDocument();

    let sheet = await openDisplay(user);
    const size = within(sheet).getByRole('group', { name: 'Size' });
    expect(
      within(size)
        .getAllByRole('menuitemradio')
        .map((r) => r.textContent),
    ).toEqual(['Small', 'Medium', 'Large']);
    expect(within(size).getByRole('menuitemradio', { name: 'Medium' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(within(size).getByRole('menuitemradio', { name: 'Small' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ size: 'small' }));
    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    ul = await contents();
    await waitFor(() => expect(ul).toHaveAttribute('data-tile-size', 'small'));
    expect(ul.className).toContain('grid-cols-3');
    // Small is the name alone: the tile's name is the thing's name.
    expect(galaxy()).toHaveAccessibleName('Galaxy S23');
    expect(within(galaxy()).queryByRole('img')).toBeNull();

    sheet = await openDisplay(user);
    await user.click(within(sheet).getByRole('menuitemradio', { name: 'Large' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ size: 'large' }));
    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    ul = await contents();
    await waitFor(() => expect(ul).toHaveAttribute('data-tile-size', 'large'));
    expect(ul.className).toContain('grid-cols-1');
    // Large says where a thing is, as List does on a location.
    expect(
      within(ul).getByRole('link', { name: /HDMI cable, 2 m.*Office.*Desk drawer.*Cable box/ }),
    ).toBeInTheDocument();

    // Medium is the default, so choosing it clears the address.
    sheet = await openDisplay(user);
    await user.click(within(sheet).getByRole('menuitemradio', { name: 'Medium' }));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('size'));
    localStorage.clear();
  });

  it('a linked size opens as it, and the last size comes back for the same person', async () => {
    localStorage.clear();
    const linked = await renderApp(`/loc/${IDS.home}?view=grid&size=large`);
    expect(await contents()).toHaveAttribute('data-tile-size', 'large');
    await waitFor(() =>
      expect(localStorage.getItem(`kept.grid.size.${IDS.ibrahim}`)).toBe('large'),
    );
    linked.unmount?.();
    document.body.innerHTML = '';

    // Another visit with no size in the address: the grid restores Large into it.
    const again = await renderApp(`/loc/${IDS.garage}?view=grid`);
    await waitFor(() =>
      expect(again.router.state.location.search).toMatchObject({ size: 'large' }),
    );
    expect(await list('Contents of Garage')).toHaveAttribute('data-tile-size', 'large');
    localStorage.clear();
  });

  it('an unknown size is Medium, and the List has no Size', async () => {
    const { user, router } = await renderApp(`/loc/${IDS.home}?view=grid&size=huge`);
    expect(await contents()).toHaveAttribute('data-tile-size', 'medium');
    await router.navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, view: undefined }),
    } as never);
    await waitFor(async () => expect(await contents()).not.toHaveAttribute('data-tile-size'));
    const sheet = await openDisplay(user);
    expect(within(sheet).queryByRole('group', { name: 'Size' })).toBeNull();
  });

  it('a place keeps Places, then Things here, in its grid', async () => {
    const state = ownerScenario();
    const galaxy = state.inventory.things.find((x) => x.name === 'Galaxy S23');
    if (galaxy) Object.assign(galaxy, { placeId: P.office, containerId: null });
    await renderApp(`/p/${P.office}?view=grid&size=small`, { state });
    const ul = await list('Contents of Office');
    expect(ul).toHaveAttribute('data-tile-size', 'small');
    const places = within(ul).getByRole('button', { name: 'Places, 1' });
    const things = within(ul).getByRole('button', { name: /^Things here, \d+$/ });
    expect(places.compareDocumentPosition(things) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(ul).getByRole('link', { name: 'Galaxy S23' })).toBeInTheDocument();
  });

  it('a viewer gets the same sections and sizes', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}?view=grid`, { state: asRole('viewer') });
    const ul = await contents();
    expect(within(ul).getByRole('button', { name: /^Places/ })).toBeInTheDocument();
    const sheet = await openDisplay(user);
    expect(within(sheet).getByRole('group', { name: 'Size' })).toBeInTheDocument();
  });

  it('reads right to left in Arabic, in the reader’s digits', async () => {
    const { user } = await renderApp(`/loc/${IDS.family}?view=grid&size=small`, {
      locale: 'ar',
    });
    const ul = await screen.findByRole('list', { name: 'محتويات «بيت العائلة»' });
    expect(ul).toHaveAttribute('data-tile-size', 'small');
    console.log(
      within(ul)
        .getAllByRole('button')
        .map((b) => JSON.stringify(b.textContent)),
    );
    expect(within(ul).getByRole('button', { name: /^الأماكن، [٠-٩]+$/ })).toBeInTheDocument();
    expect(within(ul).getByRole('button', { name: /^الأشياء، [٠-٩]+\+?$/ })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    expectLogicalOnly();
    await user.click(screen.getByRole('button', { name: /^خيارات العرض/ }));
    const sheet = await screen.findByRole('dialog');
    const size = within(sheet).getByRole('group', { name: 'الحجم' });
    expect(
      within(size)
        .getAllByRole('menuitemradio')
        .map((r) => r.textContent),
    ).toEqual(['صغير', 'متوسط', 'كبير']);
  });
});

describe('select and move', () => {
  it('moves selected things, warning who loses sight across locations', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(screen.getByRole('button', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog', { name: 'Move to…' });
    await user.type(within(dialog).getByRole('searchbox', { name: 'Search places' }), 'shel');
    await user.click(await within(dialog).findByRole('radio', { name: /Shelves/ }));
    expect(
      await within(dialog).findByText('Alfred and 1 other will lose sight of it.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move here' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: P.shelves },
      }),
    );
    expect(await screen.findByText('Moved to Shelves')).toBeInTheDocument();
  });

  it('Undo after a bulk move undoes every thing it moved (X-Kept-Audit-Event)', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    const before = new Map(
      mock.state.inventory.things
        .filter((x) => x.id === T.phone || x.id === T.tv)
        .map((x) => [x.id, x.placeId]),
    );
    await list('Contents of Home');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Samsung TV, 55″' }));
    await user.click(screen.getByRole('button', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog', { name: 'Move 2 things to…' });
    await user.type(within(dialog).getByRole('searchbox', { name: 'Search places' }), 'shel');
    await user.click(await within(dialog).findByRole('radio', { name: /Shelves/ }));
    await user.click(within(dialog).getByRole('button', { name: /^Move 2 here/ }));
    const toast = await screen.findByText('Moved 2 things to Shelves');
    const region = toast.closest('[role="alertdialog"], [role="region"]') as HTMLElement;
    await user.click(within(region).getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(
        mock.calls.filter((c) => c.method === 'POST' && /\/audit\/[^/]+\/undo$/.test(c.path)),
      ).toHaveLength(2),
    );
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    for (const [id, placeId] of before)
      expect(mock.state.inventory.things.find((x) => x.id === id)?.placeId).toBe(placeId);
  });

  it('on desktop a thing can be dragged onto a place (the picker is the alternative)', async () => {
    const { mock } = await renderApp(`/loc/${IDS.home}`);
    const contents = await list('Contents of Home');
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
    const phone = within(contents).getByRole('link', { name: /Galaxy S23/ });
    const kitchen = within(contents).getByRole('link', { name: /^Kitchen/ });
    fireEvent.dragStart(phone, { dataTransfer });
    fireEvent.dragOver(kitchen, { dataTransfer });
    fireEvent.drop(kitchen, { dataTransfer });
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.move)?.body).toEqual({
        thingIds: [T.phone],
        to: { placeId: P.kitchen },
      }),
    );
    expect(await screen.findByText('Moved Galaxy S23 to Kitchen')).toBeInTheDocument();
  });

  it('the picker is operated with arrow keys', async () => {
    const { user } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galaxy S23' }));
    await user.click(screen.getByRole('button', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog', { name: 'Move to…' });
    const group = await within(dialog).findByRole('radiogroup', { name: 'Where to' });
    const first = within(group).getAllByRole('radio')[0] as HTMLElement;
    await user.click(first);
    await user.keyboard('{ArrowDown}');
    expect(within(group).getAllByRole('radio')[1]).toBeChecked();
  });
});

describe('select by clicking the row', () => {
  const start = async () => {
    const app = await renderApp(`/loc/${IDS.home}`);
    const contents = await list('Contents of Home');
    await app.user.click(screen.getByRole('button', { name: 'Select' }));
    const row = (name: RegExp) => within(contents).getByRole('link', { name });
    const box = (name: string) => screen.getByRole('checkbox', { name: `Select ${name}` });
    return { ...app, contents, row, box, path: () => app.router.state.location.pathname };
  };

  it('ticks and unticks the thing, and stays on the list', async () => {
    const { user, row, box, path } = await start();
    await user.click(row(/Galaxy S23/));
    expect(box('Galaxy S23')).toBeChecked();
    expect(path()).toMatch(/^\/loc\//);
    await user.click(row(/Galaxy S23/));
    expect(box('Galaxy S23')).not.toBeChecked();
    // The checkbox ticks once, not twice.
    await user.click(box('Galaxy S23'));
    expect(box('Galaxy S23')).toBeChecked();
  });

  it('ticks every row from the last one with Shift', async () => {
    const { user, contents } = await start();
    const things = within(contents)
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href')?.startsWith('/t/'));
    const boxes = within(contents).getAllByRole('checkbox');
    await user.click(things[0] as HTMLElement);
    await user.keyboard('{Shift>}');
    await user.click(things[3] as HTMLElement);
    await user.keyboard('{/Shift}');
    for (const b of boxes.slice(0, 4)) expect(b).toBeChecked();
    expect(boxes[4]).not.toBeChecked();
    // Beside a checkbox too, Shift is for rows: text selected there kept Chrome from ticking.
    const label = boxes[5]?.closest('label') as HTMLElement;
    expect(fireEvent.mouseDown(label, { shiftKey: true })).toBe(false);
    expect(fireEvent.mouseDown(label)).toBe(true);
  });

  it('leaves Cmd/Ctrl-click to the browser, and Enter opens the thing', async () => {
    const { user, row, box, path } = await start();
    const link = row(/Galaxy S23/);
    for (const key of ['ctrlKey', 'metaKey']) {
      // True: nothing prevented it, so the browser opens its new tab.
      expect(fireEvent.click(link, { detail: 1, [key]: true })).toBe(true);
      expect(box('Galaxy S23')).not.toBeChecked();
    }
    link.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(path()).toMatch(/^\/t\//));
  });

  it('still opens a place, which can’t be selected, and a thing once Select is off', async () => {
    const { user, row, path, router } = await start();
    await user.click(row(/^Kitchen/));
    await waitFor(() => expect(path()).toMatch(/^\/p\//));
    await router.navigate({ to: '/loc/$id', params: { id: IDS.home } });
    const contents = await list('Contents of Home');
    await user.click(within(contents).getByRole('link', { name: /Galaxy S23/ }));
    await waitFor(() => expect(path()).toMatch(/^\/t\//));
  });
});

describe('select and trash (#294)', () => {
  const pick = async (user: Awaited<ReturnType<typeof renderApp>>['user'], names: string[]) => {
    await list('Contents of Home');
    await user.click(screen.getByRole('button', { name: 'Select' }));
    for (const name of names) await user.click(screen.getByRole('checkbox', { name }));
    await user.click(screen.getByRole('button', { name: 'Move to Trash' }));
    return screen.findByRole('alertdialog', { name: `Send ${names.length} things to the Trash?` });
  };

  it('sends the selection to the Trash at once, and one Undo brings them all back', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    const dialog = await pick(user, ['Select Galaxy S23', 'Select Samsung TV, 55″']);
    // Neither holds anything: no choice to make.
    expect(within(dialog).queryByRole('radio')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Send to Trash' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.thingsBulkTrash)?.body).toEqual({
        thingIds: [T.phone, T.tv],
      }),
    );
    const toast = await screen.findByText('Sent 2 things to the Trash');
    const deleted = () =>
      mock.state.inventory.things
        .filter((x) => x.id === T.phone || x.id === T.tv)
        .map((x) => x.deletedAt);
    expect(deleted().every(Boolean)).toBe(true);
    // Selecting is over.
    expect(screen.queryByRole('toolbar', { name: 'Selection' })).toBeNull();
    const region = toast.closest('[role="alertdialog"], [role="region"]') as HTMLElement;
    await user.click(within(region).getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(
        mock.calls.filter((c) => c.method === 'POST' && c.path === inventoryPaths.undoTogether),
      ).toHaveLength(1),
    );
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(deleted()).toEqual([null, null]);
  });

  it('offers Move to Trash for things selected inside a box (discussion #183)', async () => {
    const { user } = await renderApp(`/t/${T.cableBox}`);
    await findHeading('Cable box');
    await user.click(await screen.findByRole('button', { name: 'Select' }));
    await user.click((await screen.findAllByRole('checkbox'))[0] as HTMLElement);
    const bar = await screen.findByRole('toolbar', { name: 'Selection' });
    // Off while it loads (it is fetched on demand), then on.
    await waitFor(() =>
      expect(within(bar).getByRole('button', { name: 'Move to Trash' })).toBeEnabled(),
    );
  });

  it('asks what happens to what is inside a box first', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`);
    const dialog = await pick(user, ['Select Galaxy S23', 'Select Cable box']);
    await user.click(within(dialog).getByRole('radio', { name: "Trash what's inside too" }));
    await user.click(within(dialog).getByRole('button', { name: 'Send to Trash' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.thingsBulkTrash)?.body).toEqual({
        // In the list's order (#366), not the order they were ticked in.
        thingIds: [T.cableBox, T.phone],
        contents: 'trash',
      }),
    );
  });

  it('asks first about something that is with someone, then sends it again confirmed', async () => {
    const { user, mock } = await renderApp(`/loc/${IDS.home}`, {
      setup: (m) =>
        m.on('POST', inventoryPaths.thingsBulkTrash, ({ body }) =>
          (body as { onLoan?: string }).onLoan === 'confirm'
            ? { trashed: [T.phone, T.tv], moved: [], events: [] }
            : new MockReply(409, {
                error: 'It is with Sam.',
                code: 'on_loan',
                with: { person: 'Sam', thingId: T.tv, name: 'Samsung TV, 55″' },
              }),
        ),
    });
    const dialog = await pick(user, ['Select Galaxy S23', 'Select Samsung TV, 55″']);
    await user.click(within(dialog).getByRole('button', { name: 'Send to Trash' }));
    const ask = await screen.findByRole('alertdialog', { name: /This is with .*Sam/ });
    await user.click(within(ask).getByRole('button', { name: 'Move to Trash anyway' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.thingsBulkTrash)?.body).toEqual({
        thingIds: [T.phone, T.tv],
        onLoan: 'confirm',
      }),
    );
    expect(await screen.findByText('Sent 2 things to the Trash')).toBeInTheDocument();
  });
});

describe('the place page', () => {
  it('shows the breadcrumb, the kind and counts, and the contents', async () => {
    await renderApp(`/p/${P.deskDrawer}`);
    await findHeading('Desk drawer');
    const crumb = screen.getByRole('navigation', { name: 'Path' });
    expect(within(crumb).getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      `/loc/home-0000b002`,
    );
    expect(within(crumb).getByRole('link', { name: 'Office' })).toHaveAttribute(
      'href',
      `/p/${P.office}`,
    );
    expect(within(crumb).getByText('Desk drawer').closest('li')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText(/Spot, 1 thing/)).toBeInTheDocument();
    // Its short ID.
    expect(
      within(await list('Contents of Desk drawer')).getByRole('link', { name: /Cable box/ }),
    ).toHaveAttribute('href', '/t/B0X3QF');
  });

  it('renames with If-Match', async () => {
    const { user, mock } = await renderApp(`/p/${P.bedroom}`);
    await findHeading('Bedroom');
    await user.click(screen.getByRole('button', { name: /^Rename/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename Bedroom' });
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Main bedroom');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      const call = mock.lastCall('PATCH', inventoryPaths.place(P.bedroom));
      expect(call?.body).toEqual({ name: 'Main bedroom' });
      expect(call?.headers['if-match']).toBe('1');
    });
    expect(await findHeading('Main bedroom')).toBeInTheDocument();
  });

  it('gives furniture an icon of its own, and goes back to its kind', async () => {
    const state = ownerScenario();
    const bedroom = state.inventory.places.find((p) => p.id === P.bedroom);
    if (!bedroom) throw new Error('no Bedroom in the fixtures');
    bedroom.kindKey = 'furniture';
    const { user, mock } = await renderApp(`/p/${P.bedroom}`, { state });
    await findHeading('Bedroom');
    const main = screen.getByRole('main');
    expect(main.querySelector('[data-icon="lucide:library-big"]')).not.toBeNull();
    const openRename = async () => {
      await user.click(screen.getByRole('button', { name: /^Rename/ }));
      return screen.findByRole('dialog', { name: 'Rename Bedroom' });
    };

    let dialog = await openRename();
    // Furniture can't change kind here, but it can change icon.
    expect(within(dialog).queryByRole('radio', { name: 'Closet' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: "Use the kind's icon" })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Change icon' }));
    const icons = await screen.findByRole('listbox', { name: 'Icons' });
    await user.click(within(icons).getByRole('option', { name: 'hanger' }));
    // Picking one only chooses it; Save saves it.
    expect(mock.lastCall('PATCH', inventoryPaths.place(P.bedroom))).toBeUndefined();
    await user.click(await within(dialog).findByRole('button', { name: 'Save' }));
    await waitFor(() => {
      const call = mock.lastCall('PATCH', inventoryPaths.place(P.bedroom));
      expect(call?.body).toEqual({ icon: 'tabler:hanger' });
      expect(call?.headers['if-match']).toBe('1');
    });
    await waitFor(() => expect(main.querySelector('[data-icon="tabler:hanger"]')).not.toBeNull());

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    dialog = await openRename();
    await user.click(within(dialog).getByRole('button', { name: "Use the kind's icon" }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', inventoryPaths.place(P.bedroom))?.body).toEqual({
        icon: null,
      }),
    );
    await waitFor(() =>
      expect(main.querySelector('[data-icon="lucide:library-big"]')).not.toBeNull(),
    );
  });

  it("shows an own kind's icon, and goes back to it, not to a pin", async () => {
    const state = ownerScenario();
    const bedroom = state.inventory.places.find((p) => p.id === P.bedroom);
    const account = state.inventory.accountOf[bedroom?.locationId ?? ''] ?? '';
    const kinds = state.inventory.placeKinds[account];
    if (!bedroom || !kinds?.[0]) throw new Error('no Bedroom or no kinds in the fixtures');
    kinds.push({
      ...kinds[0],
      id: '01926f00-0000-7000-8000-0000000fb999',
      key: 'store_room',
      builtinKey: null,
      ownerAccountId: account,
      name: 'Store room',
      icon: 'lucide:warehouse',
    });
    bedroom.kindKey = 'store_room';
    bedroom.icon = 'tabler:hanger';
    const { user } = await renderApp(`/p/${P.bedroom}`, { state });
    await findHeading('Bedroom');
    await user.click(screen.getByRole('button', { name: /^Rename/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename Bedroom' });
    await user.click(within(dialog).getByRole('button', { name: "Use the kind's icon" }));
    expect(dialog.querySelector('[data-icon="lucide:warehouse"]')).not.toBeNull();
    expect(dialog.querySelector('[data-icon="lucide:map-pin"]')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const main = screen.getByRole('main');
    await waitFor(() =>
      expect(main.querySelector('[data-icon="lucide:warehouse"]')).not.toBeNull(),
    );
  });

  it("keeps the kind's icon while a place's own loads, and for a name Lucide lacks", async () => {
    const { container } = render(
      <PlaceIcon
        place={{ kindKey: 'closet', icon: 'lucide:no-such-icon-anywhere', isUnplaced: false }}
      />,
    );
    const kindIcon = () => container.querySelector('[data-icon="tabler:hanger"]');
    expect(kindIcon()).not.toBeNull();
    // Once the Lucide map has loaded too.
    await import('@/components/type-icon-dynamic');
    await waitFor(() => expect(kindIcon()).not.toBeNull());
    expect(container.querySelector('.lucide-box')).toBeNull();
  });

  it('moves a place into another, never into itself', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    await user.click(screen.getByRole('button', { name: /^Move Put it inside/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Move Office into…' });
    await within(dialog).findByRole('radio', { name: 'Kitchen' });
    expect(within(dialog).queryByRole('radio', { name: 'Office' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('radio', { name: 'Desk drawer' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('radio', { name: /Shelves/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Hallway closet' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move here' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', inventoryPaths.place(P.office))?.body).toEqual({
        parentId: P.hallwayCloset,
      }),
    );
  });

  it('trash with contents asks what happens to them', async () => {
    const { user, mock, router } = await renderApp(`/p/${P.kitchen}`);
    await findHeading('Kitchen');
    await user.click(screen.getByRole('button', { name: /^Move to trash/ }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Move Kitchen to the trash?' });
    expect(within(dialog).getByText(/has 3 things inside/)).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /Move them to Unplaced/ })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Move to trash' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.placeTrash(P.kitchen))?.body).toEqual({
        contents: 'move',
        moveTo: { placeId: P.homeUnplaced },
      }),
    );
    await waitFor(() => expect(pathOf(router)).toBe(`/loc/home-0000b002`));
    expect(await screen.findByText('Kitchen is in the trash')).toBeInTheDocument();
    // Kitchen is in the trash: its page and contents aren't asked for again (a 404, #336).
    expect(asksAgain(mock, inventoryPaths.placeTrash(P.kitchen), P.kitchen)).toEqual([]);
  });

  it('trash them too, and Undo restores the batch', async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    await user.click(screen.getByRole('button', { name: /^Move to trash/ }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Move Office to the trash?' });
    expect(within(dialog).getByText(/has 1 place inside/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: /Trash them too/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Move to trash' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.placeTrash(P.office))?.body).toEqual({
        contents: 'trash',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    // Undo is the trash's own audit event, as on the server, not a restore from the Trash.
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(
      mock.calls.some((c) => c.method === 'POST' && /\/audit\/[^/]+\/undo$/.test(c.path)),
    ).toBe(true);
    expect(mock.lastCall('POST', inventoryPaths.placeRestore(P.office))).toBeUndefined();
    expect(mock.state.inventory.places.find((x) => x.id === P.office)?.deletedAt).toBeNull();
  });

  it("Undo of a trash says which codes it couldn't take back (#436)", async () => {
    const { user, mock } = await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    // The server's answer to the trash's Undo: 65 codes something else holds now.
    const codes = Array.from({ length: 65 }, (_, i) => `OF-${String(i + 1).padStart(2, '0')}`);
    mock.on('POST', inventoryPaths.undo(':id'), ({ params }) => ({
      undoOf: params.id,
      eventId: params.id,
      codesNotTakenBack: codes,
    }));
    await user.click(screen.getByRole('button', { name: /^Move to trash/ }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Move Office to the trash?' });
    await user.click(within(dialog).getByRole('radio', { name: /Trash them too/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Move to trash' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    // The first three, then how many more.
    expect(
      await screen.findByText(
        'The codes \u2068OF-01\u2069, \u2068OF-02\u2069, \u2068OF-03\u2069 and 62 more are on something else now, so they stay there.',
      ),
    ).toBeInTheDocument();
    expect(mock.lastCall('POST', inventoryPaths.placeRestore(P.office))).toBeUndefined();
  });

  it('asks for a choice when the server says contents arrived (409)', async () => {
    const { user } = await renderApp(`/p/${P.livingRoom}`, {
      setup: (mock) =>
        mock.on('POST', inventoryPaths.placeTrash(':id'), ({ body }) =>
          (body as { contents?: string }).contents
            ? { trashed: [P.livingRoom], moved: [], trashBatchId: 'b' }
            : new MockReply(409, {
                error: 'Choose what happens to what is inside.',
                code: 'contents_choice_required',
                counts: { places: 0, things: 4 },
              }),
        ),
    });
    await findHeading('Living room');
    // The page thinks it has 1 thing; the server knows of 4.
    await user.click(screen.getByRole('button', { name: /^Move to trash/ }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Move Living room to the trash?',
    });
    expect(within(dialog).getByText(/has 1 thing inside/)).toBeInTheDocument();
  });

  it('merges into another place (admins)', async () => {
    const { user, mock, router } = await renderApp(`/p/${P.bedroom}`);
    await findHeading('Bedroom');
    await user.click(screen.getByRole('button', { name: /^Merge into another place/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Merge Bedroom into…' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Living room' }));
    await user.click(within(dialog).getByRole('button', { name: 'Merge into Living room' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.placeMergeInto(P.bedroom))).toMatchObject({
        // The source's version in the body, the target's in If-Match (T25 decision 5).
        body: { targetId: P.livingRoom, sourceRowVersion: 1 },
        headers: { 'if-match': '1' },
      }),
    );
    await waitFor(() => expect(pathOf(router)).toBe(`/p/${P.livingRoom}`));
    await findHeading('Living room');
    // Bedroom is gone: its page and contents aren't asked for again (a 404, #336).
    expect(asksAgain(mock, inventoryPaths.placeMergeInto(P.bedroom), P.bedroom)).toEqual([]);
  });

  it('turns a place with no places inside into a box, keeping its id', async () => {
    const { user, mock, router } = await renderApp(`/p/${P.deskDrawer}`);
    await findHeading('Desk drawer');
    await user.click(screen.getByRole('button', { name: /^Turn into a box/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn Desk drawer into a box?' });
    await user.click(within(dialog).getByRole('button', { name: 'Turn into a box' }));
    await waitFor(() =>
      expect(
        mock.lastCall('POST', inventoryPaths.placeConvertToContainer(P.deskDrawer)),
      ).toBeTruthy(),
    );
    await waitFor(() => expect(pathOf(router)).toBe(`/t/${P.deskDrawer}`));
  });

  it('opens the box straight away, without asking for the place it was (#336)', async () => {
    const { user, mock, router } = await renderApp(`/p/${P.deskDrawer}`);
    await findHeading('Desk drawer');
    await user.click(screen.getByRole('button', { name: /^Turn into a box/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn Desk drawer into a box?' });
    await user.click(within(dialog).getByRole('button', { name: 'Turn into a box' }));
    await waitFor(() => expect(pathOf(router)).toBe(`/t/${P.deskDrawer}`));
    await findHeading('Desk drawer');
    // The place is gone: asked for again it answers 404, and the page said "Couldn't load this"
    // until the box opened.
    const convert = mock.calls.findIndex(
      (c) => c.method === 'POST' && c.path === inventoryPaths.placeConvertToContainer(P.deskDrawer),
    );
    expect(convert).toBeGreaterThan(-1);
    const gone = [inventoryPaths.place(P.deskDrawer), inventoryPaths.placeContents(P.deskDrawer)];
    expect(
      mock.calls.slice(convert + 1).filter((c) => c.method === 'GET' && gone.includes(c.path)),
    ).toEqual([]);
    expect(screen.queryByText("Couldn't load this")).not.toBeInTheDocument();
  });

  it('a place with places inside is not offered as a box', async () => {
    await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    expect(screen.queryByRole('button', { name: /^Turn into a box/ })).not.toBeInTheDocument();
  });

  it('gives a place a label ID (labels module)', async () => {
    const { user, mock } = await renderApp(`/p/${P.kitchen}`);
    await findHeading('Kitchen');
    await user.click(screen.getByRole('button', { name: /^Give it a label ID/ }));
    await waitFor(() =>
      expect(mock.lastCall('POST', inventoryPaths.placeLabel(P.kitchen))).toBeTruthy(),
    );
    expect((await screen.findAllByRole('img', { name: 'P1ACE7' })).length).toBeGreaterThan(0);
  });

  it('with Labels off: "Off in this location" and Turn on for an admin', async () => {
    const state = ownerScenario();
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.modules = home.modules.filter((m) => m !== 'labels');
    await renderApp(`/p/${P.kitchen}`, { state });
    await findHeading('Kitchen');
    expect(screen.getByText('Off in this location')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turn on' })).toHaveAttribute(
      'href',
      `/settings/location/${IDS.home}/track`,
    );
    expect(screen.queryByRole('button', { name: /Give it a label ID/ })).not.toBeInTheDocument();
  });

  it('a member: no Merge; with Labels off, "Ask an admin"', async () => {
    const state = asRole('member');
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.modules = [];
    await renderApp(`/p/${P.kitchen}`, { state });
    await findHeading('Kitchen');
    expect(screen.getByRole('button', { name: /^Rename/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Merge/ })).not.toBeInTheDocument();
    expect(screen.getByText('Ask an admin')).toBeInTheDocument();
  });

  it('a viewer: no Add here, no Manage', async () => {
    await renderApp(`/p/${P.kitchen}`, { state: asRole('viewer') });
    await findHeading('Kitchen');
    await list('Contents of Kitchen');
    expect(screen.queryByRole('region', { name: 'Add here' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Manage' })).not.toBeInTheDocument();
  });

  it('the Unplaced area: things only, and no place operations', async () => {
    await renderApp(`/p/${P.homeUnplaced}`);
    await findHeading('Unplaced');
    const add = screen.getByRole('region', { name: 'Add here' });
    expect(within(add).queryByRole('button', { name: 'Room or spot' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Manage' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sort them' })).toBeInTheDocument();
  });

  it('an empty place says so', async () => {
    const state = ownerScenario();
    state.inventory.things = state.inventory.things.filter((t) => t.placeId !== P.livingRoom);
    await renderApp(`/p/${P.livingRoom}`, { state });
    await findHeading('Living room');
    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument();
  });

  it('renders right to left in Arabic, the path mirrored', async () => {
    await renderApp(`/p/${P.familyKitchen}`, { locale: 'ar' });
    await findHeading('المطبخ');
    const crumb = screen.getByRole('navigation', { name: 'المسار' });
    expect(within(crumb).getByRole('link', { name: 'بيت العائلة' })).toBeInTheDocument();
    expectLogicalOnly();
  });

  it('not found', async () => {
    await renderApp('/p/01926f00-0000-7000-8000-00000000ffff');
    expect(
      await screen.findByText("This isn't here any more, or you can't see it."),
    ).toBeInTheDocument();
  });
});

describe('what a row says about a box and a type (#321)', () => {
  const rowOf = async (listName: string, name: RegExp) =>
    within(await list(listName)).getByRole('link', { name });

  it('a box in Things here says how many things are in it, as the tree does', async () => {
    await renderApp(`/p/${P.hallwayCloset}`);
    await findHeading('Hallway closet');
    expect(await rowOf('Contents of Hallway closet', /Box 3/)).toHaveTextContent(/2 things$/);
  });

  it('shows the type as a quiet line under the name, first on the line it shares', async () => {
    await renderApp(`/loc/${IDS.home}`);
    await findHeading('Home');
    const hdmi = await rowOf('Contents of Home', /HDMI cable, 2 m/);
    const type = within(hdmi).getByText('Cable').closest<HTMLElement>('[data-thing-type]');
    // The secondary text's grey, not the label tape's amber (#271).
    expect(type).toHaveClass('text-small', 'text-ink-2');
    expect(type?.className).not.toMatch(/amber|tape/);
    // First on the tape, states and path line: the row is no taller than before.
    const line = type?.parentElement;
    expect(line?.firstElementChild).toBe(type);
    expect(line).toHaveTextContent(/Cable.*Office.*Desk drawer.*Cable box/);
  });

  it('shows no type line for a thing without a type', async () => {
    await renderApp(`/t/${T.box3}`);
    const scarves = await rowOf('Contents of Box 3', /Winter scarves/);
    expect(scarves.querySelector('[data-thing-type]')).toBeNull();
  });

  it('a Large tile shows the type too', async () => {
    await renderApp(`/p/${P.deskDrawer}?view=grid&size=large`);
    const tile = await rowOf('Contents of Desk drawer', /Cable box/);
    expect(within(tile).getByText('Box / bin').closest('[data-thing-type]')).toHaveClass(
      'text-ink-2',
    );
  });

  it('a Large tile of a location says the type and where on one line', async () => {
    await renderApp(`/loc/${IDS.home}?view=grid&size=large`);
    const tile = await rowOf('Contents of Home', /HDMI cable, 2 m/);
    const type = tile.querySelector('[data-thing-type]');
    expect(type).toHaveTextContent(/^Cable/);
    // Type first, then the path, in the one wrapping line.
    expect(type?.parentElement?.firstElementChild).toBe(type);
    expect(type?.parentElement).toHaveTextContent(/^Cable.*Office › Desk drawer › Cable box$/);
  });

  it('a Medium tile stays the name and its tape', async () => {
    await renderApp(`/p/${P.deskDrawer}?view=grid`);
    const medium = await rowOf('Contents of Desk drawer', /Cable box/);
    expect(within(medium).queryByText('Box / bin')).toBeNull();
  });

  it('names a built-in type in the reader’s language, right to left', async () => {
    await renderApp(`/p/${P.familyKitchen}`, { locale: 'ar' });
    await findHeading('المطبخ');
    const fridge = await rowOf('محتويات «المطبخ»', /ثلاجة توشيبا/);
    expect(within(fridge).getByText('جهاز منزلي كبير')).toBeInTheDocument();
    expectLogicalOnly();
  });

  it('Things: sort by says places keep their own order', async () => {
    const { user } = await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    await user.click(await screen.findByRole('button', { name: /^Display options/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Display' });
    // The note describes the menu; the sort group's name stays its heading.
    expect(within(sheet).getByRole('group', { name: 'Things: sort by' })).toBeInTheDocument();
    expect(within(sheet).getByRole('menu')).toHaveAccessibleDescription(
      'Places keep their own order.',
    );
  });

  it('says nothing about places where there are none', async () => {
    const { user } = await renderApp(`/p/${P.deskDrawer}`);
    await findHeading('Desk drawer');
    await user.click(await screen.findByRole('button', { name: /^Display options/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Display' });
    expect(within(sheet).getByText('Things: sort by')).toBeInTheDocument();
    expect(within(sheet).queryByText('Places keep their own order.')).toBeNull();
  });
});

describe('place fields', () => {
  function withClosetFields(state = ownerScenario()) {
    for (const kinds of Object.values(state.inventory.placeKinds))
      for (const k of kinds)
        if (k.key === 'closet')
          k.fields = [
            {
              id: 'f-filter',
              key: 'filter_size',
              label: 'Filter size',
              labelKey: null,
              kind: 'text',
              unit: null,
              options: null,
              repeatable: false,
              required: false,
              secret: false,
              sort: 1,
              archivedAt: null,
              source: { typeId: k.id, via: 'own' },
              rowVersion: 1,
            },
            {
              id: 'f-shelves',
              key: 'shelves',
              label: 'Shelves',
              labelKey: null,
              kind: 'number',
              unit: null,
              options: null,
              repeatable: false,
              required: false,
              secret: false,
              sort: 2,
              archivedAt: null,
              source: { typeId: k.id, via: 'own' },
              rowVersion: 1,
            },
          ];
    return state;
  }

  it('shows them, and saves the changed keys with If-Match', async () => {
    const { user, mock } = await renderApp(`/p/${P.hallwayCloset}`, { state: withClosetFields() });
    await findHeading('Hallway closet');
    expect(screen.getByText('Filter size')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.type(screen.getByLabelText('Shelves'), '4');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      const call = mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset));
      expect(call?.body).toEqual({ custom: { shelves: 4 } });
      expect(call?.headers['if-match']).toBe('1');
    });
    // In the page: the sidebar's counts are numbers too (the notifications' unread).
    expect(await within(screen.getByRole('main')).findByText('4')).toBeInTheDocument();
  });

  it('a stale save merges what only they changed, and asks about what both changed', async () => {
    const state = withClosetFields();
    const { user, mock } = await renderApp(`/p/${P.hallwayCloset}`, { state });
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.type(screen.getByLabelText('Filter size'), '20x25');
    // Alfred saves first, changing the same field.
    const closet = state.inventory.places.find((p) => p.id === P.hallwayCloset);
    if (!closet) throw new Error('fixture');
    closet.custom = { filter_size: '16x20' };
    closet.rowVersion = 2;
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const notice = await screen.findByText('Changed since you opened it');
    expect(notice.closest('[class*="border-warn"]')).toHaveTextContent(
      'Alfred changed it to 16x20; you have 20x25.',
    );
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      const call = mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset));
      expect(call?.body).toEqual({ custom: { filter_size: '20x25' } });
      expect(call?.headers['if-match']).toBe('2');
    });
  });

  it('a stale save of a field only I changed goes through without asking', async () => {
    const state = withClosetFields();
    const { user, mock } = await renderApp(`/p/${P.hallwayCloset}`, { state });
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.type(screen.getByLabelText('Shelves'), '3');
    const closet = state.inventory.places.find((p) => p.id === P.hallwayCloset);
    if (!closet) throw new Error('fixture');
    closet.custom = { filter_size: '16x20' };
    closet.rowVersion = 2;
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      const call = mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset));
      expect(call?.body).toEqual({ custom: { shelves: 3 } });
      expect(call?.headers['if-match']).toBe('2');
    });
    expect(screen.queryByText('Changed since you opened it')).not.toBeInTheDocument();
  });

  /** The closet kind's only field is Several choices. */
  function withSeasons(value?: string[], options: string[] | null = ['Winter', 'Summer', 'Rain']) {
    const state = withClosetFields();
    for (const kinds of Object.values(state.inventory.placeKinds))
      for (const k of kinds)
        if (k.key === 'closet')
          k.fields = k.fields.slice(0, 1).map((f) => ({
            ...f,
            id: 'f-seasons',
            key: 'seasons',
            label: 'Seasons',
            kind: 'multi_select' as const,
            options,
          }));
    const closet = state.inventory.places.find((p) => p.id === P.hallwayCloset);
    if (!closet) throw new Error('fixture');
    if (value) closet.custom = { seasons: value };
    return { state, closet };
  }
  const chosen = () =>
    within(screen.getByRole('list', { name: 'Seasons' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);

  it('Several choices as the only field: Edit is there, and several are kept and saved', async () => {
    const { user, mock } = await renderApp(`/p/${P.hallwayCloset}`, withSeasons());
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('combobox', { name: 'Seasons' }));
    await user.click(await screen.findByRole('option', { name: 'Winter' }));
    await user.click(screen.getByRole('option', { name: 'Rain' }));
    await user.keyboard('{Escape}');
    expect(chosen()).toEqual(['Winter', 'Rain']);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset))?.body).toEqual({
        custom: { seasons: ['Winter', 'Rain'] },
      }),
    );
    expect(await screen.findByText('Winter, Rain')).toBeInTheDocument();
  });

  it('taking the last choice off empties the field', async () => {
    const { user, mock } = await renderApp(`/p/${P.hallwayCloset}`, withSeasons(['Rain']));
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Remove Rain' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset))?.body).toEqual({
        custom: { seasons: null },
      }),
    );
  });

  it('a choice the kind no longer offers has to go before a change is saved', async () => {
    const { user, mock } = await renderApp(
      `/p/${P.hallwayCloset}`,
      withSeasons(['Autumn', 'Winter']),
    );
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Remove Winter' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('“Autumn” is no longer a choice. Remove it to save.'),
    ).toBeInTheDocument();
    expect(mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset))).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Remove Autumn' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset))?.body).toEqual({
        custom: { seasons: null },
      }),
    );
  });

  it('a stale save asks about choices both changed, and Keep theirs takes them', async () => {
    const { state, closet } = withSeasons(['Winter']);
    const { user } = await renderApp(`/p/${P.hallwayCloset}`, { state });
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Remove Winter' }));
    closet.custom = { seasons: ['Winter', 'Summer'] };
    closet.rowVersion = 2;
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const notice = await screen.findByText('Changed since you opened it');
    expect(notice.closest('[class*="border-warn"]')).toHaveTextContent(
      'Alfred changed it to Winter, Summer; you have (empty).',
    );
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    expect(chosen()).toEqual(['Winter', 'Summer']);
  });

  it('Several choices reads as a list in the language, and an empty one as no value', async () => {
    const { state, closet } = withSeasons(['Winter', 'Rain']);
    const { unmount } = await renderApp(`/p/${P.hallwayCloset}`, { state, locale: 'ar' });
    expect(await screen.findByText('Winter، Rain')).toBeInTheDocument();
    unmount();
    closet.custom = { seasons: [] };
    await renderApp(`/p/${P.hallwayCloset}`, { state });
    await findHeading('Hallway closet');
    expect(screen.getByText('Seasons').nextElementSibling).toHaveTextContent('—');
  });

  it('a required field that is emptied says so, and nothing is sent', async () => {
    const { state } = withSeasons(['Rain']);
    for (const kinds of Object.values(state.inventory.placeKinds))
      for (const k of kinds) k.fields = k.fields.map((f) => ({ ...f, required: true }));
    const { user, mock } = await renderApp(`/p/${P.hallwayCloset}`, { state });
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Remove Rain' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('This needs a value.')).toBeInTheDocument();
    expect(mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset))).toBeUndefined();
  });

  it('a required choice that is cleared says so too', async () => {
    const { state, closet } = withSeasons();
    for (const kinds of Object.values(state.inventory.placeKinds))
      for (const k of kinds)
        k.fields = k.fields.map((f) => ({ ...f, kind: 'select' as const, required: true }));
    closet.custom = { seasons: 'Rain' };
    const { user, mock } = await renderApp(`/p/${P.hallwayCloset}`, { state });
    await findHeading('Hallway closet');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByRole('combobox', { name: 'Seasons' }));
    // The open list hides the page behind it.
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('This needs a value.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Seasons' })).toBeInvalid();
    expect(screen.getByRole('combobox', { name: 'Seasons' })).toHaveFocus();
    expect(mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset))).toBeUndefined();
  });

  it('Several choices without options leaves no Edit', async () => {
    await renderApp(`/p/${P.hallwayCloset}`, withSeasons(undefined, null));
    await findHeading('Hallway closet');
    expect(screen.getByText('Seasons')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  /** The closet kind's fields, as given, and the closet's values for them (#862). */
  function withFields(
    fields: ({
      key: string;
      label: string;
      kind: ResolvedField['kind'];
    } & Partial<ResolvedField>)[],
    custom: Record<string, unknown> = {},
    state = ownerScenario(),
  ) {
    for (const kinds of Object.values(state.inventory.placeKinds))
      for (const k of kinds)
        if (k.key === 'closet')
          k.fields = fields.map((f, sort) => ({
            id: `f-${f.key}`,
            labelKey: null,
            unit: null,
            options: null,
            repeatable: false,
            required: false,
            secret: false,
            sort,
            archivedAt: null,
            source: { typeId: k.id, via: 'own' as const },
            rowVersion: 1,
            ...f,
          }));
    const closet = state.inventory.places.find((p) => p.id === P.hallwayCloset);
    const home = state.locations.find((l) => l.id === IDS.home);
    if (!closet || !home) throw new Error('fixture');
    closet.custom = custom;
    return { state, closet, home };
  }
  const WORTH = { key: 'worth', label: 'Worth', kind: 'money' as const };
  const NOTE = { key: 'note', label: 'Note', kind: 'text' as const };
  const openFields = async (state: MockState, locale: 'en' | 'ar' | 'de' = 'en') => {
    const r = await renderApp(`/p/${P.hallwayCloset}`, { state, locale });
    await findHeading('Hallway closet');
    return r;
  };
  type Rendered = Awaited<ReturnType<typeof openFields>>;
  const saveFields = (user: Rendered['user']) =>
    user.click(screen.getByRole('button', { name: 'Save' }));
  const patched = (mock: Rendered['mock']) =>
    mock.lastCall('PATCH', inventoryPaths.place(P.hallwayCloset))?.body;
  const shownAs = (label: string) => screen.getByText(label).nextElementSibling;

  describe('a Money field (#862)', () => {
    const EGP = { amount: '1250.5', currency: 'EGP' };

    it('shows as an amount, and is edited as one with its currency', async () => {
      const { user, mock } = await openFields(withFields([WORTH], { worth: EGP }).state);
      expect(shownAs('Worth')).toHaveTextContent(/1,250\.50/);
      expect(screen.queryByText(/object Object/)).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const amount = screen.getByRole('textbox', { name: 'Worth' });
      expect(amount).toHaveValue('1250.5');
      // Its currencies come from the server, a moment after the form.
      await waitFor(() =>
        expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveValue('EGP'),
      );
      await user.clear(amount);
      await user.type(amount, '1300');
      await saveFields(user);
      await waitFor(() =>
        expect(patched(mock)).toEqual({ custom: { worth: { amount: '1300', currency: 'EGP' } } }),
      );
      await waitFor(() => expect(shownAs('Worth')).toHaveTextContent(/1,300/));
    });

    it("a first amount starts in the location's currency", async () => {
      const { state, home } = withFields([WORTH]);
      home.currency = 'USD';
      const { user, mock } = await openFields(state);
      expect(shownAs('Worth')).toHaveTextContent('—');
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await user.type(screen.getByRole('textbox', { name: 'Worth' }), '99.5');
      await saveFields(user);
      await waitFor(() =>
        expect(patched(mock)).toEqual({ custom: { worth: { amount: '99.5', currency: 'USD' } } }),
      );
    });

    it('an emptied amount removes the value; what is no amount is refused', async () => {
      const { user, mock } = await openFields(withFields([WORTH], { worth: EGP }).state);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const amount = screen.getByRole('textbox', { name: 'Worth' });
      await user.clear(amount);
      await user.type(amount, 'a lot');
      await saveFields(user);
      expect(await screen.findByText('Enter an amount, like 1250 or 1250.50.')).toBeInTheDocument();
      expect(amount).toBeInvalid();
      expect(amount).toHaveFocus();
      expect(patched(mock)).toBeUndefined();
      await user.clear(amount);
      await saveFields(user);
      await waitFor(() => expect(patched(mock)).toEqual({ custom: { worth: null } }));
    });

    it("is read in the reader's format", async () => {
      const { user, mock } = await openFields(withFields([WORTH], { worth: EGP }).state, 'de');
      await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
      const amount = screen.getByRole('textbox', { name: 'Worth' });
      expect(amount).toHaveValue('1250,5');
      await user.clear(amount);
      await user.type(amount, '1.234,75');
      await user.click(screen.getByRole('button', { name: 'Speichern' }));
      await waitFor(() =>
        expect(patched(mock)).toEqual({
          custom: { worth: { amount: '1234.75', currency: 'EGP' } },
        }),
      );
    });

    it('a stale save asks about an amount both changed, and says it as an amount', async () => {
      const { state, closet } = withFields([WORTH], { worth: EGP });
      const { user } = await openFields(state);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const amount = screen.getByRole('textbox', { name: 'Worth' });
      await user.clear(amount);
      await user.type(amount, '1300');
      closet.custom = { worth: { amount: '2000', currency: 'EGP' } };
      closet.rowVersion = 2;
      await saveFields(user);
      const notice = await screen.findByText('Changed since you opened it');
      expect(notice.closest('[class*="border-warn"]')).toHaveTextContent(
        /Alfred changed it to .*2,000.*; you have .*1,300/,
      );
      await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
      expect(amount).toHaveValue('2000');
    });

    it('a viewer is told it is not shown, never that there is none', async () => {
      // As the server answers someone who may not see money: without the value.
      const { state } = withFields([WORTH, NOTE], {}, asRole('viewer'));
      await openFields(state);
      expect(shownAs('Worth')).toHaveTextContent('Not shown to viewers here');
      expect(shownAs('Note')).toHaveTextContent('—');
      expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    });

    it('a value of another shape than its field’s is still readable, and its box starts empty', async () => {
      const { state } = withFields([NOTE], { note: EGP }, asRole('member'));
      const { user } = await openFields(state);
      expect(shownAs('Note')).toHaveTextContent(/1,250\.50/);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('');
    });

    it('a viewer sees it where the location shows viewers money', async () => {
      const { state, home } = withFields([WORTH], { worth: EGP }, asRole('viewer'));
      home.moneyVisibleToViewers = true;
      await openFields(state);
      expect(shownAs('Worth')).toHaveTextContent(/1,250\.50/);
    });

    it('with the Money module off it is on neither the page nor the form', async () => {
      const { state, home } = withFields([WORTH, NOTE]);
      home.modules = home.modules.filter((m) => m !== 'money');
      home.effectiveModules = home.effectiveModules?.filter((m) => m !== 'money');
      const { user, unmount } = await openFields(state);
      expect(screen.queryByText('Worth')).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      expect(screen.getByRole('textbox', { name: 'Note' })).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Worth' })).toBeNull();
      unmount();
      // Its only field: no empty Details.
      const alone = withFields([WORTH], {}, state);
      await openFields(alone.state);
      expect(screen.queryByRole('heading', { name: 'Details' })).toBeNull();
    });
  });

  describe('a field that holds several values (#862)', () => {
    const PIPES = { key: 'pipes', label: 'Pipes', kind: 'text' as const, repeatable: true };

    it('is one box, saved as a list', async () => {
      const { user, mock } = await openFields(withFields([PIPES]).state);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const box = screen.getByRole('textbox', { name: 'Pipes' });
      expect(box).toHaveAccessibleDescription('Separate several with commas.');
      await user.type(box, 'Copper, hot water,PEX');
      await saveFields(user);
      await waitFor(() =>
        expect(patched(mock)).toEqual({ custom: { pipes: ['Copper', 'hot water', 'PEX'] } }),
      );
      expect(await screen.findByText('Copper, hot water, PEX')).toBeInTheDocument();
    });

    it('left alone, it is not sent; emptied, it is removed', async () => {
      const { state } = withFields([PIPES, NOTE], { pipes: ['Copper', 'PEX'] });
      const { user, mock } = await openFields(state);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      expect(screen.getByRole('textbox', { name: 'Pipes' })).toHaveValue('Copper, PEX');
      await user.type(screen.getByRole('textbox', { name: 'Note' }), 'Dry');
      await saveFields(user);
      await waitFor(() => expect(patched(mock)).toEqual({ custom: { note: 'Dry' } }));
      await user.click(await screen.findByRole('button', { name: 'Edit' }));
      await user.clear(screen.getByRole('textbox', { name: 'Pipes' }));
      await saveFields(user);
      await waitFor(() => expect(patched(mock)).toEqual({ custom: { pipes: null } }));
    });

    it('numbers, web addresses and dates are each checked', async () => {
      const { state } = withFields([
        { key: 'widths', label: 'Widths', kind: 'number', repeatable: true },
        { key: 'links', label: 'Links', kind: 'url', repeatable: true },
        { key: 'checks', label: 'Checks', kind: 'date', repeatable: true },
      ]);
      const { user, mock } = await openFields(state);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const box = (name: string) => screen.getByRole('textbox', { name });
      await user.type(box('Widths'), '1.5, wide');
      await user.type(box('Links'), 'https://example.com, example.com');
      await user.type(box('Checks'), '2026-03-14, 2026-02-30');
      await saveFields(user);
      expect(await screen.findByText('Enter a number.')).toBeInTheDocument();
      expect(box('Widths')).toHaveFocus();
      expect(box('Links')).toBeInvalid();
      expect(box('Checks')).toBeInvalid();
      expect(
        screen.getByText('Write each date as year-month-day, like 2026-03-14.'),
      ).toBeInTheDocument();
      expect(patched(mock)).toBeUndefined();
      for (const [name, value] of [
        ['Widths', '1.5, 2'],
        ['Links', 'https://example.com'],
        ['Checks', '2026-03-14, 2026-09-14'],
      ] as const) {
        await user.clear(box(name));
        await user.type(box(name), value);
      }
      await saveFields(user);
      await waitFor(() =>
        expect(patched(mock)).toEqual({
          custom: {
            widths: [1.5, 2],
            links: ['https://example.com'],
            checks: ['2026-03-14', '2026-09-14'],
          },
        }),
      );
    });
  });

  it('a date is a date field, and stays the day it was', async () => {
    const { state } = withFields([{ key: 'painted', label: 'Painted', kind: 'date' }, NOTE], {
      painted: '2026-03-14',
    });
    const { user, mock } = await openFields(state);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const day = within(screen.getByRole('group', { name: 'Painted' })).getByRole('spinbutton', {
      name: /^day/,
    });
    await user.click(day);
    await user.keyboard('15');
    await saveFields(user);
    await waitFor(() => expect(patched(mock)).toEqual({ custom: { painted: '2026-03-15' } }));
  });

  it('spaces are no value: refused where one is required, else nothing is saved', async () => {
    const { state } = withFields([
      { key: 'breaker', label: 'Breaker', kind: 'text', required: true },
      NOTE,
    ]);
    const { user, mock } = await openFields(state);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const breaker = screen.getByRole('textbox', { name: 'Breaker' });
    await user.type(breaker, '   ');
    await user.type(screen.getByRole('textbox', { name: 'Note' }), '  ');
    await saveFields(user);
    expect(await screen.findByText('This needs a value.')).toBeInTheDocument();
    expect(breaker).toBeInvalid();
    expect(breaker).toHaveFocus();
    expect(patched(mock)).toBeUndefined();
    await user.type(breaker, 'B12 ');
    await saveFields(user);
    await waitFor(() => expect(patched(mock)).toEqual({ custom: { breaker: 'B12' } }));
  });

  it('a value of only spaces reads as none', async () => {
    await openFields(withFields([NOTE], { note: '  ' }).state);
    expect(shownAs('Note')).toHaveTextContent('—');
  });

  it('the form mirrors right to left', async () => {
    const { state } = withFields([WORTH, { ...NOTE, repeatable: true }]);
    const { user } = await openFields(state, 'ar');
    await user.click(screen.getByRole('button', { name: 'تعديل' }));
    expect(screen.getByRole('textbox', { name: 'Worth' })).toHaveAttribute('dir', 'ltr');
    expectLogicalOnly();
  });

  it('a viewer sees the fields but no Edit', async () => {
    await renderApp(`/p/${P.hallwayCloset}`, { state: asRole('viewer', withClosetFields()) });
    await findHeading('Hallway closet');
    expect(screen.getByText('Filter size')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });
});

/** The container view as task 26's thing page hosts it: ContentsList on a route of its own. */
async function renderContainer(search = '', state = ownerScenario(), locale: 'en' | 'ar' = 'en') {
  const mock = createMockApi(state);
  vi.stubGlobal('fetch', mock.fetch);
  await activateLocale(locale);
  const root = createRootRoute({ component: Outlet });
  const box = createRoute({
    getParentRoute: () => root,
    path: '/box/$id',
    validateSearch: contentsSearch,
    component: function Box() {
      const { id } = box.useParams();
      const name = state.inventory.things.find((x) => x.id === id)?.name ?? '';
      return (
        <ContentsList parent={{ kind: 'container', id, name, locationId: IDS.home }} canEdit />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([box]),
    history: createMemoryHistory({ initialEntries: [`/box/${T.cableBox}${search}`] }),
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(
    <AppProviders locale={locale}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AppProviders>,
  );
  return { user, mock, router };
}

describe('ContentsList for a container', () => {
  it('lists what is directly inside', async () => {
    await renderContainer();
    const rows = within(await list('Contents of Cable box')).getAllByRole('link');
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringMatching(/HDMI cable, 2 m/)]);
  });

  it('?view=photos leads with a photo grid', async () => {
    await renderContainer('?view=photos');
    const grid = await screen.findByRole('region', { name: "Photos of what's in Cable box" });
    expect(within(grid).getByRole('link', { name: /HDMI cable/ })).toBeInTheDocument();
  });

  it('the photos go while selecting, as a grid does: they would open the thing', async () => {
    const { user } = await renderContainer('?view=photos');
    const photos = { name: "Photos of what's in Cable box" };
    await screen.findByRole('region', photos);
    await user.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.queryByRole('region', photos)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('region', photos)).toBeInTheDocument();
  });

  it("list or photos is the Display menu's Layout, not a link of its own", async () => {
    const { user, router } = await renderContainer();
    await list('Contents of Cable box');
    expect(screen.queryByRole('link', { name: 'Show as a list' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Display options/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Display' });
    expect(within(sheet).getByRole('menuitemradio', { name: 'List' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(within(sheet).getByRole('menuitemradio', { name: 'Photos' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ view: 'photos' }));
    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    expect(
      await screen.findByRole('region', { name: "Photos of what's in Cable box" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Display options/ })).toHaveTextContent(
      'Name, photos',
    );
  });

  it('an empty box says so', async () => {
    const state = ownerScenario();
    state.inventory.things = state.inventory.things.filter((t) => t.containerId !== T.cableBox);
    await renderContainer('', state);
    expect(
      await screen.findByText(
        (_, el) => el?.textContent === 'Cable box is empty' && el.tagName === 'DIV',
      ),
    ).toBeInTheDocument();
  });
});

describe('a location’s address (1.1)', () => {
  it('reads as its name: an id link becomes /loc/<name>-<tail> in place', async () => {
    const { router } = await renderApp(`/loc/${IDS.home}`);
    await list('Contents of Home');
    await waitFor(() => expect(router.state.location.pathname).toBe('/loc/home-0000b002'));
  });

  it('opens by that address, and fixes a name that changed', async () => {
    const { router } = await renderApp('/loc/old-name-0000b002');
    await list('Contents of Home');
    await waitFor(() => expect(router.state.location.pathname).toBe('/loc/home-0000b002'));
  });

  it('says not found for a tail that is none of your locations', async () => {
    await renderApp('/loc/home-deadbeef');
    expect(
      await screen.findByText("This isn't here any more, or you can't see it."),
    ).toBeInTheDocument();
  });
});

describe('inside a location', () => {
  it('a place page links back to its parent and outlines the location around it', async () => {
    await renderApp(`/p/${P.deskDrawer}`);
    await findHeading('Desk drawer');
    // Explicit, labelled, at every width: the phone's arrow is icon-only. jsdom applies no CSS,
    // so check that nothing around the link hides it at some width (it was `hidden md:block`).
    const back = screen.getByRole('link', { name: /Back to/ });
    expect(back).toHaveAttribute('href', '/p/R00M4K');
    expect(back.closest('[class*="hidden"]')).toBeNull();
    const tree = (
      await screen.findByText(
        (_, el) => el?.tagName === 'SUMMARY' && el.textContent === 'All places',
      )
    ).closest('details') as HTMLElement;
    expect(within(tree).getByRole('link', { current: 'page' })).toHaveTextContent('Desk drawer');
  });

  it('from 1280 px keeps the outline open beside the page, the place marked, headed by its location', async () => {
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
    try {
      await renderApp(`/p/${P.deskDrawer}`);
      await findHeading('Desk drawer');
      const panel = await screen.findByRole('navigation', { name: 'Places in Home' });
      expect(within(panel).getByRole('link', { name: 'Home' })).toHaveAttribute(
        'href',
        `/loc/home-0000b002`,
      );
      expect(within(panel).getByRole('link', { current: 'page' })).toHaveTextContent('Desk drawer');
      // The page's own collapsed outline gives way to it.
      expect(
        screen.queryByText((_, el) => el?.tagName === 'SUMMARY' && el.textContent === 'All places'),
      ).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the outline beside the page at a tablet width once Always beside is chosen (#505)', async () => {
    // 900 px: the sidebar's width, under the 1280 px the outline docks at by default.
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(min-width: 768px)',
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    const outline = () =>
      screen.queryByText((_, el) => el?.tagName === 'SUMMARY' && el.textContent === 'All places');
    try {
      await renderApp(`/p/${P.deskDrawer}`);
      await findHeading('Desk drawer');
      // By default it is in the page below 1280 px.
      await waitFor(() => expect(outline()).not.toBeNull());
      expect(screen.queryByRole('navigation', { name: 'Places in Home' })).toBeNull();
      setPlaceTreeBeside('always');
      const panel = await screen.findByRole('navigation', { name: 'Places in Home' });
      expect(within(panel).getByRole('link', { current: 'page' })).toHaveTextContent('Desk drawer');
      expect(screen.getByRole('button', { name: 'Collapse places' })).toBeInTheDocument();
      expect(outline()).toBeNull();
    } finally {
      setPlaceTreeBeside('wide');
      vi.unstubAllGlobals();
    }
  });

  it('with the sidebar open, Always beside waits for 1024 px: the page keeps a phone’s width (#505)', async () => {
    let widths = ['(min-width: 768px)'];
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: widths.includes(q),
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    setPlaceTreeBeside('always');
    setSidebarPref('expanded');
    try {
      const { unmount } = await renderApp(`/p/${P.deskDrawer}`);
      await findHeading('Desk drawer');
      // 900 px with the 240 px sidebar open: inside the page.
      await screen.findByText(
        (_, el) => el?.tagName === 'SUMMARY' && el.textContent === 'All places',
      );
      expect(screen.queryByRole('navigation', { name: 'Places in Home' })).toBeNull();
      unmount();
      // 1100 px: beside it.
      widths = ['(min-width: 768px)', '(min-width: 1024px)'];
      await renderApp(`/p/${P.deskDrawer}`);
      await findHeading('Desk drawer');
      await screen.findByRole('navigation', { name: 'Places in Home' });
    } finally {
      setPlaceTreeBeside('wide');
      setSidebarPref('auto');
      vi.unstubAllGlobals();
    }
  });

  it('a phone keeps the outline in the page even with Always beside (#505)', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    setPlaceTreeBeside('always');
    try {
      await renderApp(`/p/${P.deskDrawer}`);
      await findHeading('Desk drawer');
      await screen.findByText(
        (_, el) => el?.tagName === 'SUMMARY' && el.textContent === 'All places',
      );
      expect(screen.queryByRole('navigation', { name: 'Places in Home' })).toBeNull();
    } finally {
      setPlaceTreeBeside('wide');
      vi.unstubAllGlobals();
    }
  });

  it('from 1280 px a selection made before the outline arrives stays made', async () => {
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
    let release = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    try {
      // The outline's places held back, as on a slow server: the place and its list come first.
      const { user } = await renderApp(`/p/${P.kitchen}`, {
        setup: (mock) =>
          mock.on('GET', inventoryPaths.locationPlaces(':id'), async () => {
            await held;
            return PASS;
          }),
      });
      await findHeading('Kitchen');
      await user.click(await screen.findByRole('button', { name: 'Select' }));
      const boxes = screen.getAllByRole('checkbox', { name: /^Select / });
      expect(boxes.length).toBeGreaterThan(0);
      release();
      await screen.findByRole('navigation', { name: 'Places in Home' });
      // The page's body moved beside the outline without starting again (#336).
      expect(screen.getAllByRole('checkbox', { name: /^Select / })).toHaveLength(boxes.length);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a top-level place links back to the location', async () => {
    await renderApp(`/p/${P.office}`);
    await findHeading('Office');
    expect(screen.getByRole('link', { name: /Back to/ })).toHaveAttribute(
      'href',
      `/loc/home-0000b002`,
    );
  });

  it('a thing page links back to its container, outlines the location, and paths places by code', async () => {
    await renderApp('/t/7KQ4MZ');
    await findHeading('HDMI cable, 2 m');
    // Back to the container it is in (containers keep their id; places use codes).
    expect(screen.getByRole('link', { name: /Back to/ })).toHaveAttribute(
      'href',
      `/t/${T.cableBox}`,
    );
    const tree = (
      await screen.findByText(
        (_, el) => el?.tagName === 'SUMMARY' && el.textContent === 'All places',
      )
    ).closest('details') as HTMLElement;
    expect(tree).toBeInTheDocument();
    const path = screen.getByRole('navigation', { name: /Where it is/ });
    expect(within(path).getByRole('link', { name: 'Office' })).toHaveAttribute('href', '/p/R00M4K');
  });
});

describe('an ended thing in a list (#320)', () => {
  it('says its lifecycle, the word its own page shows, never only "Ended"', async () => {
    const state = ownerScenario();
    const kettle = state.inventory.things.find((x) => x.id === T.kettle);
    if (!kettle) throw new Error('fixture');
    // As a Homebox item at quantity 0 comes in with "Keep 0 or archive": archived.
    kettle.lifecycle = 'archived';
    kettle.ended = null;
    const { user } = await renderApp(`/p/${P.kitchen}`, { state });
    await findHeading('Kitchen');
    const row = (await screen.findByRole('link', { name: /Old kettle/ })).closest(
      'li',
    ) as HTMLElement;
    expect(within(row).getByText('Archived')).toBeInTheDocument();
    expect(within(row).queryByText('Ended')).toBeNull();
    await user.click(within(row).getByRole('link', { name: /Old kettle/ }));
    expect(await findHeading('Old kettle')).toBeInTheDocument();
    expect(screen.getAllByText('Archived').length).toBeGreaterThan(0);
    expect(screen.queryByText('Ended')).toBeNull();
  });
});
