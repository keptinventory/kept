/**
 * What's new in Kept: after the app updates to a new version, what changed, once per version per
 * person, and from Help any time.
 *
 * - **This file is the host**, in the app shell on every start: the version, the person's hints,
 *   when to open and what to record. The card itself (whats-new-card.tsx) loads only once it
 *   opens; it is precached, so it opens offline too.
 * - **The release** is this build's: its version (KEPT_VERSION) and its Highlights from
 *   CHANGELOG.md, read at build time (whats-new-plugin.ts: `virtual:kept-whats-new` for the host,
 *   `virtual:kept-whats-new/card` for the card), so its words work offline. Every release with its
 *   own changelog section has a card; a development build, or an image built before its section
 *   was written, has none.
 * - **The version up top:** "Updated to" and the version as a large figure, then "from" the
 *   version the person last saw: the highest earlier version among their `whats_new.<version>`
 *   hints (highlights.ts `previousVersion`). Unknown (no such row): no "from".
 * - **An overview first:** the highlights as cards on one screen (a picture or the area's icon, a
 *   bold title, one line), the full notes link, and Got it. A card opens its slide.
 * - **One highlight per slide:** a picture or a short clip, a bold title and one plain line. Next
 *   and Back, a dot per slide ("Slide 2 of 7"), the arrow keys and a swipe move between them in the
 *   reading direction (in Arabic the next slide comes from the left); All highlights goes back to
 *   the overview, and the last slide's Got it puts the card away. A sheet on a phone, a dialog from
 *   768 px (places/sheet.tsx).
 * - **Fixes only:** a release without Highlights says "Fixes and small improvements", with the notes.
 * - **What the person missed:** the releases between the one they came from and this one, folded
 *   under it ("Also since 1.14.6: 1.14.7, 1.14.8"), each with its highlights as short rows (icons,
 *   never their media) and its notes. The build carries the last few releases' words (the plugin's
 *   `earlier`); someone from before those gets a line to the releases page.
 * - **Never on a rollback:** a build older than a version the person already saw (a newer
 *   `whats_new.<version>` hint) opens nothing and records nothing.
 * - **Media** are files beside the app (public/whats-new/<version>/, scripts/record-whats-new.mjs),
 *   requested only once the card opens (the overview's pictures and posters; a clip only once its
 *   slide is opened) and never precached. A clip plays muted, looped and inline while its slide is
 *   shown and the tab is visible, with Pause; with reduced motion it shows its still poster and
 *   starts only on Play. No media, a file that won't load, or no connection: the app's icon for
 *   that area, never an empty box.
 * - **Seen, per person:** the person's `whats_new.<version>` hint on the server (D138, the store
 *   the tour and the HTTP strip use), so a card dismissed on the phone doesn't come back on the
 *   laptop. The server takes only its own version's key (home/service.ts).
 * - **Never on a new account:** a person with no hint rows at all (no earlier version's card, no
 *   tour chapter, checklist or HTTP-strip record) gets this version recorded and nothing shown.
 *   Anyone with a row used Kept before, so they get this version's card once, including people
 *   from before What's new existed. Their hints are already in the cache: no extra request.
 * - **Never in the way:** not over Capture or Scan (it waits until the person leaves), not while
 *   the tour or a hint holds the screen (use-hint.ts's slot), and not until the hints are known.
 * - **Got it** (or Escape, or ×) records it. The highlights are English, as released; the card's
 *   own words are translated, and in another language it says the notes are in English.
 */

import release from 'virtual:kept-whats-new';
import { whatsNewKey } from '@kept/shared';
import { useRouterState } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import { hintSlot, useHints, useMarkHint } from '@/components/hints/use-hint';
import { cardOf, newerSeen, previousVersion } from '@/whats-new/highlights';

/** The card, loaded once it opens (its own chunk, precached: it opens offline too). */
const WhatsNewCard = lazy(() => import('@/components/whats-new-card'));

/** This build's card, when it has one: its version, and whether it is fixes only (Help says so). */
export const WHATS_NEW = cardOf(release);

const SLOT = 'whats_new';
/** The version this build is (KEPT_VERSION). */
const version = release.version;

/** Capture and Scan (a scan session too) are full screens with a camera: no card over them. */
const busyRoute = (path: string) => /^\/(capture|scan)(?:[/-]|$)/.test(path);

// ----- open from anywhere (Help) --------------------------------------------------------------

let isOpen = false;
const listeners = new Set<() => void>();
const set = (v: boolean) => {
  if (isOpen === v) return;
  isOpen = v;
  for (const l of listeners) l();
};

export const whatsNew = {
  open: () => set(true),
  close: () => set(false),
  isOpen: () => isOpen,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** Tests: closed, as on a fresh start. */
  reset: () => set(false),
};

/**
 * In the app shell: records the version on a first run, opens the card once after an update,
 * and shows it whenever Help asks.
 */
export function WhatsNewHost() {
  const hints = useHints(false);
  const mark = useMarkHint();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const holder = useSyncExternalStore(hintSlot.subscribe, hintSlot.get, hintSlot.get);
  const open = useSyncExternalStore(whatsNew.subscribe, whatsNew.isOpen, whatsNew.isOpen);
  const list = hints.isSuccess ? hints.data.hints : null;
  // The version this person used before this one, from their earlier cards' rows.
  const from = list
    ? previousVersion(
        list.map((h) => h.key),
        version,
      )
    : null;

  useEffect(() => {
    // A development build, or one without its own changelog section: nothing shown or recorded.
    if (!list || !WHATS_NEW) return;
    const key = whatsNewKey(version);
    if (list.some((h) => h.key === key)) return;
    // Older than a version this person already saw (a rollback): no card, nothing recorded.
    if (
      newerSeen(
        list.map((h) => h.key),
        version,
      )
    )
      return;
    // Used Kept before: any hint row at all (an earlier version's card, a tour chapter, the
    // checklist, the HTTP strip…). A brand-new account has none when the app first reads them.
    if (list.length === 0) {
      // A first run: record it, show nothing.
      void mark(key, { dismissed: true });
      return;
    }
    if (open || busyRoute(path) || holder !== null) return;
    if (!hintSlot.claim(SLOT)) return;
    whatsNew.open();
  }, [list, mark, open, path, holder]);

  // Closed: recorded (again, from Help: the server keeps it once), and the screen is free.
  const close = () => {
    whatsNew.close();
    hintSlot.release(SLOT);
    void mark(whatsNewKey(version), { dismissed: true });
  };

  // Mounted while open only: each opening starts on the overview, and nothing of the card (its
  // code or its media) is requested before it.
  if (!WHATS_NEW || !open) return null;
  return (
    <Suspense fallback={null}>
      <WhatsNewCard version={WHATS_NEW.version} from={from} onClose={close} />
    </Suspense>
  );
}
