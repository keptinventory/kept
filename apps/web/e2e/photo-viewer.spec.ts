/**
 * A thing's photo full screen (#295) against the real server, on the seeded `household` instance
 * (e2e/instances.ts), at both sizes. The seed's TV has one photo: tapping it opens the photo full
 * screen, Zoom in and Zoom out switch between its full size and the screen, and Escape and Back
 * each close it on the TV's page. Offline, with the page and its photo already loaded, it opens
 * all the same: the viewer's chunk is precached, and its image is the one the header shows. A
 * tall photo is cropped around its centre, on the page and in a list row (#628).
 *
 *   KEPT_E2E_INSTANCES=household pnpm --filter @kept/web exec playwright test photo-viewer.spec.ts
 */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { INSTANCES, stateDirOf, urlOf } from './instances';

const HOUSEHOLD = INSTANCES.household;
const BASE = urlOf(HOUSEHOLD);
const PASSWORD = 'kept-seed-password';
const LOGIN = 'ibrahim@kept.test';
/** The seed's TV (apps/server/src/seed/inventory.ts), with one photo. */
const TV = { name: 'Samsung TV, 55″', code: '5MT0QD' };

test.use({ baseURL: BASE });

// Sign-in is limited to 5 a minute: the owner signs in once per run, into the session file
// step4.spec.ts keeps for them on this instance, and every later context reuses it.
const stateDir = path.join(stateDirOf(HOUSEHOLD), 'sessions');

async function storageFor(browser: Browser): Promise<string> {
  const file = path.join(stateDir, `${LOGIN}.json`);
  if (existsSync(file)) return file;
  mkdirSync(stateDir, { recursive: true });
  const ctx = await browser.newContext({ baseURL: BASE });
  const page = await ctx.newPage();
  await page.goto('/signin');
  await page.getByLabel('Email or username', { exact: true }).fill(LOGIN);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await ctx.storageState({ path: file });
  await ctx.close();
  return file;
}

/** The TV's page, signed in, in a context shaped like the running project. */
async function tvPage(browser: Browser): Promise<Page> {
  const use = test.info().project.use;
  const context = await browser.newContext({
    baseURL: BASE,
    storageState: await storageFor(browser),
    viewport: use.viewport ?? { width: 1280, height: 800 },
    isMobile: use.isMobile ?? false,
    hasTouch: use.hasTouch ?? false,
    timezoneId: 'Africa/Cairo',
    locale: 'en-GB',
  });
  const page = await context.newPage();
  await page.goto(`/t/${TV.code}`);
  await expect(page.getByRole('heading', { name: TV.name, level: 1 })).toBeVisible();
  return page;
}

/** The service worker controls the page, so its precache (the viewer's chunk) is in place. */
async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
      timeout: 30_000,
    })
    .toBe(true);
}

