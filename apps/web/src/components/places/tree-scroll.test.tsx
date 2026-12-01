/**
 * #574: walking a room's boxes one after another in the places panel beside the page. Each click
 * opens another page, which mounts a new panel; it opens scrolled where the last one was, shows
 * the page's own row when it comes from elsewhere, keeps keyboard focus in the tree, and has a way
 * back to the top. jsdom has no layout: the rows' positions and the panel's height are given here.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useParams,
} from '@tanstack/react-router';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Fragment, useLayoutEffect, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoxNode, PlaceNode } from '@/api/inventory/types';
import { Page } from '@/components/page';
import { setPlaceTreeCollapsed } from '@/lib/prefs';
import { renderUI } from '@/test/render';
import { PlacesPanel } from './tree';

const LOC = 'loc-home';
const ROW = 40;
/** The panel's height: ten rows. */
const HEIGHT = 400;

const place = (id: string, parentId: string | null, name: string): PlaceNode => ({
  id,
  parentId,
  name,
  kindKey: 'room',
  icon: null,
  sort: 0,
  isUnplaced: false,
  shortCode: null,
  thingCount: 0,
  childCount: 0,
  createdAt: '2026-10-01T00:00:00Z',
  boxCount: 30,
  childOrder: 'name',
});

// A storeroom with thirty boxes: far taller than the panel.
const PLACES = [place('storeroom', null, 'Storeroom')];
const BOXES: BoxNode[] = Array.from({ length: 30 }, (_, i) => ({
  id: `b${i + 1}`,
  placeId: 'storeroom',
  name: `Crate ${String(i + 1).padStart(2, '0')}`,
  icon: null,
  shortCode: null,
  contentCount: 1,
}));
/** Where each row starts in the panel's content: the storeroom first, then its boxes. */
function topOf(text: string): number | null {
  if (text.startsWith('Storeroom')) return 60;
  const m = /^Crate (\d\d)/.exec(text);
  return m ? 60 + Number(m[1]) * ROW : null;
}

const scrollBox = () => document.querySelector<HTMLElement>('[data-place-tree-scroll]');

const rect = (top: number, height: number) =>
  ({
    top,
    bottom: top + height,
    height,
    width: 240,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

/** Folded to its rail, the tree is hidden: no height, every rect empty. */
const folded = () => document.documentElement.getAttribute('data-place-tree') === 'collapsed';

/** The panel's layout: a box HEIGHT tall, the rows where `topOf` puts them, as it is scrolled. */
function layout({ tall = true } = {}) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const box = this.closest<HTMLElement>('[data-place-tree-scroll]');
    if (box && folded()) return rect(0, 0);
    if (box === this) return rect(0, HEIGHT);
    const top = this.tagName === 'A' ? topOf(this.textContent ?? '') : null;
    if (!box || top === null) return rect(0, 0);
    return rect(top - box.scrollTop, ROW);
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute('data-place-tree-scroll') && !folded() ? HEIGHT : 0;
  });
  // A hidden box can't be scrolled: it reads 0, and a scroll set on it is lost.
  const tops = new WeakMap<Element, number>();
  vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
    return folded() && this.hasAttribute('data-place-tree-scroll') ? 0 : (tops.get(this) ?? 0);
  });
  vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (
    this: Element,
    top: number,
  ) {
    tops.set(this, folded() && this.hasAttribute('data-place-tree-scroll') ? 0 : top);
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!this.hasAttribute('data-place-tree-scroll') || folded()) return 0;
    return tall ? 60 + 31 * ROW : HEIGHT;
  });
}

/** A page that puts focus on its own control as it is drawn, before the panel beside it. */
function FocusingTitle({ children }: { children: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => ref.current?.focus(), []);
  return (
    <button ref={ref} type="button">
      {children}
    </button>
  );
}

/** A place page and a box page, each its own Page and panel, as the app's are. */
function Screen({ kind }: { kind: 'place' | 'box' }) {
  const { id } = useParams({ strict: false }) as { id: string };
  const title = kind === 'box' ? `Box ${id}` : `Place ${id}`;
  // Keyed by the page, as a page that loads its data draws a fresh panel when it arrives.
  return (
    <Fragment key={id}>
      <Page
        title={id === 'b23' ? <FocusingTitle>{title}</FocusingTitle> : title}
        aside={
          <PlacesPanel
            places={PLACES}
            boxes={BOXES}
            currentId={id}
            location={{ id: LOC, name: 'Home' }}
          />
        }
      >
        <p>The page</p>
      </Page>
    </Fragment>
  );
}

async function mount(path: string) {
  const root = createRootRoute({ component: Outlet });
  const routes = [
    createRoute({
      getParentRoute: () => root,
      path: '/p/$id',
      component: () => <Screen kind="place" />,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/t/$id',
      component: () => <Screen kind="box" />,
    }),
    createRoute({ getParentRoute: () => root, path: '/loc/$id', component: () => null }),
  ];
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const out = await renderUI(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('navigation', { name: 'Places in Home' });
  return { ...out, router };
}

const crate = (n: number) =>
  screen.getByRole('link', { name: new RegExp(`^Crate ${String(n).padStart(2, '0')}`) });

/** Whether the row is wholly in the panel's view. */
function inView(row: HTMLElement) {
  const box = scrollBox() as HTMLElement;
  const top = (topOf(row.textContent ?? '') ?? 0) - box.scrollTop;
  return top >= 0 && top + ROW <= HEIGHT;
}

beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
  layout();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  setPlaceTreeCollapsed(false);
});

