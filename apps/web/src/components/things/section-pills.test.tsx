/**
 * The section pills on a phone (#822): under the top bar whatever it measures, and the section on
 * screen marked, after a tap and while scrolling. jsdom lays nothing out, so the boxes are given.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SectionPills } from './section-pills';

const ALL = [
  { id: 'overview', title: 'Details' },
  { id: 'paperwork', title: 'Paperwork' },
  { id: 'links', title: 'Links' },
  { id: 'history', title: 'History' },
] as const;
type Id = (typeof ALL)[number]['id'];

/** Where each section starts on the page, the pills' places in their row, and the bar's height. */
const TOPS: Record<string, number> = { overview: 600, paperwork: 1300, links: 2400, history: 2650 };
const PILLS: Record<string, [number, number]> = {
  overview: [14, 90],
  paperwork: [96, 190],
  links: [196, 260],
  history: [380, 460],
};
let bar = 69;
const observers = new Set<() => void>();
const resized = () => {
  for (const run of observers) run();
};

const box = (top: number, bottom: number, left = 0, right = 375) =>
  ({ top, bottom, left, right, height: bottom - top, width: right - left }) as DOMRect;

beforeEach(() => {
  bar = 69;
  observers.clear();
  TOPS.links = 2400;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private run: () => void) {}
      observe() {
        observers.add(this.run);
      }
      disconnect() {
        observers.delete(this.run);
      }
    },
  );
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.tagName === 'HEADER') return box(0, bar);
    if (this.tagName === 'NAV') return box(bar, bar + 52);
    const pill = this.getAttribute('data-section');
    if (pill) return box(bar, bar + 36, ...(PILLS[pill] as [number, number]));
    const top = (TOPS[this.id.replace('thing-', '')] ?? 0) - window.scrollY;
    return box(top, top + 200);
  });
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3100);
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(812);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.scrollY = 0;
  window.history.replaceState(null, '', '/');
});

const page = (sections: readonly { id: Id; title: string }[], first: Id = 'overview') => (
  <div>
    <header />
    <div data-slot="page-body">
      <div data-testid="around">
        <SectionPills label="Sections" sections={sections} first={first} />
        {sections.map((s) => (
          <div key={s.id} id={`thing-${s.id}`} />
        ))}
      </div>
    </div>
  </div>
);

const marked = () =>
  screen
    .getAllByRole('link')
    .filter((a) => a.getAttribute('aria-current') === 'location')
    .map((a) => a.textContent);
const scrollTo = (y: number) =>
  act(() => {
    window.scrollY = y;
    window.dispatchEvent(new Event('scroll'));
  });
const byHand = (y: number) => {
  window.dispatchEvent(new Event('touchmove'));
  scrollTo(y);
};

