/**
 * Back closes the top sheet first, then goes back in history ("Back"): Android's back
 * gesture and the browser's Back button. Rendered inside a React Aria modal (the sheets, dialogs
 * and the ⌘K palette), where the modal's overlay state is in context.
 *
 * While the modal is open it holds one history entry of its own: the same address, with its depth
 * in `history.state`. Back pops that entry and this closes the modal, the topmost first when
 * sheets are stacked. Closed any other way (Escape, Done, a tap outside), the modal takes its
 * entry back off, unless the page has navigated since, so Back never needs pressing twice.
 *
 * A menu that is still leaving while the sheet it opened comes up has that sheet's entry above its
 * own, so it can't take its own off. The sheet does, when it closes: otherwise the menu's entry
 * would cost a press of Back that does nothing (#821). Only then: an entry left under a page the
 * modal led to stays, or Forward could never get past it to that page.
 *
 * The entry keeps the router's own state (TanStack's index and key), so the router reads the pop
 * as a move to the same location and changes nothing. (UI audit 2026-09-29.)
 *
 * Except where the address names a section (`#thing-history`, a tapped pill): on a move to the same
 * address the router scrolls to it, and so does Chromium on the way back, so the page jumped there
 * as a window opened and again as it closed (#828). While a modal is open, the entries under it say
 * not to, to both.
 *
 * Not while the page is leaving: a history traversal started during a full-page load cancels that
 * load (net::ERR_ABORTED: an e2e `page.goto('/scan')` right after a sheet closed, ~1 run in 5, the
 * traversal's timestamp matching the aborted document's). Chromium fires `beforeunload` for a
 * browser-started load and for `location.href = …` alike, so for LEAVING_MS after it the entry is
 * left: the next document replaces the page anyway.
 */
import { useContext, useEffect, useRef } from 'react';
import { OverlayTriggerStateContext } from 'react-aria-components';

const KEY = 'keptSheet';
/** Which modal an entry belongs to: unique in this document, and unlike any a past one left. */
const ID_KEY = 'keptSheetId';
/** The router's own key: `false` on an entry keeps it from scrolling to the address's section. */
const HASH_KEY = '__hashScrollIntoViewOptions';
const DOC = Math.random().toString(36).slice(2, 10);
let serial = 0;

/** How long after `beforeunload` the page counts as leaving. */
const LEAVING_MS = 2000;
let leavingAt = Number.NEGATIVE_INFINITY;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    leavingAt = performance.now();
  });
}

const depthOf = (state: unknown): number => {
  const d = (state as Record<string, unknown> | null)?.[KEY];
  return typeof d === 'number' ? d : 0;
};
const idOf = (state: unknown): unknown => (state as Record<string, unknown> | null)?.[ID_KEY];

/** Change the top entry's state, or add an entry, without the router's notice: it patches the
 * instance only. Told of an entry, it would show the page again and scroll it to the top, behind
 * the window that has just opened (#863). */
const setState = (state: unknown) => History.prototype.replaceState.call(window.history, state, '');
const addEntry = (state: unknown) => History.prototype.pushState.call(window.history, state, '');

/** Whether the address names a section. Try Kept's route is in the hash too: `#/t/1#thing-history`. */
function atSection() {
  const { hash } = window.location;
  return hash.startsWith('#/') ? hash.includes('#', 1) : hash !== '';
}
/** The entry a modal opens on, the page's own or another modal's: back on it, nothing scrolls. */
function holdScroll() {
  if (!atSection()) return;
  window.history.scrollRestoration = 'manual';
  if (depthOf(window.history.state) > 0) return;
  // A plain link to a section leaves no state. The router counts later pages from this index.
  setState({ ...(window.history.state ?? { __TSR_index: 0 }), [HASH_KEY]: false });
}
/** The entry on top scrolls again, and so will a page opened from it. */
function autoScroll() {
  if (window.history.scrollRestoration === 'auto') return;
  const id = idOf(window.history.state);
  // Chromium scrolls after `popstate`, by the setting it finds then.
  setTimeout(() => {
    if (idOf(window.history.state) === id) window.history.scrollRestoration = 'auto';
  }, 0);
}
/** Whether the page's own entry is on top, still told not to scroll. */
const held = () =>
  window.history.state?.[HASH_KEY] === false && depthOf(window.history.state) === 0;
