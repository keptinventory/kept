/**
 * The row of section pills on a phone's thing page. It stays right under the page's top bar,
 * whatever that measures (a name on two lines makes it taller), and marks the section on screen:
 * after a tap, Back and while scrolling, brought into view when the row is wider than the screen
 * (#822).
 *
 * An address that names a section (a link to it, or the page loaded again after a tap) opens there
 * (#864). The browser and the router look for the section before the thing is here, so the row goes
 * to it, and again while what is above it still loads and grows.
 *
 * It sets `--page-bar`, the top bar's height, on the element around it and the sections, so a
 * section that is jumped to stops under both.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { hashHref } from '@/lib/base-path';
import { cn } from '@/lib/utils';

/** How far under the pills a section's top may be and still count as the one on screen. */
const REACH = 24;
/**
 * How long after a tap the page may still be on its way to the section, in ms. The first scroll is
 * the tap's own however late it comes: a busy phone can take longer.
 */
const JUMP = 400;
/** What says that a person moves the page now. */
const BY_HAND = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;

/** How long the page may still be loading above the section it was opened at, in ms. */
const SETTLING = 5000;

/** The section the address names. In Try Kept the route comes before it: `#/t/1#thing-history`. */
export const sectionInAddress = <T extends string>(ids: readonly T[]): T | undefined =>
  ids.find((id) => window.location.hash.endsWith(`#thing-${id}`));

const topOf = (id: string) => document.getElementById(`thing-${id}`)?.getBoundingClientRect().top;

export function SectionPills<T extends string>({
  label,
  sections,
  first,
  opening,
}: {
  label: string;
  sections: readonly { id: T; title: string }[];
  /** The one marked before anything scrolls. */
  first: T;
  /** False once the page has opened and the pills come back, as when a phone is turned upright:
   * the page stays where the reader was. */
  opening?: RefObject<boolean>;
}) {
  const nav = useRef<HTMLElement>(null);
  const [marked, setCurrent] = useState<T>(first);
  // A tap's mark holds while its section stays where the tap put it: the last sections are too short
  // to reach the top. Not every scroll sends a touch or a key: Back doesn't, nor does a screen reader.
  const held = useRef<{ id: T; at: number; top: number | undefined; jumped: boolean } | null>(null);
  const ids = sections.map((s) => s.id).join(' ');
  // The next thing may not have the section marked on the last one.
  const current = sections.some((s) => s.id === marked) ? marked : first;

  useEffect(() => {
    const around = nav.current?.parentElement;
    const bar = nav.current?.closest('[data-slot="page-body"]')?.previousElementSibling;
    if (!around || !bar) return;
    const measure = () => {
      const height = Math.floor(bar.getBoundingClientRect().height);
      if (height > 0) around.style.setProperty('--page-bar', `${height}px`);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const row = nav.current;
      if (!row) return;
      const tap = held.current;
      if (tap) {
        const top = topOf(tap.id);
        if (!tap.jumped || performance.now() - tap.at < JUMP) tap.top = top;
        tap.jumped = true;
        if (top === undefined || Math.abs(top - (tap.top ?? top)) <= REACH) return;
        held.current = null;
      }
      const line = row.getBoundingClientRect().bottom + REACH;
      const all = ids.split(' ') as T[];
      let on = all[0];
      for (const id of all) {
        const top = topOf(id);
        if (top !== undefined && top <= line) on = id;
      }
      const page = document.documentElement;
      const end = page.scrollHeight - page.clientHeight;
      if (window.scrollY > 0 && window.scrollY >= end - 1) on = all.at(-1);
      if (on) setCurrent(on);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(read);
    };
    const release = () => {
      held.current = null;
    };
    // The tap's own address (in Try Kept with the route before it), or another one: Back and Forward.
    const onHash = () => {
      if (held.current && window.location.hash.endsWith(`#thing-${held.current.id}`)) return;
      release();
      onScroll();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('hashchange', onHash);
    for (const type of BY_HAND) window.addEventListener(type, release, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('hashchange', onHash);
      for (const type of BY_HAND) window.removeEventListener(type, release);
    };
  }, [ids]);

  // Once, as the thing's page opens: a later tap or Back is the browser's own. The section may come
  // a little later than the page: a vehicle of the household's own type shows its Fuel by then.
  const here = useRef(ids);
  useLayoutEffect(() => {
    here.current = ids;
  }, [ids]);
  useEffect(() => {
    const body = nav.current?.closest('[data-slot="page-body"]');
    const { current: opens } = opening ?? { current: true };
    if (!body || !window.location.hash || !opens) return;
    const go = () => {
      const id = sectionInAddress(here.current.split(' ') as T[]);
      if (!id) return;
      held.current = { id, at: performance.now(), top: topOf(id), jumped: false };
      setCurrent(id);
      document.getElementById(`thing-${id}`)?.scrollIntoView?.({ block: 'start' });
    };
    go();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(go);
    observer.observe(body);
    const stop = () => {
      clearTimeout(settled);
      observer.disconnect();
      for (const type of BY_HAND) window.removeEventListener(type, stop, { capture: true });
      window.removeEventListener('hashchange', stop);
    };
    const settled = setTimeout(stop, SETTLING);
    // On the way down: a button of React Aria's lets no press come up to the window.
    for (const type of BY_HAND)
      window.addEventListener(type, stop, { capture: true, passive: true });
    window.addEventListener('hashchange', stop);
    return stop;
  }, [opening]);

  // Only the row moves, never the page: scrollIntoView could move both.
  useEffect(() => {
    const row = nav.current;
    const pill = row?.querySelector(`[data-section="${current}"]`);
    if (!row || !pill) return;
    const box = row.getBoundingClientRect();
    const at = pill.getBoundingClientRect();
    const edge = 14;
    if (at.left < box.left + edge) row.scrollLeft += at.left - box.left - edge;
    else if (at.right > box.right - edge) row.scrollLeft += at.right - box.right + edge;
  }, [current]);

  return (
    <nav
      ref={nav}
      aria-label={label}
      data-tour="thing-tabs"
      // One row that scrolls sideways: wrapped, History sat alone on a second row.
      className="sticky top-[var(--page-bar,3.5rem)] z-10 -mx-3.5 flex gap-1.5 overflow-x-auto overscroll-x-contain bg-paper px-3.5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {sections.map(({ id, title }) => (
        <a
          key={id}
          href={hashHref(`thing-${id}`)}
          data-section={id}
          aria-current={id === current ? 'location' : undefined}
          onClick={() => {
            held.current = { id, at: performance.now(), top: topOf(id), jumped: false };
            setCurrent(id);
          }}
          className={cn(
            'inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-ink-2 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-info',
            id === current && 'border-ink text-ink',
          )}
        >
          {title}
        </a>
      ))}
    </nav>
  );
}
