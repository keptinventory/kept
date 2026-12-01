/**
 * What's new in Kept: after the app updates to a new version, what changed, once per version per
 * person, and from Help any time.
 *
 * - **The release** is this build's: its version (KEPT_VERSION) and its Highlights from
 *   CHANGELOG.md, read at build time (`virtual:kept-whats-new`, whats-new-plugin.ts), so its words
 *   work offline. Every release has a card; a development build has none.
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
 *   `earlier`).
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
import { Trans, useLingui } from '@lingui/react/macro';
import { useRouterState } from '@tanstack/react-router';
import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { hintSlot, useHints, useMarkHint } from '@/components/hints/use-hint';
import {
  ArchiveIcon,
  AssistantIcon,
  BoxIcon,
  CameraIcon,
  CarIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronEndIcon,
  ChevronStartIcon,
  DocumentIcon,
  GearIcon,
  GraphIcon,
  HandoffIcon,
  HelpIcon,
  HomeIcon,
  InboxIcon,
  MapIcon,
  PauseIcon,
  PlayIcon,
  QrIcon,
  ScheduleIcon,
  SearchIcon,
  StarIcon,
  TagIcon,
  TruckIcon,
} from '@/components/icons';
import { Sheet } from '@/components/places/sheet';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/lib/format';
import { useMediaQuery } from '@/lib/media';
import { useOnline } from '@/lib/online';
import { directionOf, usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/utils';
import {
  type EarlierRelease,
  isReleaseVersion,
  missedSince,
  previousVersion,
  releaseNotesUrl,
  type Slide,
} from '@/whats-new/highlights';

type Release = { version: string; slides: readonly Slide[]; earlier: readonly EarlierRelease[] };

/** This build's release: every release has a card (its highlights, or fixes only). */
export const WHATS_NEW: Release | null = isReleaseVersion(release.version)
  ? { version: release.version, slides: release.slides, earlier: release.earlier ?? [] }
  : null;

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
    if (!list || !isReleaseVersion(version)) return;
    const key = whatsNewKey(version);
    if (list.some((h) => h.key === key)) return;
    // Used Kept before: any hint row at all (an earlier version's card, a tour chapter, the
    // checklist, the HTTP strip…). A brand-new account has none when the app first reads them.
    const before = list.length > 0;
    // A first run, or a build with no card (a development build): record it, show nothing.
    if (!before || !WHATS_NEW) {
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
    if (isReleaseVersion(version)) void mark(whatsNewKey(version), { dismissed: true });
  };

  if (!WHATS_NEW) return null;
  return <WhatsNewCard release={WHATS_NEW} from={from} isOpen={open} onClose={close} />;
}

function WhatsNewCard({
  release,
  from,
  isOpen,
  onClose,
}: {
  release: Release;
  from: string | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t`What's new in Kept`}
      wide
    >
      {/* Mounted while open only: each opening starts on the overview, and no media is
          requested before it. */}
      {({ close }) => <WhatsNewBody release={release} from={from} onDone={close} />}
    </Sheet>
  );
}

/** The overview, or one highlight's slide. */
function WhatsNewBody({
  release,
  from,
  onDone,
}: {
  release: Release;
  from: string | null;
  onDone: () => void;
}) {
  // null: the overview; a number: that highlight's slide.
  const [slide, setSlide] = useState<number | null>(null);
  // The card to put the focus back on when the overview comes back.
  const [back, setBack] = useState<number | null>(null);
  if (slide !== null)
    return (
      <Showcase
        version={release.version}
        slides={release.slides}
        first={slide}
        onOverview={(i) => {
          setBack(i);
          setSlide(null);
        }}
        onDone={onDone}
      />
    );
  return <Overview release={release} from={from} focus={back} onOpen={setSlide} onDone={onDone} />;
}

const notesLink =
  'inline-flex min-h-11 items-center text-small text-ink underline underline-offset-2 outline-none hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-info';

/**
 * The card's first screen: "Updated to" the version, where the person came from, the highlights as
 * cards (or fixes only), what they missed, the notes and Got it.
 */