describe('SectionPills', () => {
  it("takes the top bar's height, and follows it when the name wraps or not", () => {
    render(page(ALL));
    const around = screen.getByTestId('around');
    expect(around.style.getPropertyValue('--page-bar')).toBe('69px');
    bar = 56;
    act(() => resized());
    expect(around.style.getPropertyValue('--page-bar')).toBe('56px');
  });

  it('marks the section on screen while scrolling, one at a time', async () => {
    render(page(ALL));
    expect(marked()).toEqual(['Details']);
    byHand(1200);
    await waitFor(() => expect(marked()).toEqual(['Paperwork']));
    byHand(700);
    await waitFor(() => expect(marked()).toEqual(['Details']));
    // The end of the page: History is too short to reach the pills.
    byHand(3100 - 812);
    await waitFor(() => expect(marked()).toEqual(['History']));
  });

  it('keeps the tapped one marked when its section is too short to reach the top', async () => {
    render(page(ALL));
    act(() => screen.getByRole('link', { name: 'Links' }).click());
    expect(marked()).toEqual(['Links']);
    // The jump the tap makes stops at the end of the page.
    scrollTo(3100 - 812);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(marked()).toEqual(['Links']);
    // From here on it follows the scrolling again.
    byHand(700);
    await waitFor(() => expect(marked()).toEqual(['Details']));
  });

  it('keeps the tapped one marked in Try Kept too, where the route is in the hash', async () => {
    window.history.replaceState(null, '', '/try/kept/app/#/t/abc');
    render(page(ALL));
    const links = screen.getByRole('link', { name: 'Links' });
    expect(links).toHaveAttribute('href', '/try/kept/app/#/t/abc#thing-links');
    const moved = new Promise((r) => window.addEventListener('hashchange', r, { once: true }));
    act(() => links.click());
    await act(() => moved);
    scrollTo(3100 - 812);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(window.location.hash).toBe('#/t/abc#thing-links');
    expect(marked()).toEqual(['Links']);
  });

  it('Back after a tap marks the section on screen again', async () => {
    render(page(ALL));
    act(() => screen.getByRole('link', { name: 'History' }).click());
    scrollTo(3100 - 812);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(marked()).toEqual(['History']);
    // The browser goes back to the address without the section, and to the top: no touch, no key.
    window.history.replaceState(null, '', '/');
    act(() => void window.dispatchEvent(new Event('hashchange')));
    scrollTo(0);
    await waitFor(() => expect(marked()).toEqual(['Details']));
  });

  it('follows a scroll that sends no touch or key, once the jump of a tap is over', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    render(page(ALL));
    act(() => screen.getByRole('link', { name: 'Links' }).click());
    scrollTo(3100 - 812);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    now.mockReturnValue(3000);
    // Something above grew: the page scrolled along, and the section is where it was.
    TOPS.links = 2500;
    scrollTo(3200 - 812);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(marked()).toEqual(['Links']);
    // The status bar, or a screen reader's own scrolling.
    scrollTo(0);
    await waitFor(() => expect(marked()).toEqual(['Details']));
  });

  it('keeps the tapped one marked when a busy phone jumps late', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    render(page(ALL));
    act(() => screen.getByRole('link', { name: 'Links' }).click());
    now.mockReturnValue(3000);
    scrollTo(3100 - 812);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(marked()).toEqual(['Links']);
    scrollTo(0);
    await waitFor(() => expect(marked()).toEqual(['Details']));
  });

  it('brings the marked pill into view in its row', () => {
    render(page(ALL));
    const row = screen.getByRole('navigation', { name: 'Sections' });
    expect(row.scrollLeft).toBe(0);
    act(() => screen.getByRole('link', { name: 'History' }).click());
    // 460 is the pill's end, 375 the row's, 14 the space at its edge.
    expect(row.scrollLeft).toBe(460 - 375 + 14);
  });

  it("the next thing hasn't the marked section: its first one is marked", () => {
    const { rerender } = render(page(ALL));
    act(() => screen.getByRole('link', { name: 'Paperwork' }).click());
    rerender(page([ALL[0], ALL[3]]));
    expect(marked()).toEqual(['Details']);
  });

  describe('opened at an address that names a section (#864)', () => {
    const into = vi.fn();
    beforeEach(() => {
      into.mockReset();
      Element.prototype.scrollIntoView = function (this: Element) {
        into(this.id);
      };
    });
    const open = (hash: string) => {
      window.history.replaceState(null, '', `/t/K7D2QX${hash}`);
      render(page(ALL));
    };

    it('goes to it once the thing is here, and marks it', () => {
      open('#thing-history');
      expect(into).toHaveBeenCalledExactlyOnceWith('thing-history');
      expect(marked()).toEqual(['History']);
    });

    it('finds it after the route in Try Kept too', () => {
      open('#/t/K7D2QX#thing-links');
      expect(into).toHaveBeenCalledExactlyOnceWith('thing-links');
    });

    it('goes to it again while the page grows, until a hand moves the page', () => {
      open('#thing-history');
      act(() => resized());
      expect(into).toHaveBeenCalledTimes(2);
      byHand(300);
      act(() => resized());
      expect(into).toHaveBeenCalledTimes(2);
    });

    it('leaves it to the person who presses a button, which keeps the press to itself', () => {
      open('#thing-history');
      const button = document.createElement('button');
      button.addEventListener('pointerdown', (e) => e.stopPropagation());
      document.body.append(button);
      button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      button.remove();
      act(() => resized());
      expect(into).toHaveBeenCalledOnce();
    });

    it('waits for a section that comes later than the page, until a hand moves the page', () => {
      const late = (by: 'itself' | 'hand') => {
        window.history.replaceState(null, '', '/t/K7D2QX#thing-history');
        const { rerender } = render(page(ALL.slice(0, 3)));
        expect(into).not.toHaveBeenCalled();
        if (by === 'hand') byHand(300);
        rerender(page(ALL));
        act(() => resized());
      };
      late('itself');
      expect(into).toHaveBeenCalledExactlyOnceWith('thing-history');
      expect(marked()).toEqual(['History']);
      cleanup();
      into.mockReset();
      late('hand');
      expect(into).not.toHaveBeenCalled();
    });

    it('leaves the page where it is without one, or with one the thing does not have', () => {
      open('');
      cleanup();
      open('#thing-fuel');
      expect(into).not.toHaveBeenCalled();
      expect(marked()).toEqual(['Details']);
    });
  });
});