describe('the places panel keeps its place (#574)', () => {
  it('opens the next page scrolled where the last one was, the clicked box where it was', async () => {
    const { user } = await mount('/t/b20');
    const first = scrollBox() as HTMLElement;
    first.scrollTop = 600;
    fireEvent.scroll(first);
    const before = crate(21).getBoundingClientRect().top;

    await user.click(crate(21));
    await screen.findByRole('heading', { name: 'Box b21' });
    const next = scrollBox() as HTMLElement;
    // A new panel, at the old one's place.
    expect(next).not.toBe(first);
    expect(next.scrollTop).toBe(600);
    expect(crate(21)).toHaveAttribute('aria-current', 'page');
    expect(crate(21).getBoundingClientRect().top).toBe(before);
  });

  it('keeps it from a place page to a box page too', async () => {
    const { user } = await mount('/p/storeroom');
    const first = scrollBox() as HTMLElement;
    first.scrollTop = 520;
    fireEvent.scroll(first);
    await user.click(crate(15));
    await screen.findByRole('heading', { name: 'Box b15' });
    expect(scrollBox()).not.toBe(first);
    expect(scrollBox()?.scrollTop).toBe(520);
  });

  it('brings the page’s own row into view when it comes from elsewhere (search, a link, a QR code)', async () => {
    await mount('/t/b25');
    expect(inView(crate(25))).toBe(true);
    // Only as far as it takes: the row at the panel's bottom edge.
    expect(scrollBox()?.scrollTop).toBe(60 + 25 * ROW + ROW - HEIGHT);
  });

  it('scrolls back up to the page’s row when it is above where the panel was left', async () => {
    const { router } = await mount('/t/b25');
    const box = scrollBox() as HTMLElement;
    box.scrollTop = 900;
    fireEvent.scroll(box);
    // Not from the tree: a search result or a scanned label.
    await router.navigate({ to: '/t/$id', params: { id: 'b2' } });
    await screen.findByRole('heading', { name: 'Box b2' });
    expect(inView(crate(2))).toBe(true);
    expect(scrollBox()?.scrollTop).toBe(60 + 2 * ROW);
  });

  it('keeps keyboard focus in the tree: on the row of the page it opened', async () => {
    const { user } = await mount('/t/b20');
    crate(21).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Box b21' });
    await waitFor(() => expect(crate(21)).toHaveFocus());
  });

  it('leaves focus alone when it was not in the tree', async () => {
    const { router } = await mount('/t/b20');
    // Focus in the page, not the tree (whatever an earlier test left).
    screen.getByText('The page').setAttribute('tabindex', '-1');
    screen.getByText('The page').focus();
    await router.navigate({ to: '/t/$id', params: { id: 'b22' } });
    await screen.findByRole('heading', { name: 'Box b22' });
    expect(crate(22)).not.toHaveFocus();
  });

  it('leaves focus where the new page put it, even coming from the tree', async () => {
    const { user } = await mount('/t/b20');
    crate(23).focus();
    await user.keyboard('{Enter}');
    const own = await screen.findByRole('button', { name: 'Box b23' });
    expect(own).toHaveFocus();
    expect(crate(23)).not.toHaveFocus();
  });

  it('keeps its place through a fold: a folded tree keeps nothing, and unfolding puts it back', async () => {
    const { user, router } = await mount('/t/b20');
    const box = scrollBox() as HTMLElement;
    box.scrollTop = 600;
    fireEvent.scroll(box);
    await user.click(screen.getByRole('button', { name: 'Collapse places' }));
    expect(document.documentElement).toHaveAttribute('data-place-tree', 'collapsed');
    // Folded, the next page draws its tree hidden.
    await router.navigate({ to: '/t/$id', params: { id: 'b22' } });
    await screen.findByRole('heading', { name: 'Box b22' });
    fireEvent.scroll(scrollBox() as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Expand places' }));
    expect(scrollBox()?.scrollTop).toBe(600);
    expect(inView(crate(22))).toBe(true);
  });
});

describe('Back to top (#574)', () => {
  const scrollTo = vi.fn(function (this: HTMLElement, opts: ScrollToOptions) {
    this.scrollTop = opts.top ?? 0;
  });
  beforeEach(() => {
    scrollTo.mockClear();
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value: scrollTo,
    });
  });
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
  });

  it('ends a tall tree, scrolls it to the top and puts focus on the location', async () => {
    const { user } = await mount('/t/b28');
    const box = scrollBox() as HTMLElement;
    expect(box.scrollTop).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Back to top' }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(box.scrollTop).toBe(0);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveFocus();
  });

  it('jumps at once with reduced motion', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(prefers-reduced-motion: reduce)',
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    const { user } = await mount('/t/b28');
    await user.click(screen.getByRole('button', { name: 'Back to top' }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });

  it('is not there when the whole tree fits', async () => {
    vi.restoreAllMocks();
    layout({ tall: false });
    await mount('/t/b2');
    expect(screen.queryByRole('button', { name: 'Back to top' })).toBeNull();
  });
});
