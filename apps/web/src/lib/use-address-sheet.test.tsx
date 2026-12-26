/**
 * A window opened by the address or from the page, in a real browser history: once it is closed,
 * Back leaves the page and never opens it again (#821).
 */
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useNavigate,
  useSearch,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { Sheet } from '@/components/places/sheet';
import { activateLocale } from '@/i18n/i18n';
import { useAddressSheet } from './use-address-sheet';

function Thing() {
  const navigate = useNavigate();
  const { sheet: asked } = useSearch({ strict: false }) as { sheet?: 'move' };
  const [sheet, setSheet] = useAddressSheet(
    asked,
    () => void navigate({ to: '/thing', search: {}, replace: true } as never),
  );
  return (
    <>
      <h1>Drill</h1>
      <button type="button" onClick={() => setSheet('move')}>
        Move
      </button>
      <Sheet isOpen={sheet === 'move'} onOpenChange={() => setSheet(null)} title="Move the drill">
        <button type="button" onClick={() => setSheet(null)}>
          Cancel
        </button>
      </Sheet>
    </>
  );
}

const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));
const at = () => window.location.pathname + window.location.search;
const back = async () => {
  window.history.back();
  await settle();
};

/** The place's page, then the thing at `address`. */
async function open(address: string) {
  await activateLocale('en');
  window.history.pushState(null, '', '/place');
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/place', component: () => <h1>Shelf</h1> }),
      createRoute({ getParentRoute: () => root, path: '/thing', component: Thing }),
    ]),
    history: createBrowserHistory(),
  });
  render(
    <AppProviders locale="en">
      <RouterProvider router={router as never} />
    </AppProviders>,
  );
  await screen.findByRole('heading', { name: 'Shelf' });
  await act(() => router.navigate({ to: address } as never));
  await screen.findByRole('heading', { name: 'Drill', hidden: true });
  return router;
}

afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
});

const dialog = () => screen.findByRole('dialog', { name: 'Move the drill' });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

describe('useAddressSheet', () => {
  it('opened on the page and cancelled: Back shows the page before', async () => {
    await open('/thing');
    act(() => screen.getByRole('button', { name: 'Move' }).click());
    await dialog();
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    await closed();
    await settle();
    expect(at()).toBe('/thing');
    await back();
    expect(screen.getByRole('heading', { name: 'Shelf' })).toBeInTheDocument();
    expect(at()).toBe('/place');
  });

  it('Back while it is open closes it and stays on the page', async () => {
    await open('/thing');
    act(() => screen.getByRole('button', { name: 'Move' }).click());
    await dialog();
    await back();
    await closed();
    expect(at()).toBe('/thing');
    await back();
    expect(at()).toBe('/place');
  });

  it("a link's sheet opens, and once closed Back doesn't open it again", async () => {
    await open('/thing?sheet=move');
    await dialog();
    expect(at()).toBe('/thing');
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    await closed();
    await settle();
    await back();
    expect(at()).toBe('/place');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the same link followed again opens it again', async () => {
    const router = await open('/thing?sheet=move');
    await dialog();
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    await closed();
    await settle();
    await act(() => router.navigate({ to: '/thing', search: { sheet: 'move' } } as never));
    await dialog();
  });
});
