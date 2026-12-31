/**
 * "Print pending labels" (#725): which things it lists after a sync that swaps one for another,
 * locations where Labels & QR is off, its size with many things, and dismissing it without
 * marking anything printed. The phone's list is a stand-in for the Dexie store's meta.
 */
import type { SnapThing } from '@kept/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ownerScenario } from '@/api/mock/fixtures';
import { keys } from '@/api/queries';
import type { LocationDetail } from '@/api/types';
import { UNDO_TOAST_MS } from '@/components/history/undo';
import { toastQueue } from '@/components/ui/toast';
import { setDigits, setLocale } from '@/lib/prefs';
import type { Offline } from '@/offline/open';
import { OfflineContext } from '@/offline/provider';
import type { SyncStatus } from '@/offline/sync-engine';
import { expectLogicalOnly, renderUI } from '@/test/render';
import { snapThing } from '@/test/store-contract';
import { PendingPrompt } from './pending-prompt';

const [first, second] = ownerScenario().locations as [LocationDetail, LocationDetail];
const withLabels = (l: LocationDetail, on: boolean): LocationDetail => {
  const { effectiveModules: _, ...rest } = l;
  const others = l.modules.filter((m) => m !== 'labels');
  return { ...rest, modules: on ? [...others, 'labels'] : others };
};
const HOME = withLabels(first, true);
const OTHER = withLabels(second, true);

const thing = (n: number, locationId = HOME.id) =>
  snapThing(`01926f00-0000-7000-8000-${String(n).padStart(12, '0')}`, locationId, `Thing ${n}`, {
    shortCode: `7KQ4${String(n).padStart(2, '0')}`,
  });