function Overview({
  release,
  from,
  focus,
  onOpen,
  onDone,
}: {
  release: Release;
  from: string | null;
  focus: number | null;
  onOpen: (i: number) => void;
  onDone: () => void;
}) {
  const { t, i18n } = useLingui();
  const online = useOnline();
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const { version, slides } = release;
  const missed = missedSince(release.earlier, from);
  const english = i18n.locale === 'en';

  // Back from a slide: on the card it was opened from.
  useEffect(() => {
    if (focus !== null) cards.current[focus]?.focus();
  }, [focus]);

  return (
    <div className="-mt-2 grid min-w-0 gap-4">
      <div className="grid gap-1">
        {/* The version is digits and dots only: it reads left to right in Arabic too, and as a
            block it keeps the line's start (the right in Arabic). */}
        <p className="m-0 text-small text-ink-2">
          <Trans>
            Updated to{' '}
            <span
              data-version=""
              className="mt-0.5 block font-semibold [unicode-bidi:isolate] text-[40px] text-ink leading-none tracking-tight tabular-nums"
            >
              {version}
            </span>
          </Trans>
        </p>
        {from ? (
          <p className="m-0 text-small text-ink-2">
            <Trans>
              from <span className="ltr tabular-nums">{from}</span>
            </Trans>
          </p>
        ) : null}
      </div>
      {slides.length > 0 ? (
        <section aria-label={t`Highlights`} className="min-w-0">
          <ul className="m-0 grid list-none gap-2 p-0">
            {slides.map((slide, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a release's highlights never move
              <li key={i} className="min-w-0">
                <button
                  ref={(el) => {
                    cards.current[i] = el;
                  }}
                  type="button"
                  onClick={() => onOpen(i)}
                  className="grid w-full min-w-0 cursor-pointer grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl border border-line bg-surface p-2 text-start text-ink outline-none hover:bg-sunken focus-visible:outline-2 focus-visible:outline-info md:grid-cols-[7.5rem_minmax(0,1fr)_auto]"
                >
                  <Thumb slide={slide} online={online} />
                  <span className="grid min-w-0 gap-0.5">
                    <span
                      lang="en"
                      dir="ltr"
                      className="font-semibold text-[15px] text-ink leading-snug [overflow-wrap:anywhere]"
                    >
                      {slide.title}
                    </span>
                    {slide.line ? (
                      <span
                        lang="en"
                        dir="ltr"
                        className="text-[13px] text-ink-2 leading-snug [overflow-wrap:anywhere]"
                      >
                        {slide.line}
                      </span>
                    ) : null}
                  </span>
                  <ChevronEndIcon className="size-4 shrink-0 text-ink-2" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-sunken text-ink-2"
          >
            <CheckIcon className="size-5" />
          </span>
          <p className="m-0 font-semibold text-ink">
            <Trans>Fixes and small improvements</Trans>
          </p>
        </div>
      )}
      {from && missed.length > 0 ? <Missed from={from} missed={missed} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="grid min-w-0">
          <a href={releaseNotesUrl(version)} target="_blank" rel="noreferrer" className={notesLink}>
            <Trans>Full release notes</Trans>
          </a>
          {english ? null : (
            <p className="m-0 text-small text-ink-2">
              <Trans>The release notes are in English.</Trans>
            </p>
          )}
        </div>
        <Button className="min-h-11" onPress={onDone}>
          <Trans>Got it</Trans>
        </Button>
      </div>
    </div>
  );
}

/**
 * The releases the person missed, folded: "Also since 1.14.6: 1.14.7, 1.14.8". Open, each release
 * with its highlights as short rows (the area's icon, never its media) and its notes.
 */
function Missed({ from, missed }: { from: string; missed: readonly EarlierRelease[] }) {
  const f = useFormat();
  const [open, setOpen] = useState(false);
  const label = useId();
  const panel = useId();
  const versions = missed.map((r) => r.version).join(f.sep);
  return (
    <div className="grid min-w-0 gap-2">
      <AriaButton
        id={label}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onPress={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-start text-ink outline-none data-focus-visible:outline-2 data-focus-visible:outline-info data-hovered:bg-sunken"
      >
        <span className="min-w-0 font-medium text-small [overflow-wrap:anywhere]">
          <Trans>
            Also since <span className="ltr tabular-nums">{from}</span>:{' '}
            <span className="ltr tabular-nums">{versions}</span>
          </Trans>
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-ink-2 transition-transform duration-200 motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </AriaButton>
      {open ? (
        <section id={panel} aria-labelledby={label} className="grid min-w-0 gap-2">
          {missed.map((r) => (
            <div
              key={r.version}
              className="grid min-w-0 gap-1 rounded-xl border border-line bg-surface px-3 pt-1 pb-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <h3 className="ltr m-0 font-semibold text-[15px] text-ink tabular-nums">
                  {r.version}
                </h3>
                <a
                  href={releaseNotesUrl(r.version)}
                  target="_blank"
                  rel="noreferrer"
                  className={notesLink}
                >
                  <Trans>Release notes</Trans>
                </a>
              </div>
              {r.highlights.length > 0 ? (
                <ul className="m-0 grid list-none gap-2 p-0">
                  {r.highlights.map((h) => {
                    const Icon = iconOf(h.icon);
                    return (
                      <li
                        key={h.title}
                        className="grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-2.5"
                      >
                        <span
                          aria-hidden="true"
                          className="grid size-8 place-items-center rounded-lg border border-line bg-sunken text-ink-2"
                        >
                          <Icon className="size-4" />
                        </span>
                        <span className="grid min-w-0">
                          <span
                            lang="en"
                            dir="ltr"
                            className="font-medium text-[14px] text-ink leading-snug [overflow-wrap:anywhere]"
                          >
                            {h.title}
                          </span>
                          {h.line ? (
                            <span
                              lang="en"
                              dir="ltr"
                              className="text-small text-ink-2 [overflow-wrap:anywhere]"
                            >
                              {h.line}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="m-0 text-small text-ink-2">
                  <Trans>Fixes and small improvements</Trans>
                </p>
              )}
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

/**
 * A highlight's picture on its overview card: a clip's still poster (the clip itself only on its
 * slide) or the picture; the area's icon when there is none, it fails, or there's no connection.
 */
function Thumb({ slide, online }: { slide: Slide; online: boolean }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const media = slide.media;
  const src = media ? (media.kind === 'video' ? media.poster : media.src) : null;
  const Icon = iconOf(slide.icon);
  const frame =
    'relative block aspect-[16/10] w-full overflow-hidden rounded-lg border border-line bg-sunken';
  if (!media || !src || failed || (!online && !loaded)) {
    return (
      <span
        data-media="fallback"
        aria-hidden="true"
        className={cn(frame, 'grid place-items-center')}
      >
        <Icon className="size-6 text-ink-2" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={frame}>
      <img
        src={`${import.meta.env.BASE_URL}${src}`}
        width={media.width}
        height={media.height}
        alt=""
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className="block size-full object-cover"
      />
    </span>
  );
}

/** How far a drag has to go to change slides (px); it must also be more across than up and down. */
const SWIPE = 40;

function Showcase({
  version,
  slides,
  first,
  onOverview,
  onDone,
}: {
  version: string;
  slides: readonly Slide[];
  /** The slide it opens on (the card that was tapped). */
  first: number;
  /** All highlights: back to the overview, from the slide shown. */
  onOverview: (index: number) => void;
  onDone: () => void;
}) {
  const { t, i18n } = useLingui();
  const { locale } = usePrefs();
  const f = useFormat();
  const rtl = directionOf(locale) === 'rtl';
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  const online = useOnline();
  const [index, setIndex] = useState(first);
  // Paused by the person (Pause), or never started: with reduced motion, until they press Play.
  const [paused, setPaused] = useState(still);
  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden');
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const headings = useRef<(HTMLHeadingElement | null)[]>([]);
  const last = index === slides.length - 1;
  const total = f.num(slides.length);

  // What a screen reader hears after each move (nothing on opening: the dialog says enough).
  const [said, setSaid] = useState('');
  const go = (to: number) => {
    const i = Math.max(0, Math.min(slides.length - 1, to));
    if (i === index) return;
    setIndex(i);
    const n = f.num(i + 1);
    const title = slides[i]?.title ?? '';
    setSaid(t`Slide ${n} of ${total}: ${title}`);
  };
  const next = () => go(index + 1);
  const back = () => {
    // Back goes away on the first slide: the focus moves on to Next, not to the page.
    if (index === 1) primary.current?.focus();
    go(index - 1);
  };

  // Opened from its card: the focus on the slide's title, so a screen reader starts there.
  useEffect(() => {
    headings.current[first]?.focus();
  }, [first]);

  useEffect(() => {
    if (still) setPaused(true);
  }, [still]);

  useEffect(() => {
    const sync = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  // Only the shown slide's clip plays, and only while the tab is visible and nobody paused it.
  useEffect(() => {
    videos.current.forEach((v, i) => {
      if (!v) return;
      if (i === index && !paused && !hidden) {
        // A browser that refuses to start it (no autoplay) leaves it on its poster, with Play.
        v.play()?.catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'NotAllowedError') setPaused(true);
        });
      } else v.pause();
    });
  }, [index, paused, hidden]);

  // The arrow keys, wherever the focus is in the card (it starts on the dialog itself, outside
  // this content): forward is towards the end of the line, the right arrow in English and the
  // left one in Arabic. The page behind is inert while the card is open.
  const keys = useRef({ next, back });
  keys.current = { next, back };
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      // An arrow typed into a field moves its caret, not the slides.
      const el = e.target as HTMLElement | null;
      if (
        el?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
      )
        return;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if ((e.key === 'ArrowRight') !== rtl) keys.current.next();
      else keys.current.back();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rtl]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    start.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId || still) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > Math.abs(e.clientY - s.y)) setDrag(dx);
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) <= Math.abs(e.clientY - s.y)) return;
    // Dragged towards the start of the line: the next slide comes in from its end.
    if (dx < 0 !== rtl) next();
    else back();
  };

  const offset = (rtl ? 1 : -1) * index * 100 || 0;
  const english = i18n.locale === 'en';

  return (
    <div className="-mt-2 grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Button variant="ghost" className="min-h-11 -ms-2" onPress={() => onOverview(index)}>
          <ChevronStartIcon className="size-4" />
          <Trans>All highlights</Trans>
        </Button>
        <p className="m-0 text-small text-ink-2">
          <Trans>
            Version <span className="ltr tabular-nums">{version}</span>
          </Trans>
        </p>
      </div>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      <section aria-label={t`Highlights`} className="grid min-w-0 gap-1">
        <div
          data-slides=""
          className="touch-pan-y overflow-hidden select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={() => {
            start.current = null;
            setDrag(null);
          }}
        >
          <div
            data-track=""
            className={cn(
              'flex',
              drag === null &&
                'transition-transform duration-300 ease-out motion-reduce:transition-none',
            )}
            style={{
              transform:
                drag === null
                  ? `translateX(${offset}%)`
                  : `translateX(calc(${offset}% + ${drag}px))`,
            }}
          >
            {slides.map((slide, i) => {
              const shown = i === index;
              const n = f.num(i + 1);
              return (
                // biome-ignore lint/a11y/useSemanticElements: a carousel's slide (the APG pattern), not a form's fieldset
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: a release's slides never move
                  key={i}
                  role="group"
                  aria-label={t`Slide ${n} of ${total}`}
                  aria-hidden={shown ? undefined : true}
                  inert={!shown}
                  className="grid w-full min-w-0 shrink-0 content-start gap-3"
                >
                  <SlideMedia
                    slide={slide}
                    online={online}
                    still={still}
                    shown={shown}
                    paused={paused}
                    onPause={setPaused}
                    videoRef={(el) => {
                      videos.current[i] = el;
                    }}
                  />
                  <div className="grid gap-1">
                    <h3
                      ref={(el) => {
                        headings.current[i] = el;
                      }}
                      tabIndex={-1}
                      lang="en"
                      dir="ltr"
                      className="m-0 font-semibold text-[18px] leading-snug text-ink outline-none [overflow-wrap:anywhere]"
                    >
                      {slide.title}
                    </h3>
                    {slide.line ? (
                      <p
                        lang="en"
                        dir="ltr"
                        className="m-0 text-body text-ink-2 [overflow-wrap:anywhere]"
                      >
                        {slide.line}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {slides.length > 1 ? (
          <div className="flex flex-wrap justify-center">
            {slides.map((_, i) => {
              const n = f.num(i + 1);
              return (
                <button
                  // biome-ignore lint/suspicious/noArrayIndexKey: one dot per slide, in order
                  key={i}
                  type="button"
                  aria-label={t`Slide ${n} of ${total}`}
                  aria-current={i === index ? 'true' : undefined}
                  onClick={() => go(i)}
                  className="grid size-11 cursor-pointer place-items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-info"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'block h-2 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none',
                      i === index ? 'w-5 bg-ink' : 'w-2 bg-line',
                    )}
                  />
                </button>
              );
            })}
          </div>
        ) : null}
      </section>
      <div className="flex items-center justify-between gap-3">
        {index > 0 ? (
          <Button variant="secondary" className="min-h-11" onPress={back}>
            <ChevronStartIcon className="size-4" />
            <Trans>Back</Trans>
          </Button>
        ) : (
          <span />
        )}
        <Button ref={primary} className="min-h-11" onPress={last ? onDone : next}>
          {last ? (
            <Trans>Got it</Trans>
          ) : (
            <>
              <Trans>Next</Trans>
              <ChevronEndIcon className="size-4" />
            </>
          )}
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <a
          href={releaseNotesUrl(version)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center text-small text-ink underline underline-offset-2 outline-none hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-info"
        >
          <Trans>Full release notes</Trans>
        </a>
        {english ? null : (
          <p className="m-0 text-small text-ink-2">
            <Trans>The release notes are in English.</Trans>
          </p>
        )}
      </div>
    </div>
  );
}

/** The app's icon for a highlight's area: the sidebar's, so the slide reads as that section. */
const AREA_ICONS: Record<string, (p: { className?: string }) => ReactNode> = {
  home: HomeIcon,
  places: BoxIcon,
  things: BoxIcon,
  map: MapIcon,
  graph: GraphIcon,
  labels: TagIcon,
  scan: QrIcon,
  capture: CameraIcon,
  inbox: InboxIcon,
  search: SearchIcon,
  import: ArchiveIcon,
  paperwork: DocumentIcon,
  vehicles: CarIcon,
  lending: HandoffIcon,
  schedules: ScheduleIcon,
  moving: TruckIcon,
  assistant: AssistantIcon,
  settings: GearIcon,
  help: HelpIcon,
};

/** A highlight's area icon, or the star when it names none (or one the app doesn't have). */
const iconOf = (icon: string | null) => (icon && AREA_ICONS[icon]) || StarIcon;

/**
 * A slide's picture or clip in a 16:10 frame, sized before it loads; the area's icon when there is
 * none, it fails, or there's no connection and it never loaded.
 */
function SlideMedia({
  slide,
  online,
  still,
  shown,
  paused,
  onPause,
  videoRef,
}: {
  slide: Slide;
  online: boolean;
  still: boolean;
  shown: boolean;
  paused: boolean;
  onPause: (paused: boolean) => void;
  videoRef: (el: HTMLVideoElement | null) => void;
}) {
  const { t } = useLingui();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const media = slide.media;
  const base = import.meta.env.BASE_URL;
  const Icon = iconOf(slide.icon);
  const frame =
    'relative aspect-[16/10] w-full overflow-hidden rounded-[10px] border border-line bg-sunken';

  if (!media || failed || (!online && !loaded)) {
    return (
      <div
        data-media="fallback"
        aria-hidden="true"
        className={cn(frame, 'grid place-items-center')}
      >
        <span className="grid size-16 place-items-center rounded-2xl border border-line bg-surface text-ink-2">
          <Icon className="size-8" />
        </span>
      </div>
    );
  }
  return (
    <div className={frame}>
      {media.kind === 'video' ? (
        <>
          {/* The words say it: the clip is a picture of them, out of the accessibility tree. */}
          <div aria-hidden="true" className="size-full">
            <video
              ref={(el) => {
                // React sets `muted` as a property only; iOS plays a clip inline only when muted.
                if (el) el.muted = true;
                videoRef(el);
              }}
              poster={`${base}${media.poster}`}
              width={media.width}
              height={media.height}
              muted
              loop
              playsInline
              autoPlay={shown && !still && !paused}
              preload={shown ? 'auto' : 'metadata'}
              disablePictureInPicture
              onLoadedData={() => setLoaded(true)}
              className="block size-full object-cover"
            >
              {/* VP9 first (Chromium builds without H.264), then the MP4 every browser plays.
                  The last source failing means none could. */}
              {media.webm ? <source src={`${base}${media.webm}`} type="video/webm" /> : null}
              <source
                src={`${base}${media.src}`}
                type="video/mp4"
                onError={() => setFailed(true)}
              />
            </video>
          </div>
          <Button
            variant="secondary"
            size="icon"
            aria-label={paused ? t`Play` : t`Pause`}
            onPress={() => onPause(!paused)}
            className="absolute end-2 bottom-2 bg-surface/90"
          >
            {paused ? <PlayIcon /> : <PauseIcon />}
          </Button>
        </>
      ) : (
        <img
          src={`${base}${media.src}`}
          width={media.width}
          height={media.height}
          alt=""
          loading={shown ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className="block size-full object-cover"
        />
      )}
    </div>
  );
}
