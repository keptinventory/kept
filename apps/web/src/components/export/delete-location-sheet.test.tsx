/** Deleting a location goes Home and stays there (#872), over the browser's own history. */
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { createMockApi, MockReply } from '@/api/mock/server';
import { paths } from '@/api/paths';
import { keys } from '@/api/queries';
import type { LocationDetail } from '@/api/types';
import { toastQueue } from '@/components/ui/toast';
import { renderUI } from '@/test/render';
import { DeleteLocationSection } from './delete-location-sheet';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const t of toastQueue.visibleToasts) toastQueue.close(t.key);
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The settings page: it reads the locations again after the delete, as the app shell does. */
function Settings({ location }: { location: LocationDetail }) {
  useQuery({
    queryKey: keys.locations,
    queryFn: () => wait(15).then(() => [location]),
  });
  return <DeleteLocationSection location={location} />;
}

it('goes Home and stays there when the answer comes as its window closes', async () => {
  const state = ownerScenario();
  const garage = state.locations.find((l) => l.id === IDS.garage);
  if (!garage) throw new Error('fixture');
  const mock = createMockApi(state);
  mock.on('DELETE', paths.location(':id'), () => new MockReply(204, null));
  vi.stubGlobal('fetch', mock.fetch);

  // The browser takes a moment over a step back. The answer comes in the middle of it.
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
    setTimeout(() => window.history.go(-1), 40);
  });
  window.history.pushState(null, '', '/settings');
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: () => <h1>Home</h1> }),
      createRoute({
        getParentRoute: () => root,
        path: '/settings',
        component: () => <Settings location={garage} />,
      }),
    ]),
    history: createBrowserHistory(),
  });
  const { user } = await renderUI(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole('button', { name: /^Delete Garage/ }));
  await user.type(await screen.findByRole('textbox', { name: /to confirm/ }), 'Garage');
  await user.click(screen.getByRole('button', { name: 'Delete Garage' }));
  await vi.waitFor(() => expect(mock.lastCall('DELETE', paths.location(garage.id))).toBeTruthy());
  // Long enough for the window's step back to have landed after Home was opened.
  await act(() => wait(300));
  expect(back).toHaveBeenCalled();
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
});
