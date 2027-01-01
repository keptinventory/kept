/**
 * The confirmation card's layout row (#436): the size in the kind's own words, where new ones
 * go, and a change that would take compartments out marked as one, never as harmless.
 */
import type { Proposal } from '@kept/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderUI } from '@/test/render';
import { ConfirmCard, LayoutView } from './confirm-card';

describe('a layout row', async () => {
  it('says the size as the kind counts it', async () => {
    const { unmount } = await renderUI(<LayoutView v={{ t: 'layout', kind: 'levels', rows: 3 }} />);
    expect(screen.getByText('3 shelves')).toBeInTheDocument();
    unmount();
    await renderUI(<LayoutView v={{ t: 'layout', kind: 'drawers', columns: 1, rows: 4 }} />);
    expect(screen.getByText('4 drawers')).toBeInTheDocument();
  });

  it('says a grid across and up, where new ones go, and Renumber or Keep the codes', async () => {
    await renderUI(
      <LayoutView
        v={{
          t: 'layout',
          kind: 'grid',
          columns: 2,
          rows: 3,
          addAt: { axis: 'rows', at: 'start' },
          renumber: false,
        }}
      />,
    );
    expect(screen.getByText('2 across, 3 up, new ones at the top, Keep the codes')).toBeVisible();
  });

  it('says the right or the left for new columns', async () => {
    await renderUI(
      <LayoutView
        v={{ t: 'layout', kind: 'grid', columns: 3, rows: 1, addAt: { axis: 'cols', at: 'end' } }}
      />,
    );
    expect(screen.getByText('3 across, 1 up, new ones at the right')).toBeVisible();
  });

  it('names both ends when rows and columns both grow', async () => {
    await renderUI(
      <LayoutView
        v={{ t: 'layout', kind: 'grid', columns: 3, rows: 4, addAt: { axis: 'both', at: 'end' } }}
      />,
    );
    expect(screen.getByText('3 across, 4 up, new ones at the bottom and right')).toBeVisible();
  });

  it('marks fewer compartments as taking some out', async () => {
    await renderUI(
      <LayoutView v={{ t: 'layout', kind: 'levels', rows: 2, columns: 1, fewer: true }} />,
    );
    expect(
      screen.getByText(
        'This takes compartments out, which is done on the furniture’s page, so Kept will refuse it here.',
      ),
    ).toBeVisible();
  });
});

afterEach(() => vi.restoreAllMocks());

describe('a card with a layout that takes compartments out', () => {
  const LOC = '0192f0c3-7c55-7000-8000-000000000001';
  const SHELF = '0192f0c3-7c55-7000-8000-000000000006';
  const card = (rows: number): Proposal => ({
    id: 'p1',
    batchId: 'b1',
    turnId: 't1',
    locationId: LOC,
    tool: 'update_place',
    args: { place_id: SHELF, layout: { rows }, renumber: false },
    argsHash: '0',
    before: { name: 'Bookcase', layout: { kind: 'levels', columns: 1, rows: 3 } },
    refs: {
      [LOC]: { kind: 'location', name: 'Home', path: [] },
      [SHELF]: { kind: 'place', name: 'Bookcase', path: ['Home', 'Study'] },
    },
    status: 'open',
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  });
  // The card links to places and asks the server: a router and a query client around it.
  const withQueries = (p: Proposal) => {
    const root = createRootRoute({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <ConfirmCard proposals={[p]} />
        </QueryClientProvider>
      ),
    });
    return (
      <RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />
    );
  };
  const reason =
    'This takes compartments out, which is done on the furniture’s page, so Kept will refuse it here.';

  it('disables Confirm, with the red line as its reason', async () => {
    await renderUI(withQueries(card(2)));
    const confirm = await screen.findByRole('button', { name: /^Confirm/ });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(reason);
  });

  // Offline adds "Needs a connection" beside the lock's reason; it never replaces it, and Confirm's
  // description never points at something that isn't there.
  it('keeps the reason and a valid description while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderUI(withQueries(card(2)));
    const confirm = await screen.findByRole('button', { name: /^Confirm/ });
    expect(screen.getByText('Needs a connection')).toBeVisible();
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(reason);
    const id = confirm.getAttribute('aria-describedby') ?? '';
    expect(id).not.toBe('');
    expect(document.getElementById(id)).not.toBeNull();
  });

  it('leaves Confirm alone when it only adds', async () => {
    await renderUI(withQueries(card(5)));
    const confirm = await screen.findByRole('button', { name: /^Confirm/ });
    expect(confirm).toBeEnabled();
    expect(screen.queryByText(reason)).toBeNull();
  });
});