/** The phone's store and engine, as far as the prompt uses them. */
function phone(things: SnapThing[], pending: SnapThing[]) {
  let list: unknown = pending.map((t) => t.id);
  const status = (): SyncStatus => ({
    phase: 'idle',
    problem: null,
    lastSyncAt: null,
    asOf: null,
    counts: { waiting: 0, uploading: 0, needsAttention: 0 },
    truncated: false,
    persisted: null,
    printPending: [...(list as string[])],
    notices: [],
  });
  let current = status();
  const listeners = new Set<() => void>();
  const refresh = async () => {
    current = status();
    for (const fn of listeners) fn();
  };
  const offline = {
    store: {
      thing: async (id: string) => things.find((t) => t.id === id),
      meta: async () => list,
      changePrintPending: async (change: (ids: string[]) => string[]) => {
        const before = (list as string[]).length;
        list = change(list as string[]);
        return (list as string[]).length !== before;
      },
    },
    engine: {
      getStatus: () => current,
      subscribe: (fn: () => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      refresh,
    },
  } as unknown as Offline;
  return {
    offline,
    pending: () => list,
    /** A sync leaves this list. */
    sync: (next: SnapThing[]) =>
      act(async () => {
        list = next.map((t) => t.id);
        await refresh();
      }),
  };
}

async function show(
  p: ReturnType<typeof phone>,
  locations: LocationDetail[] = [HOME],
  locale: 'en' | 'ar' = 'en',
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  qc.setQueryData(keys.locations, locations);
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: '/', component: PendingPrompt });
  const labels = createRoute({ getParentRoute: () => root, path: '/labels' });
  const router = createRouter({
    routeTree: root.addChildren([home, labels]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return renderUI(
    <QueryClientProvider client={qc}>
      <OfflineContext.Provider value={p.offline}>
        <RouterProvider router={router} />
      </OfflineContext.Provider>
    </QueryClientProvider>,
    { locale },
  );
}

const heading = (n: number) =>
  screen.findByRole('heading', { name: `Print pending labels (${n})` });

afterEach(() => {
  setLocale('en');
  for (const t of toastQueue.visibleToasts) toastQueue.close(t.key);
});

describe('"Print pending labels"', () => {
  it('shows the new thing when one sync adds a thing and takes another off', async () => {
    const [a, b] = [thing(1), thing(2)];
    const p = phone([a, b], [a]);
    await show(p);
    expect(await screen.findByText('Thing 1')).toBeInTheDocument();
    await p.sync([b]);
    expect(await screen.findByText('Thing 2')).toBeInTheDocument();
    expect(screen.queryByText('Thing 1')).toBeNull();
  });

  it('leaves out a location where Labels & QR is off, and its things from the count', async () => {
    const [a, b] = [thing(1), thing(2, OTHER.id)];
    await show(phone([a, b], [a, b]), [HOME, withLabels(OTHER, false)]);
    await heading(1);
    expect(screen.getByText('Thing 1')).toBeInTheDocument();
    expect(screen.queryByText('Thing 2')).toBeNull();
  });

  it('shows nothing when Labels & QR is off everywhere', async () => {
    const a = thing(1);
    const p = phone([a], [a]);
    const read = vi.spyOn(p.offline.store, 'thing');
    await show(p, [withLabels(HOME, false)]);
    await waitFor(() => expect(read).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('stays the same size with many things: three are named, and all of them print', async () => {
    const many = Array.from({ length: 42 }, (_, i) => thing(i + 1));
    await show(phone(many, many));
    await heading(42);
    expect(screen.getAllByText(/^Thing \d+$/)).toHaveLength(3);
    expect(screen.getByText('39 more')).toBeInTheDocument();
    expect(screen.queryByText(/open together/)).toBeNull();
    const href = screen.getByRole('link', { name: 'Print these' }).getAttribute('href') ?? '';
    for (const t of many) expect(href).toContain(t.id);
  });

  it('prints at most the 500 things a batch takes, of a longer list (#871)', async () => {
    const many = Array.from({ length: 640 }, (_, i) => thing(i + 1));
    await show(phone(many, many));
    await heading(640);
    const link = screen.getByRole('link', { name: 'Print these' }) as HTMLAnchorElement;
    const things = new URL(link.href).searchParams.get('things') ?? '';
    expect(things.split(',')).toEqual(many.slice(0, 500).map((t) => t.id));
    // What the labels page reads from its address.
    expect(things.length).toBeLessThan(20_000);
    expect(
      screen.getByText('The first 500 open together. The rest stay here until those are printed.'),
    ).toBeInTheDocument();
  });

  it("counts in the reader's digits (#871)", async () => {
    setLocale('ar');
    setDigits('eastern');
    const many = Array.from({ length: 12 }, (_, i) => thing(i + 1));
    await show(phone(many, many), [HOME], 'ar');
    expect(await screen.findByRole('heading')).toHaveTextContent('١٢');
  });

  it('Dismiss takes what it shows off the list, and Undo brings it back', async () => {
    const [a, b, c] = [thing(1), thing(2, OTHER.id), thing(3)];
    const p = phone([a, b, c], [a, b]);
    const { user } = await show(p, [HOME, withLabels(OTHER, false)]);
    await heading(1);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByRole('heading')).toBeNull());
    // The one it didn't show, in a location with labels off, is still there.
    expect(p.pending()).toEqual([b.id]);
    // The next thing captured asks again, on its own.
    await p.sync([b, c]);
    await heading(1);
    expect(screen.getByText('Thing 3')).toBeInTheDocument();
    expect(toastQueue.visibleToasts[0]?.timeout).toBe(UNDO_TOAST_MS);
    const undo = toastQueue.visibleToasts[0]?.content.action;
    expect(undo?.label).toBe('Undo');
    await act(async () => undo?.onAction());
    await heading(2);
    expect(p.pending()).toEqual([b.id, c.id, a.id]);
  });

  it('reads right to left in Arabic, with logical CSS only', async () => {
    const many = [1, 2, 3, 4].map((n) => thing(n));
    await show(phone(many, many), [HOME], 'ar');
    await screen.findByText('Thing 1');
    expectLogicalOnly();
  });
});
