/**
 * A window on a page whose address names a section (`#history`, a tapped pill): opening and closing
 * it doesn't scroll the page to that section (#828). With the router, which does the scrolling;
 * Chromium's own is in e2e/thing-page-phone.spec.ts.
 */
import {
  createBrowserHistory,
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
  RouterProvider,
  useNavigate,
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app-providers';
import { Sheet } from '@/components/places/sheet';
import { activateLocale } from '@/i18n/i18n';

function Thing() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <h1>Drill</h1>
      <h2 id="history">History</h2>
      <button type="button" onClick={() => setOpen(true)}>
        Actions
      </button>
      <Sheet isOpen={open} onOpenChange={setOpen} title="Actions">
        <button type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="button" onClick={() => void navigate({ to: '/labels' } as never)}>
          Print
        </button>
      </Sheet>
    </>
  );
}

const scrolled = vi.fn();
const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));
const press = async (name: string) => {
  act(() => screen.getByRole('button', { name }).click());
  await settle();
};
const back = async () => {
  window.history.back();
  await settle();
};

async function show(address: string, history: () => RouterHistory) {
  window.history.pushState(null, '', address);
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/thing', component: Thing }),
      createRoute({
        getParentRoute: () => root,
        path: '/labels',
        component: () => <h1>Labels</h1>,
      }),
    ]),
    history: history(),
  });
  render(
    <AppProviders locale="en">
      <RouterProvider router={router as never} />
    </AppProviders>,
  );
  await screen.findByRole('heading', { name: 'Drill' });
  await settle();
}
/** On the section, which the visit itself goes to. */
async function showSection() {
  await show('/thing#history', createBrowserHistory);
  expect(scrolled).toHaveBeenCalled();
  scrolled.mockClear();
}

beforeEach(async () => {
  await activateLocale('en');
  Element.prototype.scrollIntoView = scrolled;
});

afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

it('a window that opens leaves the page scrolled where it is (#863)', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockReturnValue(undefined);
  try {
    await show('/thing', createBrowserHistory);
    // The visit itself starts at the top.
    expect(scrollTo).toHaveBeenCalled();
    scrollTo.mockClear();
    await press('Actions');
    expect(screen.getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
    expect(scrollTo).not.toHaveBeenCalled();
  } finally {
    scrollTo.mockRestore();
  }
});

it.each([
  ['its button', () => press('Cancel')],
  ['Back', back],
])('closed by %s, the window leaves the page where it is', async (_, close) => {
  await showSection();
  const before = window.history.state;
  await press('Actions');
  expect(screen.getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
  await close();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(scrolled).not.toHaveBeenCalled();
  // The page's own entry is as it was.
  expect(window.history.state).toEqual(before);
  expect(window.history.scrollRestoration).toBe('auto');
});

it('Back from a page the window led to goes to the section, as any visit does', async () => {
  await showSection();
  await press('Actions');
  await press('Print');
  expect(screen.getByRole('heading', { name: 'Labels' })).toBeInTheDocument();
  expect(scrolled).not.toHaveBeenCalled();
  // The window's own entry is still between the two pages (#829).
  await back();
  await back();
  expect(screen.getByRole('heading', { name: 'Drill' })).toBeInTheDocument();
  expect(window.history.state).not.toHaveProperty('keptSheet');
  expect(scrolled).toHaveBeenCalled();
});

it('counts the pages after a section that a plain link opened', async () => {
  await show('/thing', createBrowserHistory);
  // The browser's own step: an entry without the router's state.
  window.location.hash = '#history';
  await settle();
  expect(window.history.state ?? null).toBeNull();
  await press('Actions');
  await press('Cancel');
  expect(window.history.state).toEqual({ __TSR_index: 0 });
  await press('Actions');
  await press('Print');
  // The window's own entry is still between the two pages (#829).
  expect(window.history.state).toMatchObject({ __TSR_index: 1 });
});

it.each([
  ['a page', '/#/thing', false],
  ['a section', '/#/thing#history', true],
])(
  'in Try Kept, a window on %s: the browser is told not to scroll only on a section',
  async (_, address, told) => {
    await show(address, createHashHistory);
    const set: unknown[] = [];
    Object.defineProperty(window.history, 'scrollRestoration', {
      configurable: true,
      get: () => set.at(-1) ?? 'auto',
      set: (mode) => void set.push(mode),
    });
    try {
      await press('Actions');
      await press('Cancel');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(set.includes('manual')).toBe(told);
      expect(window.history.scrollRestoration).toBe('auto');
    } finally {
      Reflect.deleteProperty(window.history, 'scrollRestoration');
    }
  },
);
