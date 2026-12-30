/**
 * Asks before a navigation takes the person away from what would be lost: unsaved changes, an
 * upload on its way.
 *
 * A link waits where it is while the question is asked. Back and Forward don't: the browser has
 * already moved when the router hears of it, so the address is the other page's. The question's
 * window adds an entry to the history (ui/close-on-back.tsx), and one added from there replaces
 * the entries ahead of it, the page being left among them: "Stay" had nothing to go back to, and
 * what it was asked about was gone (#860). So such a move is refused at once, the router goes back
 * to the page, and the question is asked there. "Leave" then goes: back the same way, or, since the
 * question's entry has replaced the ones ahead, to the page that Forward led to.
 */
import { useBlocker, useRouter } from '@tanstack/react-router';

/** Where a navigation starts and ends, as the router's blocker sees it. */
export type Place = { pathname: string; search: unknown };

/** Going back to the page takes a moment. One that hasn't landed by then is asked about anyway. */
const LANDING_MS = 500;
/** Resolves with the next move through the history: not the one being handled as this is called. */
const nextMove = () =>
  new Promise<void>((resolve) => {
    const done = () => {
      window.removeEventListener('popstate', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, LANDING_MS);
    window.addEventListener('popstate', done);
  });

/** The router's count of the pages behind an entry. */
const indexOf = (state: unknown): number =>
  (state as { __TSR_index?: number } | null)?.__TSR_index ?? 0;

export function useAskBeforeLeaving({
  hasUnsaved,
  leaves,
  ask,
}: {
  /** Whether anything would be lost now. */
  hasUnsaved: () => boolean;
  /** Whether a navigation leaves what would be lost: a window's own step back doesn't. */
  leaves: (current: Place, next: Place) => boolean;
  /** Asks: true is "Leave". */
  ask: () => Promise<boolean>;
}) {
  const { history, navigate } = useRouter();
  useBlocker({
    shouldBlockFn: async ({ current, next, action }) => {
      if (!hasUnsaved() || !leaves(current, next)) return false;
      const steps = indexOf(window.history.state) - indexOf(history.location.state);
      if (action === 'PUSH' || action === 'REPLACE' || steps === 0) return !(await ask());
      void nextMove()
        .then(ask)
        .then((leave) => {
          if (!leave) return;
          if (steps < 0) history.go(steps, { ignoreBlocker: true });
          else
            void navigate({ to: next.pathname, search: next.search as never, ignoreBlocker: true });
        });
      return true;
    },
    enableBeforeUnload: hasUnsaved,
  });
}