describe('a card that changes a place’s icon', () => {
  const LOC = '0192f0c3-7c55-7000-8000-000000000001';
  const DEN = '0192f0c3-7c55-7000-8000-000000000009';
  const show = (icon: string | null) => {
    const p: Proposal = {
      id: 'p2',
      batchId: 'b2',
      turnId: 't2',
      locationId: LOC,
      tool: 'update_place',
      args: { place_id: DEN, fields: { icon } },
      argsHash: '0',
      before: { name: 'Den', icon: 'lucide:tv' },
      refs: {
        [LOC]: { kind: 'location', name: 'Home', path: [] },
        [DEN]: { kind: 'place', name: 'Den', path: ['Home'] },
      },
      status: 'open',
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    };
    const root = createRootRoute({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <ConfirmCard proposals={[p]} />
        </QueryClientProvider>
      ),
    });
    return renderUI(
      <RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />,
    );
  };

  it('shows the old and the new icon, never the stored name', async () => {
    const { container } = await show('lucide:sofa');
    expect(await screen.findByRole('img', { name: 'sofa' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'tv' })).toBeInTheDocument();
    expect(screen.getByText('Icon')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/lucide:/);
  });

  it('shows both as icons when it changed meanwhile', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        String(url).endsWith('/proposals/confirm')
          ? Response.json({
              results: [
                {
                  id: 'p2',
                  status: 'conflict',
                  conflict: { field: 'icon', before: 'lucide:tv', now: null, by: 'Bruce' },
                },
              ],
            })
          : new Response('{}', { status: 404 }),
      ),
    );
    const { container, user } = await show('lucide:sofa');
    await user.click(await screen.findByRole('button', { name: /^Confirm/ }));
    const asked = (await screen.findByText('When you asked')).nextElementSibling as HTMLElement;
    expect(within(asked).getByRole('img', { name: 'tv' })).toBeInTheDocument();
    const now = screen.getByText('Now').nextElementSibling;
    expect(now).toHaveTextContent("Use the kind's icon");
    expect(container.textContent).not.toMatch(/lucide:/);
  });

  it('says it goes back to the kind’s', async () => {
    await show(null);
    expect(await screen.findByText("Use the kind's icon")).toBeInTheDocument();
  });
});

