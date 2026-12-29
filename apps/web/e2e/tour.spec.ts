/**
 * Help's tour, in chapters, against the real server, on its own seeded `tour` instance
 * (e2e/instances.ts): one person per project, because a finished chapter is remembered per person
 * on the server. The tests run in order and build on each other's progress.
 *
 * 1. Help → Basics walks every step in order, each pointing at its control (`data-tour`), the
 *    start of that control in view and clear of the popover (on a phone, a sheet docked above the
 *    tab bar); its last step names the next chapter, Stop here ends there, and the row says Done.
 * 2. In Arabic the popover stays on screen and counts in Eastern digits.
 * 3. A middle chapter's row starts it, and Continue at its end goes straight into the next one.
 * 4. Stop here, then Continue the tour picks up at the first chapter not done.
 * 5. A tap outside the highlight reaches the page: it follows the link, and the tour ends there.
 * 6. Help's Things & places, on an empty location (the first shared one), makes one sample thing,
 *    and Discard at the end puts exactly that in the Trash. (No page has a Show me in its top bar
 *    since 1.14.3.)
 * 7. The Graph & 3D map chapter points at the view switch, the graph's 2D or 3D and the map's own
 *    controls (WebGL runs in Chromium here, not jsdom).
 *
 * No real device is touched: before any page script, getUserMedia and getDisplayMedia reject
 * with NotAllowedError, SpeechRecognition is gone and geolocation refuses (Capture opens with the
 * camera "off"). No permission is granted.
 *
 *   KEPT_E2E_INSTANCES=tour pnpm --filter @kept/web exec playwright test tour.spec.ts
 */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { INSTANCES, stateDirOf, urlOf } from './instances';

const TOUR = INSTANCES.tour;
const BASE = urlOf(TOUR);
const PASSWORD = 'kept-seed-password';
/** The seed's people (apps/server/src/seed/cast.ts): the owner on desktop, an admin on the phone. */
const PERSON = { desktop: 'ibrahim@kept.test', phone: 'bruce@kept.test' } as const;

test.use({ baseURL: BASE });
test.describe.configure({ mode: 'serial' });

/** Every device API stubbed before the app's own scripts run. */
function stubDevices() {
  const deny = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  const media = {
    getUserMedia: deny,
    getDisplayMedia: deny,
    enumerateDevices: () => Promise.resolve([]),
    getSupportedConstraints: () => ({}),
    addEventListener() {},
    removeEventListener() {},
    ondevicechange: null,
  };
  Object.defineProperty(Navigator.prototype, 'mediaDevices', {
    configurable: true,
    get: () => media,
  });
  const w = window as unknown as Record<string, unknown>;
  for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
    delete w[name];
    Object.defineProperty(window, name, { configurable: true, writable: true, value: undefined });
  }
  const geo = {
    getCurrentPosition: (_ok: unknown, err?: (e: { code: number; message: string }) => void) =>
      err?.({ code: 1, message: 'denied' }),
    watchPosition: (_ok: unknown, err?: (e: { code: number; message: string }) => void) => {
      err?.({ code: 1, message: 'denied' });
      return 0;
    },
    clearWatch() {},
  };
  Object.defineProperty(Navigator.prototype, 'geolocation', { configurable: true, get: () => geo });
}

const project = () => test.info().project.name as 'phone' | 'desktop';

/** Sign-in is limited to 5 a minute: each person signs in once per run and reuses the cookie. */
async function storageFor(browser: Browser, login: string): Promise<string> {
  const dir = path.join(stateDirOf(TOUR), 'sessions');
  const file = path.join(dir, `${login}.json`);
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ baseURL: BASE });
  await ctx.addInitScript(stubDevices);
  const page = await ctx.newPage();
  await page.goto('/signin');
  await page.getByLabel('Email or username', { exact: true }).fill(login);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await ctx.storageState({ path: file });
  await ctx.close();
  return file;
}