/** The page's own entry is on top again, and the router has read it: a later visit may scroll. */
function letScroll(set = setState) {
  if (!held()) return;
  const { [HASH_KEY]: _, ...state } = window.history.state;
  set(state);
}
if (typeof window !== 'undefined') {
  // Back from a page the modal led to, so no modal has let go of the entry by the next task: the
  // router is told, and scrolls to the section as on any other visit.
  window.addEventListener('popstate', () => {
    autoScroll();
    if (held()) setTimeout(() => letScroll((state) => window.history.replaceState(state, '')), 0);
  });
}

/** The entries whose modal has closed. */
const closed = new Set<unknown>();

/** After a modal's entry came off: the entries right under it whose modals have closed go too. */
function takeOffClosed(href: string) {
  letScroll();
  // One step at a time: a second one, for the same entry, would leave the page.
  if (goingBack) return;
  if (!closed.has(idOf(window.history.state)) || window.location.href !== href) return;
  if (performance.now() - leavingAt < LEAVING_MS) return;
  goBack(href);
}
/** A step back that hasn't landed by then was cancelled, and nothing waits for it any longer. */
const LANDING_MS = 500;
/** The step back over a closed modal's entry, until it lands. */
let goingBack: Promise<void> | null = null;
function goBack(href: string) {
  const step = new Promise<void>((landed) => {
    const done = () => {
      if (goingBack === step) goingBack = null;
      landed();
    };
    setTimeout(done, LANDING_MS);
    window.addEventListener(
      'popstate',
      () => {
        done();
        takeOffClosed(href);
      },
      { once: true },
    );
  });
  goingBack = step;
  window.history.back();
}

/**
 * For what follows a modal that has just closed: resolves once its entry is off. A page or another
 * modal opened while the step back is on its way would be left again as the step lands (#827).
 * Called as the modal goes, after its CloseOnBack: that one's timer runs before this one's.
 */
export async function entriesOff(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
  while (goingBack) await goingBack;
}

export function CloseOnBack() {
  const overlay = useContext(OverlayTriggerStateContext);
  const close = useRef(overlay?.close);
  close.current = overlay?.close;
  const present = !!overlay;

  useEffect(() => {
    if (!present) return;
    // One above the entry it opens on: the next modal up when stacked. Read from the history, not
    // counted: a modal still leaving (its exit animation) while the next one opens, or an entry a
    // reload kept, would otherwise put two modals at one depth.
    const mine = depthOf(window.history.state) + 1;
    const id = `${DOC}:${++serial}`;
    const href = window.location.href;
    holdScroll();
    addEntry({ ...(window.history.state ?? {}), [KEY]: mine, [ID_KEY]: id });
    // A new entry takes this over from the last one, and so would a page the modal leads to.
    window.history.scrollRestoration = 'auto';
    let popped = false;
    const onPop = (e: PopStateEvent) => {
      if (popped || depthOf(e.state) >= mine) return;
      popped = true;
      close.current?.();
      takeOffClosed(href);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (popped) return;
      closed.add(id);
      // After the router has written any navigation the closing started (it writes on a
      // microtask): only this modal's own entry, at the same address, is taken back off. By id,
      // not depth: the next modal may have pushed its entry at the same depth meanwhile, and
      // popping that one would close it as it opens.
      setTimeout(async () => {
        // A step on its way takes this entry off too as it lands, or is already taking it off.
        while (goingBack) await goingBack;
        if (performance.now() - leavingAt < LEAVING_MS) return;
        if (idOf(window.history.state) === id && window.location.href === href) goBack(href);
      }, 0);
    };
  }, [present]);

  return null;
}
