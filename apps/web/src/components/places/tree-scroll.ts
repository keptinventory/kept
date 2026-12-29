/**
 * #574: the places panel beside the page keeps its place from page to page. Each page draws its
 * own Page and panel, so a click in the tree (a place, the next box) mounts a new panel at the top
 * of its scroll box. So:
 *
 * - Its scroll is kept per location in sessionStorage as it moves, and a new panel starts there,
 *   before the first paint: the rows don't jump, and the row you clicked stays under the pointer.
 *   A reload in the same tab keeps it too; a new tab starts at the top.
 * - Then the page's own row is brought into view if it isn't (arriving from search, a link or a
 *   scanned label), only as far as it takes, under the panel's sticky heading.
 * - Keyboard focus follows: when it was in the tree as the old panel went, the new panel puts it
 *   on the page's row, so Tab and the arrow keys carry on from there. A mouse click shows no ring
 *   for it (a focus not from the keyboard).
 *
 * Folded to its rail (#427) the box is hidden and has no height: nothing is read or kept then,
 * or a folded tree would keep 0 for the next page. Unfolding puts the scroll back.
 *
 * The router's own scroll restoration isn't used: it keeps a scroll per history entry, and the
 * panel wants one per location whatever the page. The panel finds its scroll box by PageAside's
 * `data-place-tree-scroll`; in the page (phones, narrower windows) there is none and this does
 * nothing.
 */
import { type RefObject, useLayoutEffect, useState } from 'react';
import { useMediaQuery } from '@/lib/media';
import { usePrefs } from '@/lib/prefs';

const KEY = 'kept.placeTreeScroll.';
/** How long a panel that went away with focus in it hands that focus to the next one. */
const FOCUS_HANDOVER_MS = 5000;
/** When the last panel went away with focus inside it; 0 when it didn't. */
let focusLeftAt = 0;

function savedTop(locationId: string): number | null {
  try {
    const raw = sessionStorage.getItem(KEY + locationId);
    return raw !== null && /^\d{1,7}$/.test(raw) ? Number(raw) : null;
  } catch {
    return null;
  }
}

function saveTop(locationId: string, top: number): void {
  try {
    sessionStorage.setItem(KEY + locationId, String(Math.max(0, Math.round(top))));
  } catch {
    // Storage blocked: the panel starts at the top, as before.
  }
}

const boxOf = (el: HTMLElement | null) =>
  el?.closest<HTMLElement>('[data-place-tree-scroll]') ?? null;

/** Drawn: not hidden with the tree folded to its rail. */
const shown = (box: HTMLElement) => box.clientHeight > 0;

/** The page's own row among the places and boxes (not the location's heading, always in view). */
const rowOf = (nav: HTMLElement) => nav.querySelector<HTMLElement>('ul a[aria-current="page"]');

/**
 * The scroll that shows `row` whole in `box`, below the sticky heading (the box's scroll padding),
 * moving it as little as it takes; null when it already shows.
 */
export function scrollToShow(box: HTMLElement, row: HTMLElement): number | null {
  const pad = Number.parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
  const r = row.getBoundingClientRect();
  const top = r.top - box.getBoundingClientRect().top + box.scrollTop;
  const bottom = top + r.height;
  if (top < box.scrollTop + pad) return Math.max(0, top - pad);
  if (bottom > box.scrollTop + box.clientHeight)
    return Math.max(0, Math.min(top - pad, bottom - box.clientHeight));
  return null;
}

/** Scroll `box` as little as it takes to show the page's row, and keep that. */
function showRow(el: HTMLElement, box: HTMLElement, locationId: string): void {
  const row = rowOf(el);
  const top = row ? scrollToShow(box, row) : null;
  if (top === null) return;
  box.scrollTop = top;
  saveTop(locationId, top);
}

/**
 * For PlacesPanel: keeps the scroll, shows the page's row, hands focus on, and says whether the
 * tree is taller than its box (`tall`), with `toTop` to go back up.
 */
export function useTreeScroll(
  nav: RefObject<HTMLElement | null>,
  locationId: string,
  currentId: string | undefined,
) {
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [tall, setTall] = useState(false);
  const { placeTreeCollapsed: folded } = usePrefs();

  // Arriving: keep the scroll as it moves, and focus back in the tree if it was there as the last
  // panel went and nothing else has taken it since.
  useLayoutEffect(() => {
    const el = nav.current;
    const box = boxOf(el);
    if (!el || !box) return;
    const onScroll = () => {
      if (shown(box)) saveTop(locationId, box.scrollTop);
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    const free = document.activeElement === null || document.activeElement === document.body;
    if (focusLeftAt > 0 && Date.now() - focusLeftAt < FOCUS_HANDOVER_MS && free) {
      const to = el.querySelector<HTMLElement>('a[aria-current="page"]');
      to?.focus({ preventScroll: true });
    }
    focusLeftAt = 0;
    return () => {
      box.removeEventListener('scroll', onScroll);
      // Read while the panel is still in the document: a layout effect's cleanup runs first.
      focusLeftAt = el.contains(document.activeElement) ? Date.now() : 0;
    };
  }, [nav, locationId]);

  // Arriving, and unfolding: where the last panel was, then the page's row if that left it out.
  useLayoutEffect(() => {
    const el = nav.current;
    const box = boxOf(el);
    if (!el || !box || folded || !shown(box)) return;
    const top = savedTop(locationId);
    if (top !== null) box.scrollTop = top;
    showRow(el, box, locationId);
  }, [nav, locationId, folded]);

  // The page changed under a panel that stays: its row in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: currentId moves the marked row
  useLayoutEffect(() => {
    const el = nav.current;
    const box = boxOf(el);
    if (!el || !box || !shown(box)) return;
    showRow(el, box, locationId);
  }, [nav, locationId, currentId]);

  // Taller than its box: only then is there a way back to the top.
  useLayoutEffect(() => {
    const el = nav.current;
    const box = boxOf(el);
    if (!el || !box) return;
    const measure = () => setTall(box.scrollHeight > box.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(el);
    return () => observer.disconnect();
  }, [nav]);

  /** Back to the top, focus on the location's heading; at once with reduced motion. */
  const toTop = () => {
    const el = nav.current;
    const box = boxOf(el);
    if (!el || !box) return;
    el.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
    const behavior: ScrollBehavior = still ? 'auto' : 'smooth';
    if (typeof box.scrollTo === 'function') box.scrollTo({ top: 0, behavior });
    else box.scrollTop = 0;
  };

  return { tall, toTop };
}