/** This project's person, signed in, shaped like the project, optionally in Arabic. */
async function person(
  browser: Browser,
  locale: 'en' | 'ar' = 'en',
): Promise<{ context: BrowserContext; page: Page }> {
  const use = test.info().project.use;
  const context = await browser.newContext({
    baseURL: BASE,
    storageState: await storageFor(browser, PERSON[project()]),
    viewport: use.viewport ?? { width: 1280, height: 800 },
    isMobile: use.isMobile ?? false,
    hasTouch: use.hasTouch ?? false,
    timezoneId: 'Africa/Cairo',
    locale: 'en-GB',
  });
  await context.addInitScript(stubDevices);
  await context.addInitScript((l) => {
    try {
      localStorage.setItem('kept.locale', l);
    } catch {}
  }, locale);
  return { context, page: await context.newPage() };
}

/** The empty location the Things & places test makes. */
const shedName = () => `0 Tour shed ${project()}`;

/** No chapter done, and no location left by this file. A CI retry runs this serial file again on
 * the same instance, which still has what the first attempt finished: Continue the tour would then
 * start further on, and a shed whose test ran out of time would be the one the chapter opens. */
test.beforeAll(async ({ browser }) => {
  const { context, page } = await person(browser);
  await page.goto('/help');
  const left = await page.evaluate(async (shed) => {
    const sheds = async () => {
      const res = await fetch('/api/v1/locations', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`GET /locations: ${res.status}`);
      const { locations } = (await res.json()) as { locations: { id: string; name: string }[] };
      return locations.filter((l) => l.name === shed);
    };
    for (const { id } of await sheds())
      await fetch(`/api/v1/locations/${id}`, {
        method: 'DELETE',
        headers: { accept: 'application/json' },
      });
    const doneTours = async () => {
      const res = await fetch('/api/v1/me/hints', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`GET /me/hints: ${res.status}`);
      const { hints } = (await res.json()) as {
        hints: { key: string; dismissedAt: string | null }[];
      };
      return hints.filter((h) => h.key.startsWith('help.tours.') && h.dismissedAt);
    };
    for (const { key } of await doneTours())
      await fetch(`/api/v1/me/hints/${key}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ dismissed: false }),
      });
    return [...(await sheds()).map((l) => l.name), ...(await doneTours()).map((h) => h.key)];
  }, shedName());
  expect(left).toEqual([]);
  await context.close();
});

const popover = (page: Page) => page.locator('.driver-popover');

/** The stop on screen: its title, its progress, and what it highlights. */
async function stopOf(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    };
    const pop = document.querySelector('.driver-popover');
    const target = document.querySelector('.driver-active-element');
    return {
      title: pop?.querySelector('.driver-popover-title')?.textContent ?? '',
      progress: pop?.querySelector('.driver-popover-progress-text')?.textContent ?? '',
      anchor: target?.getAttribute('data-tour') ?? null,
      target: box(target),
      popover: box(pop),
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
}

/** Basics for this project's person (components/hints/tours.ts). */
const BASICS = (layout: 'phone' | 'desktop') => [
  { title: 'Needs you', anchor: 'home-needs', path: /\/$/ },
  { title: 'Your locations', anchor: 'home-locations', path: /\/$/ },
  { title: 'Scan', anchor: 'scan-button', path: /\/$/ },
  { title: 'Search', anchor: 'search-field', path: /\/search$/ },
  layout === 'phone'
    ? { title: 'More', anchor: 'more-entries', path: /\/more$/ }
    : // A desktop points at the sidebar where it is: still on Search.
      { title: 'Everything else', anchor: 'nav-entries', path: /\/search$/ },
  { title: 'The tour', anchor: 'help-tours', path: /\/help$/ },
];

/** Each chapter's name (components/hints/hint-copy.ts useTourTitles). */
const TITLES: Record<string, string> = {
  basics: 'Basics',
  things: 'Things & places',
  map: 'Graph & 3D map',
  capture: 'Capture & Inbox',
  scanning: 'Scanning',
  search: 'Search & labels',
  moving: 'Moving',
  lending: 'Lending',
  schedules: 'Schedules & reminders',
  paperwork: 'Paperwork & warranties',
  vehicles: 'Vehicles & fuel',
  'import-export': 'Import & export',
  settings: 'Settings & sharing',
};

/** A chapter's row on Help. */
const tourRow = (page: Page, id: string) => page.locator(`[data-tour-row="${id}"]`);

/** The chapters Help lists for this person, in the tour's order (a done one is folded away
 * under Done (N), after the rest). */
async function chaptersOn(page: Page): Promise<string[]> {
  await page.goto('/help');
  await expect(page.getByRole('button', { name: /^(Take|Continue) the tour$/ })).toBeVisible();
  // The rows can render a beat after the button on a slow runner: read the list once it has
  // rows and has stopped changing.
  const rows = page.locator('[data-tour-row]');
  await expect(rows.first()).toBeVisible();
  let listed: string[] = [];
  await expect
    .poll(async () => {
      const now = await rows.evaluateAll((r) =>
        r.map((e) => e.getAttribute('data-tour-row') ?? ''),
      );
      const same = now.join() === listed.join();
      listed = now;
      return same;
    })
    .toBe(true);
  return Object.keys(TITLES).filter((id) => listed.includes(id));
}

/** A chapter's row on Help, opening Done (N) when the chapter is folded away in it. */
async function rowOnHelp(page: Page, id: string) {
  const row = tourRow(page, id);
  await expect(page.locator('[data-tour="help-tours"]')).toBeVisible();
  // Done (N), in whichever language: the panel's one button that opens and closes.
  const fold = page.locator('[data-tour="help-tours"] button[aria-expanded]');
  if (!(await row.isVisible()) && (await fold.count()) > 0) await fold.click();
  await expect(row).toBeVisible();
  return row;
}

/** Start a chapter from its row on Help: the whole row is its button. */
async function fromHelp(page: Page, id: string) {
  await page.goto('/help');
  await (await rowOnHelp(page, id)).getByRole('button', { name: TITLES[id], exact: true }).click();
  await expect(popover(page)).toBeVisible();
}

/** The popover's progress line: "Chapter 3 of 12, step 2 of 5". */
const progressOf = (page: Page) => popover(page).locator('.driver-popover-progress-text');

/** The chapter's last step is on screen ("step 5 of 5"). */
const atChapterEnd = async (page: Page) => /step (\d+) of \1$/.test((await stopOf(page)).progress);

/** Next, then wait for the step after it: the progress line changes. */
async function nextStep(page: Page) {
  const before = (await stopOf(page)).progress;
  await popover(page).getByRole('button', { name: 'Next', exact: true }).click();
  await expect(progressOf(page)).not.toHaveText(before);
}

/** Next to the chapter's last step. */
async function toChapterEnd(page: Page) {
  for (let k = 0; k < 6 && !(await atChapterEnd(page)); k++) await nextStep(page);
  expect(await atChapterEnd(page)).toBe(true);
}

/** Next, or at a chapter's last step Stop here: the run ends with that chapter. */
const next = (page: Page, last: boolean) =>
  popover(page)
    .getByRole('button', { name: last ? 'Stop here' : 'Next', exact: true })
    .click();

test('Basics walks every step, each pointing at its control, and then says Done', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  const walk = BASICS(project());
  const chapters = await chaptersOn(page);
  await expect(page.getByRole('button', { name: 'Take the tour', exact: true })).toBeVisible();
  await fromHelp(page, 'basics');
  for (const [k, leg] of walk.entries()) {
    await expect(popover(page).locator('.driver-popover-title')).toHaveText(leg.title);
    await expect(progressOf(page)).toHaveText(
      `Chapter 1 of ${chapters.length}, step ${k + 1} of ${walk.length}`,
    );
    await expect(page).toHaveURL(leg.path);
    // Let driver.js and the sheet's scroll settle before measuring.
    await expect
      .poll(async () => (await stopOf(page)).anchor, { message: leg.title })
      .toBe(leg.anchor);
    await page.waitForTimeout(500);
    const s = await stopOf(page);
    expect(s.target, leg.title).not.toBeNull();
    expect(s.popover, leg.title).not.toBeNull();
    if (!s.target || !s.popover) continue;
    // The popover is on screen.
    expect(s.popover.left, `${leg.title}: popover left`).toBeGreaterThanOrEqual(0);
    expect(s.popover.right, `${leg.title}: popover right`).toBeLessThanOrEqual(s.vw);
    expect(s.popover.top, `${leg.title}: popover top`).toBeGreaterThanOrEqual(0);
    expect(s.popover.bottom, `${leg.title}: popover bottom`).toBeLessThanOrEqual(s.vh);
    // The start of what it points at is in view and not under the popover.
    expect(s.target.top, `${leg.title}: target in view`).toBeGreaterThanOrEqual(0);
    expect(s.target.top, `${leg.title}: target in view`).toBeLessThan(s.vh);
    const under =
      s.target.top >= s.popover.top - 1 &&
      s.target.top < s.popover.bottom &&
      s.target.left < s.popover.right &&
      s.target.right > s.popover.left;
    expect(under, `${leg.title}: target's top under the popover`).toBe(false);
    if (k > 0) await expect(popover(page).getByRole('button', { name: 'Back' })).toBeVisible();
    if (k === walk.length - 1) {
      // The chapter's end names the next one, with Continue beside Stop here.
      await expect(popover(page)).toContainText(`Next: ${TITLES[chapters[1] ?? '']}`);
      await expect(popover(page).getByRole('button', { name: 'Continue' })).toBeVisible();
    }
    await next(page, k === walk.length - 1);
  }
  await expect(popover(page)).toHaveCount(0);
  // Done, it folds away under Done (1), and still starts from there.
  await expect(await rowOnHelp(page, 'basics')).toContainText('Done');
  await expect(tourRow(page, 'basics').getByRole('button', { name: 'Basics' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue the tour', exact: true })).toBeVisible();
  await context.close();
});

test('stays on screen in Arabic, counting in its digits', async ({ browser }) => {
  const { context, page } = await person(browser, 'ar');
  await page.goto('/help');
  await (await rowOnHelp(page, 'basics')).getByRole('button').click();
  await expect(popover(page).locator('.driver-popover-title')).toHaveText('ما يحتاج إليك');
  await expect(popover(page)).toContainText('١ من ٦');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const s = await stopOf(page);
  expect(s.popover?.left ?? -1).toBeGreaterThanOrEqual(0);
  expect(s.popover?.right ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(s.vw);
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
  await context.close();
});

test('a middle chapter starts from its row, and Continue at its end goes into the next', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  const chapters = await chaptersOn(page);
  const at = chapters.indexOf('search');
  expect(at, chapters.join()).toBeGreaterThan(0);
  const after = chapters[at + 1];
  expect(after, chapters.join()).toBeTruthy();
  await fromHelp(page, 'search');
  await expect(progressOf(page)).toContainText(
    `Chapter ${at + 1} of ${chapters.length}, step 1 of`,
  );
  // Back is a tap on its own button, not on Next's touch area beside it (a phone's sheet).
  await nextStep(page);
  await expect(progressOf(page)).toContainText('step 2 of');
  await popover(page).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(progressOf(page)).toContainText('step 1 of');
  await toChapterEnd(page);
  await expect(popover(page)).toContainText(`Next: ${TITLES[after ?? '']}`);
  await popover(page).getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(progressOf(page)).toContainText(
    `Chapter ${at + 2} of ${chapters.length}, step 1 of`,
  );
  // The first step of a chapter has nothing before it in the chapter.
  await expect(popover(page).getByRole('button', { name: 'Back' })).toHaveCount(0);
  // Closed part-way: the chapter it finished is done, the one it was in isn't.
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
  await page.goto('/help');
  await expect(await rowOnHelp(page, 'search')).toContainText('Done');
  await expect(await rowOnHelp(page, after ?? '')).not.toContainText('Done');
  await context.close();
});

test('Stop here, then Continue the tour picks up at the first chapter not done', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  const chapters = await chaptersOn(page);
  // Basics and Search & labels are done (the tests before): Things & places is next.
  expect(chapters[1]).toBe('things');
  await page.getByRole('button', { name: 'Continue the tour', exact: true }).click();
  await expect(popover(page).locator('.driver-popover-title')).toHaveText('Add here');
  await expect(progressOf(page)).toContainText(`Chapter 2 of ${chapters.length}, step 1 of`);
  await toChapterEnd(page);
  await expect(popover(page)).toContainText(`Next: ${TITLES[chapters[2] ?? '']}`);
  await next(page, true);
  await expect(popover(page)).toHaveCount(0);
  await page.goto('/help');
  await expect(await rowOnHelp(page, 'things')).toContainText('Done');
  await page.getByRole('button', { name: 'Continue the tour', exact: true }).click();
  await expect(popover(page).locator('.driver-popover-title')).toHaveText(/^List, Grid, Graph/);
  await expect(progressOf(page)).toContainText(`Chapter 3 of ${chapters.length}, step 1 of`);
  await page.keyboard.press('Escape');
  await expect(popover(page)).toHaveCount(0);
  await context.close();
});

test('lets a tap outside the highlight through to the page', async ({ browser }) => {
  const { context, page } = await person(browser);
  await fromHelp(page, 'basics');
  await expect(popover(page).locator('.driver-popover-title')).toHaveText('Needs you');
  // Outside the highlight: the tab bar's Search on a phone, the sidebar's Activity on a desktop.
  const [name, url] = project() === 'phone' ? ['Search', /\/search$/] : ['Activity', /\/activity$/];
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name, exact: true })
    .click();
  await expect(page).toHaveURL(url);
  // Going somewhere the tour didn't take you ends it, where it was.
  await expect(popover(page)).toHaveCount(0);
  await context.close();
});

test('Things & places on an empty location makes one sample, and Discard trashes only that', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  await page.goto('/help');
  // An empty location of this run's own, through the app's own endpoint, removed at the end. Its
  // name sorts it first among the shared ones (the server lists them by name), so Help's chapter
  // opens it: the tour's location is the first shared one (tour-subjects.ts).
  const name = shedName();
  const made = await page.evaluate(async (n) => {
    const res = await fetch('/api/v1/locations', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        name: n,
        kind: 'garage',
        rooms: [],
        preset: 'essentials',
        timezone: 'Africa/Cairo',
        currency: 'EGP',
      }),
    });
    return { status: res.status, body: (await res.json()) as { id: string } };
  }, name);
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const locationId = made.body.id;
  try {
    await fromHelp(page, 'things');
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    const seen: string[] = [];
    for (let k = 0; k < 5; k++) {
      await expect(popover(page)).toBeVisible();
      const title = (await popover(page).locator('.driver-popover-title').textContent()) ?? '';
      seen.push(title);
      const last = await atChapterEnd(page);
      if (last) await expect(popover(page)).toContainText('Next: Graph & 3D map');
      await next(page, last);
      if (last) break;
    }
    expect(seen).toEqual(['Add here', "What's here", 'Where it is', 'Actions', 'Its sections']);
    const keep = page.getByRole('dialog', { name: 'Keep what you added?' });
    await expect(keep).toContainText('1 item');
    await keep.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(keep).toHaveCount(0);
    // The sample is in the Trash, and nothing else of this location is.
    await page.goto('/trash');
    await expect(page.getByText('Sample: Cordless drill')).toHaveCount(1);
  } finally {
    await page.evaluate(
      (id) =>
        fetch(`/api/v1/locations/${id}`, {
          method: 'DELETE',
          headers: { accept: 'application/json' },
        }),
      locationId,
    );
    await context.close();
  }
});

test('The Graph & 3D map chapter points at the graph’s and the map’s own controls', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  await fromHelp(page, 'map');
  const anchors: string[] = [];
  for (let k = 0; k < 7; k++) {
    // The 3D map loads on demand, and a step waits for its control: slow on a busy CI runner.
    await expect(popover(page)).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await stopOf(page)).anchor, { timeout: 30_000 }).not.toBeNull();
    const s = await stopOf(page);
    anchors.push(s.anchor ?? '');
    const last = /step (\d+) of \1$/.test(s.progress);
    await next(page, last);
    if (last) break;
  }
  // Floors shows only for a location with more than one: the rest always.
  expect(anchors.filter((a) => a !== 'map-floors')).toEqual([
    'location-layout',
    'graph-dim',
    'map-view',
    'map-pins',
    'map-arrange',
  ]);
  await expect(page).toHaveURL(/view=map/);
  await expect(popover(page)).toHaveCount(0);
  await context.close();
});
