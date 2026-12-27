/**
 * A pick list in a sheet, with a phone's on-screen keyboard up, in a real browser: jsdom has no
 * layout. The `homebox` instance (e2e/instances.ts, on the `households` seed), in a location of each
 * attempt's own, with more rooms than fit above the keyboard.
 *
 * Chromium has no on-screen keyboard here, so `window.visualViewport` is a stand-in that shrinks as
 * iOS's does: the layout viewport keeps its size, and one `resize` says so.
 *
 * - The list is above the keyboard, on its box, when the keyboard comes up and the sheet moves;
 * - the keyboard's Done takes the focus from the box: the list stays, follows the sheet back down,
 *   and a tap in it chooses.
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test picker-phone-keyboard.spec.ts
 */
import { type Page, test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, expect, IBRAHIM, onlyOn, people } from './tls-people';

const { BASE, person, api, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

const KEYBOARD = 340;

/** The keyboard comes up (its height) or goes away (0). */
const keyboard = (page: Page, height: number) =>
  page.evaluate((h) => {
    const vv = window.visualViewport as unknown as EventTarget & { keyboard: number };
    vv.keyboard = h;
    vv.dispatchEvent(new Event('resize'));
  }, height);

/** Where the list and its box are. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const rect = (s: string) => (document.querySelector(s) as HTMLElement).getBoundingClientRect();
    const list = rect('[data-slot="combobox-popover"]');
    const box = rect('input[role="combobox"][aria-expanded="true"]');
    return {
      top: list.top,
      bottom: list.bottom,
      height: list.height,
      gap: Math.min(Math.abs(list.top - box.bottom), Math.abs(box.top - list.bottom)),
    };
  });

test("the move sheet's place list stays above a phone's keyboard, and after it", async ({
  browser,
}) => {
  onlyOn('phone');
  test.setTimeout(120_000);
  const name = attemptName('Keyboard Row');
  const { context, page } = await person(browser, IBRAHIM);
  let loc: string | undefined;
  try {
    await page.addInitScript(() => {
      // Read when asked: the window has no size yet when this runs.
      const vv = Object.assign(new EventTarget(), {
        keyboard: 0,
        offsetTop: 0,
        offsetLeft: 0,
        scale: 1,
      });
      Object.defineProperties(vv, {
        width: { get: () => window.innerWidth },
        height: { get: () => window.innerHeight - vv.keyboard },
        pageTop: { get: () => window.scrollY },
        pageLeft: { get: () => window.scrollX },
      });
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
      // React Aria moves the focus and holds the page still in its own way on an iPhone.
      Object.defineProperty(navigator, 'platform', { get: () => 'iPhone' });
      Object.defineProperty(navigator, 'userAgentData', { get: () => undefined });
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q) => real(q === '(pointer: coarse)' ? 'all' : q);
    });
    const call = api(page);
    const made = await call.post<{ id: string }>('/api/v1/locations', {
      name,
      kind: 'home',
      preset: 'essentials',
      timezone: 'Africa/Cairo',
      currency: 'EGP',
      rooms: Array.from({ length: 14 }, (_, i) => `Room ${i + 1}`),
    });
    loc = made.id;
    const { places } = await call.get<{ places: { id: string; name: string }[] }>(
      `/api/v1/locations/${loc}/places`,
    );
    const lamp = await call.post<{ id: string }>('/api/v1/things', {
      locationId: loc,
      placeId: places.find((p) => p.name === 'Room 1')?.id,
      name: 'Lamp',
    });
    await page.goto(`/t/${lamp.id}?sheet=move`);
    const target = page
      .getByRole('dialog', { name: /^Move Lamp/ })
      .getByRole('combobox', { name: 'Room, spot or box' });
    await expect(target).toHaveValue('Room 1');
    const list = page.getByRole('listbox');
    const tall = await page.evaluate(() => window.innerHeight);

    for (const [browserName, room] of [
      ['Safari', 'Room 9'],
      ['Chrome', 'Room 7'],
    ] as const) {
      await target.click();
      await expect(list).toBeVisible();
      await keyboard(page, KEYBOARD);
      await expect
        .poll(async () => (await measure(page)).bottom, {
          message: 'the list ends above the keyboard',
        })
        .toBeLessThanOrEqual(tall - KEYBOARD);
      const up = await measure(page);
      expect(up.gap, 'the list is on its box').toBeLessThanOrEqual(8);
      expect(up.top).toBeGreaterThanOrEqual(0);
      expect(up.height, 'two rows or more').toBeGreaterThan(88);

      await page.keyboard.type('room');
      // Done: the box loses the focus, the browser scrolls the page back, then the keyboard goes.
      // Safari takes it from the box, and React Aria puts it on the dialog; from Chrome's button the
      // page hears of both as one step.
      await target.evaluate((el, chrome) => {
        if (chrome) el.closest<HTMLElement>('[role="dialog"]')?.focus();
        else (el as HTMLElement).blur();
        window.dispatchEvent(new Event('scroll'));
      }, browserName === 'Chrome');
      await keyboard(page, 0);
      await expect(page.getByRole('dialog', { includeHidden: true })).toBeFocused();
      await expect(list).toBeVisible();
      await expect(target).toHaveValue('room');
      await expect
        .poll(async () => (await measure(page)).gap, { message: 'the list followed its box' })
        .toBeLessThanOrEqual(8);
      await page.getByRole('option', { name: room }).click();
      await expect(list).toBeHidden();
      await expect(target).toHaveValue(room);
    }
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});