test('the photo opens full screen, zooms, and Escape and Back close it', async ({ browser }) => {
  const page = await tvPage(browser);
  const address = page.url();
  const photo = page.getByRole('button', { name: 'Photo 1 of 1' });
  await photo.click();
  const viewer = page.getByRole('dialog', { name: 'Photos' });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('img', { name: 'Photo 1 of 1' })).toBeVisible();
  // Full screen: the viewer covers the whole viewport.
  const box = await viewer.boundingBox();
  const size = page.viewportSize();
  expect(box && size && Math.round(box.width) === size.width).toBe(true);
  expect(box && size && Math.round(box.height) === size.height).toBe(true);

  await viewer.getByRole('button', { name: 'Zoom in' }).click();
  await expect(viewer.getByRole('button', { name: 'Zoom out' })).toBeVisible();
  await viewer.getByRole('button', { name: 'Zoom out' }).click();
  await expect(viewer.getByRole('button', { name: 'Zoom in' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(page).toHaveURL(address);

  await photo.click();
  await expect(viewer).toBeVisible();
  await page.goBack();
  await expect(viewer).toBeHidden();
  await expect(page).toHaveURL(address);
  await expect(page.getByRole('heading', { name: TV.name, level: 1 })).toBeVisible();
  await page.context().close();
});

test('a tall photo fits the screen whole, top to bottom (#183)', async ({ browser }) => {
  const page = await tvPage(browser);
  await page.getByRole('button', { name: 'Photo 1 of 1' }).click();
  const viewer = page.getByRole('dialog', { name: 'Photos' });
  const image = viewer.getByRole('img', { name: 'Photo 1 of 1' });
  await expect(image).toBeVisible();
  // The seed's photo is wide: a 600 × 2400 picture, drawn in the page, takes its place. A blob:
  // URL, as the CSP's img-src allows blob: and not data:.
  await image.evaluate(
    (img: HTMLImageElement) =>
      new Promise<void>((done, fail) => {
        const c = document.createElement('canvas');
        c.width = 600;
        c.height = 2400;
        const g = c.getContext('2d');
        if (g) {
          g.fillStyle = '#c33';
          g.fillRect(0, 0, 600, 2400);
        }
        img.onload = () => done();
        img.onerror = () => fail(new Error('the tall photo did not load'));
        c.toBlob((blob) => {
          if (blob) img.src = URL.createObjectURL(blob);
          else fail(new Error('no blob'));
        }, 'image/png');
      }),
  );
  // Fitted, its box is the screen's (object-fit: contain draws it whole inside): before the fix
  // it grew with the photo's width, 375 × 1500 on a phone, and only its top showed.
  const box = await image.boundingBox();
  const size = page.viewportSize();
  expect(box && size && Math.round(box.height) <= size.height).toBe(true);
  expect(box && size && Math.round(box.width) <= size.width).toBe(true);
  // Zoomed in, it is its full size, and the rest scrolls into view.
  await viewer.getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(() =>
      image.evaluate((img) => {
        const stage = img.parentElement as HTMLElement;
        return stage.scrollHeight > stage.clientHeight;
      }),
    )
    .toBe(true);
  await page.context().close();
});

/** Swaps a 9:16 picture (450 × 800, a phone held upright) into `img`, as a blob: URL. */
async function tallPhoto(img: Locator) {
  await img.evaluate(
    (el: HTMLImageElement) =>
      new Promise<void>((done, fail) => {
        const c = document.createElement('canvas');
        c.width = 450;
        c.height = 800;
        const g = c.getContext('2d');
        if (g) {
          g.fillStyle = '#c33';
          g.fillRect(0, 0, 450, 800);
        }
        el.onload = () => done();
        el.onerror = () => fail(new Error('the tall photo did not load'));
        c.toBlob((blob) => {
          if (blob) el.src = URL.createObjectURL(blob);
          else fail(new Error('no blob'));
        }, 'image/png');
      }),
  );
}

/** The image's box is its frame's, not taller, so object-fit: cover crops around the centre. */
async function fillsItsFrame(img: Locator, frame: Locator) {
  const a = await img.boundingBox();
  const b = await frame.boundingBox();
  expect(a && b).toBeTruthy();
  if (!a || !b) return;
  expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(2);
}

test('a tall photo is cropped around its centre, on the page and in a list row (#628)', async ({
  browser,
}) => {
  const page = await tvPage(browser);
  // The page's photo: before the fix its grid row grew to the photo's height (a 9:16 photo in a
  // square drew 1.8 times as tall as the box), and only the top showed.
  const carousel = page.getByRole('region', { name: 'Photos' });
  const image = carousel.getByRole('img', { name: 'Photo 1 of 1' });
  await expect(image).toBeVisible();
  await tallPhoto(image);
  await fillsItsFrame(image, carousel);

  // A list row's thumbnail, the shared Tile: the TV in its place, the TV unit.
  await page.getByRole('link', { name: 'TV unit', exact: true }).first().click();
  const thumb = page
    .getByRole('link', { name: /^Samsung TV, 55″/ })
    .first()
    .locator('img')
    .first();
  await expect(thumb).toBeVisible();
  await tallPhoto(thumb);
  await fillsItsFrame(thumb, thumb.locator('xpath=..'));
  await page.context().close();
});

test('offline, the photo already on the page opens full screen', async ({ browser }) => {
  const page = await tvPage(browser);
  await controlled(page);
  const photo = page.getByRole('button', { name: 'Photo 1 of 1' });
  await expect
    .poll(() =>
      photo.getByRole('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth),
    )
    .toBeGreaterThan(0);

  await page.context().setOffline(true);
  try {
    await photo.click();
    const viewer = page.getByRole('dialog', { name: 'Photos' });
    await expect(viewer).toBeVisible();
    const image = viewer.getByRole('img', { name: 'Photo 1 of 1' });
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBeGreaterThan(0);
  } finally {
    await page.context().setOffline(false);
    await page.context().close();
  }
});