describe('a card that adds compartments (#436)', () => {
  const LOC = '0192f0c3-7c55-7000-8000-000000000001';
  const WALL = '0192f0c3-7c55-7000-8000-000000000008';
  const card = (fields: Record<string, unknown>, hasLayout: boolean): Proposal => ({
    id: 'p3',
    batchId: 'b3',
    turnId: 't3',
    locationId: LOC,
    tool: 'update_place',
    args: { place_id: WALL, ...fields },
    argsHash: '0',
    before: { name: 'Garage wall', has_layout: hasLayout },
    refs: {
      [LOC]: { kind: 'location', name: 'Home', path: [] },
      [WALL]: { kind: 'place', name: 'Garage wall', path: ['Home', 'Garage'] },
    },
    status: 'open',
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  });
  const withQueries = (p: Proposal) => {
    const root = createRootRoute({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <ConfirmCard proposals={[p]} />
        </QueryClientProvider>
      ),
    });
    return (
      <RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />
    );
  };
  const reason = 'This place already has compartments.';

  it('the card shows the add-compartments row and the template as sent', async () => {
    await renderUI(
      withQueries(
        card({ template: 'bookcase', count: 4, orientation: 'side', code_pattern: 'G{n}' }, false),
      ),
    );
    expect(await screen.findByText('Add compartments')).toBeVisible();
    expect(screen.getByText(/bookcase/)).toBeVisible();
    expect(screen.getByText(/4 compartments/)).toBeVisible();
    expect(screen.getByText(/On its side/)).toBeVisible();
    expect(screen.getByText(/G\{n\}/)).toBeVisible();
  });

  it('shows only what was given', async () => {
    await renderUI(withQueries(card({ template: 'chest' }, false)));
    expect(await screen.findByText(/chest/)).toBeVisible();
    expect(screen.queryByText(/\d compartment/)).toBeNull();
    expect(screen.queryByText(/On its side|Upright/)).toBeNull();
  });

  it('Confirm is disabled when the place already has compartments', async () => {
    await renderUI(withQueries(card({ template: 'bookcase' }, true)));
    const confirm = await screen.findByRole('button', { name: /^Confirm/ });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(reason);
    // The sentence is said twice, as on the layout card: under the row and under Confirm.
    const said = screen.getAllByText(reason);
    expect(said).toHaveLength(2);
    for (const el of said) expect(el).toBeVisible();
    const id = confirm.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)).toHaveTextContent(reason);
    expect(screen.getByRole('listitem')).toHaveTextContent(reason);
  });

  it('keeps the reason and a valid description while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderUI(withQueries(card({ template: 'bookcase' }, true)));
    const confirm = await screen.findByRole('button', { name: /^Confirm/ });
    expect(screen.getByText('Needs a connection')).toBeVisible();
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(reason);
    const id = confirm.getAttribute('aria-describedby') ?? '';
    expect(id).not.toBe('');
    expect(document.getElementById(id)).not.toBeNull();
  });

  it('says "No codes" for a null code pattern', async () => {
    await renderUI(withQueries(card({ template: 'bookcase', code_pattern: null }, false)));
    expect(await screen.findByText(/No codes/)).toBeVisible();
    expect(screen.queryByText(/Codes /)).toBeNull();
  });

  it('still shows a row when the template has no readable name', async () => {
    await renderUI(withQueries(card({ template: '  ' }, false)));
    expect(await screen.findByText('No template')).toBeVisible();
  });

  it('leaves Confirm alone on a place without compartments', async () => {
    await renderUI(withQueries(card({ template: 'bookcase' }, false)));
    const confirm = await screen.findByRole('button', { name: /^Confirm/ });
    expect(confirm).toBeEnabled();
    expect(screen.queryByText(reason)).toBeNull();
  });
});

describe('a fill’s card (#745, #746)', () => {
  const LOC = '0192f0c3-7c55-7000-8000-000000000001';
  const CAR = '0192f0c3-7c55-7000-8000-000000000007';
  const fill: Proposal = {
    id: 'p2',
    batchId: 'b2',
    turnId: 't2',
    locationId: LOC,
    tool: 'log_fuel',
    args: {
      thing_id: CAR,
      amount: 40,
      unit: 'L',
      vendor: 'Wataniya Heliopolis',
      taken_at: '2026-12-10T08:15:00+02:00',
      missed_before: true,
    },
    argsHash: '0',
    before: {},
    refs: {
      [LOC]: { kind: 'location', name: 'Home', path: [] },
      [CAR]: { kind: 'thing', name: 'Corolla', path: [] },
    },
    status: 'open',
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  };

  const show = async (p: Proposal) => {
    const root = createRootRoute({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <ConfirmCard proposals={[p]} />
        </QueryClientProvider>
      ),
    });
    await renderUI(
      <RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />,
    );
  };

  it('shows the station, the time of the fill and that a fill before it is missing', async () => {
    await show(fill);
    expect(await screen.findByText('Station')).toBeVisible();
    expect(screen.getByText('Wataniya Heliopolis')).toBeVisible();
    expect(screen.queryByText('Done by')).toBeNull();
    // The day and the time, in the tests' zone (Africa/Cairo), not the day alone.
    // The year shows once it isn't this year's.
    expect(screen.getByText(/Dec\s10\D+(2026\D+)?08:15/)).toBeVisible();
    expect(screen.getByText('Missed a fill-up before this one')).toBeVisible();
  });

  it('shows an old fill’s year with its time, and the fill’s note', async () => {
    await show({
      ...fill,
      args: {
        ...fill.args,
        taken_at: '2023-03-05T10:00:00+02:00',
        note: 'Receipt from the glovebox',
      },
    });
    expect(await screen.findByText(/Mar\s5,\s2023\D+10:00/)).toBeVisible();
    expect(screen.getByText('Notes')).toBeVisible();
    expect(screen.getByText('Receipt from the glovebox')).toBeVisible();
  });
});
