/**
 * The thing page's head and its notes (discussion #183): the name sits with the photo, above the
 * path and the short ID (#670), stacked above the photo on a phone and beside it from `md` up,
 * its state (pills, the loan line) after the photo on a phone; the top bar shows the name again
 * once the copy beside the photo scrolls away. The notes come before Details, and an empty note
 * leaves nothing behind (#671).
 */
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

vi.setConfig({ testTimeout: 15_000 });

const T = INV_IDS.thing;

/** `a` comes before `b` in the document. */
const precedes = (a: Element, b: Element) =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

function withNotes(id: string, notes: string | null) {
  const state = ownerScenario();
  const thing = state.inventory.things.find((x) => x.id === id);
  if (!thing) throw new Error('fixture');
  thing.notes = notes;
  return state;
}

/** The header: the photos (its one region) and, with them, the name, the short ID and the path. */
function header() {
  const head = document.querySelector('[data-slot="thing-header"]');
  if (!(head instanceof HTMLElement)) throw new Error('no thing header');
  return { head, photos: within(head).getByRole('region') };
}

describe('the name with the photo (#670)', () => {
  it('groups the name, the short ID and the path with the photo, in that order', async () => {
    await renderApp(`/t/${T.tv}`);
    await findHeading('Samsung TV, 55″');
    const { head, photos } = header();
    const name = within(head).getByText('Samsung TV, 55″');
    const chip = within(head).getByRole('img', { name: '5MT0QD' });
    const path = within(head).getByRole('navigation', { name: 'Where it usually is' });
    // Read top to bottom: the name, then the ID, then where it is; on a phone all of it above
    // the photo, from md up beside it.
    expect(precedes(name, chip)).toBe(true);
    expect(precedes(chip, path)).toBe(true);
    expect(precedes(path, photos)).toBe(true);
    // One heading for the page: the copy beside the photo isn't read out twice.
    expect(screen.getAllByRole('heading', { name: 'Samsung TV, 55″' })).toHaveLength(1);
    expect(name.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("its state follows the photo: a lent, overdue thing's loan line comes after it", async () => {
    await renderApp(`/t/${T.drill}`);
    await findHeading('Bosch drill, 18 V');
    const { head, photos } = header();
    const path = within(head).getByRole('navigation', { name: 'Where it usually is' });
    // The pill: "With Murdock since …, overdue".
    const loan = within(head).getByText(/overdue/);
    expect(loan.textContent).toMatch(/Murdock/);
    // Name, ID, type and path above the photo on a phone; the loan line under it.
    expect(precedes(path, photos)).toBe(true);
    expect(precedes(photos, loan)).toBe(true);
  });

  it('a thing with no name shows Untitled there', async () => {
    await renderApp(`/t/${T.draft}`);
    await findHeading('Untitled');
    expect(within(header().head).getByText('Untitled')).toBeInTheDocument();
  });

  it('in Arabic the same group, right to left, with logical CSS only', async () => {
    await renderApp(`/t/${T.arToolbox}`, { locale: 'ar' });
    await findHeading('صندوق العدة');
    expect(document.documentElement.dir).toBe('rtl');
    const { head, photos } = header();
    const name = within(head).getByText('صندوق العدة');
    const chip = within(head).getByRole('img', { name: 'K7Q3FM' });
    expect(chip).toHaveAttribute('dir', 'ltr');
    expect(precedes(name, chip)).toBe(true);
    expect(precedes(chip, photos)).toBe(true);
    expectLogicalOnly(head);
  });
});

describe('notes above Details (#671)', () => {
  it('shows the notes before Details', async () => {
    await renderApp(`/t/${T.tv}`, { state: withNotes(T.tv, 'Wall bracket screws are in Box 3') });
    await findHeading('Samsung TV, 55″');
    const notes = screen.getByRole('heading', { name: 'Notes' });
    const details = screen.getByRole('heading', { name: 'Details', level: 2 });
    expect(precedes(notes, details)).toBe(true);
    expect(screen.getByText('Wall bracket screws are in Box 3')).toBeInTheDocument();
  });

  it('on a computer the Details tab reads Notes, then Details, once', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('min-width: 768px'),
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    await renderApp(`/t/${T.tv}`, { state: withNotes(T.tv, 'Wall bracket screws are in Box 3') });
    await findHeading('Samsung TV, 55″');
    const panel = await screen.findByRole('tabpanel');
    const outline = within(panel)
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);
    expect(outline.slice(0, 2)).toEqual(['Notes', 'Details']);
    expect(outline.filter((x) => x === 'Details')).toHaveLength(1);
  });

  it('an empty note leaves no Notes section and no empty box', async () => {
    await renderApp(`/t/${T.tv}`, { state: withNotes(T.tv, '  \n ') });
    await findHeading('Samsung TV, 55″');
    await screen.findByRole('heading', { name: 'Details', level: 2 });
    expect(screen.queryByRole('heading', { name: 'Notes' })).toBeNull();
  });

  it('no note, no Notes section', async () => {
    await renderApp(`/t/${T.tv}`, { state: withNotes(T.tv, null) });
    await findHeading('Samsung TV, 55″');
    await screen.findByRole('heading', { name: 'Details', level: 2 });
    expect(screen.queryByRole('heading', { name: 'Notes' })).toBeNull();
  });
});

describe('the top bar shows the name again once it scrolls away (#670)', () => {
  it("drops the bar heading's md:sr-only while the name beside the photo is out of view", async () => {
    const observers: { cb: IntersectionObserverCallback; el: Element | null }[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        el: Element | null = null;
        constructor(cb: IntersectionObserverCallback) {
          observers.push(this as never);
          (this as unknown as { cb: IntersectionObserverCallback }).cb = cb;
        }
        observe(el: Element) {
          this.el = el;
        }
        disconnect() {}
        unobserve() {}
        takeRecords() {
          return [];
        }
      },
    );
    await renderApp(`/t/${T.tv}`);
    const h1 = await findHeading('Samsung TV, 55″');
    expect(h1.tagName).toBe('H1');
    const named = within(header().head).getByText('Samsung TV, 55″').closest('p');
    const watcher = observers.find((o) => o.el === named);
    if (!watcher) throw new Error('the name beside the photo is not observed');
    const show = (isIntersecting: boolean) =>
      act(() => watcher.cb([{ isIntersecting } as IntersectionObserverEntry], watcher as never));
    // In view: the bar's heading is for screen readers from md.
    await show(true);
    expect(h1).toHaveClass('md:sr-only');
    // Scrolled away: the bar shows it; still one heading.
    await show(false);
    expect(h1).not.toHaveClass('md:sr-only');
    expect(screen.getAllByRole('heading', { name: 'Samsung TV, 55″' })).toHaveLength(1);
    // Back in view.
    await show(true);
    expect(h1).toHaveClass('md:sr-only');
  });
});
