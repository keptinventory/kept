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
 *   and a tap in it chooses, or Escape closes the list and then the sheet;
 * - a sheet that scrolls its box into view after the keyboard came up takes the list along (the
 *   purchase's currency), and a finger that scrolls the sheet still closes it;
 * - so does a finger that moves the visible box over the page, as Android's Chrome lets it with the
 *   keyboard up; a page zoomed with two fingers moves nothing.
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test picker-phone-keyboard.spec.ts
 */
import { type Browser, type Locator, type Page, test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, expect, IBRAHIM, onlyOn, people } from './tls-people';

const { BASE, person, api, moduleOn, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

const KEYBOARD = 340;

/** Before the page loads: a stand-in for the visual viewport, and what makes the page an iPhone. */
const phoneKeyboard = (page: Page) =>
  page.addInitScript(() => {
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

/** The keyboard comes up (its height) or goes away (0). */
const keyboard = (page: Page, height: number) =>
  page.evaluate((h) => {
    const vv = window.visualViewport as unknown as EventTarget & { keyboard: number };
    vv.keyboard = h;
    vv.dispatchEvent(new Event('resize'));
  }, height);

/** The box has stopped moving: a sheet scrolls it into view smoothly, over many frames. */
const atRest = (box: Locator) =>
  expect
    .poll(() =>
      box.evaluate(async (el) => {
        const { top } = el.getBoundingClientRect();
        await new Promise((done) => setTimeout(done, 300));
        return el.getBoundingClientRect().top === top;
      }),
    )
    .toBe(true);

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

/** A lamp in Room 1 of a home of this attempt's own, on a phone with a keyboard. */
async function withLamp(
  browser: Browser,
  base: string,
  run: (page: Page, lamp: string, home: string) => Promise<void>,
) {
  const name = attemptName(base);
  const { context, page } = await person(browser, IBRAHIM);
  let loc: string | undefined;
  try {
    await phoneKeyboard(page);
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
    await run(page, lamp.id, loc);
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
}

/** The move sheet's box for the place, once it shows where the lamp is. */
async function placeBox(page: Page, lamp: string) {
  await page.goto(`/t/${lamp}?sheet=move`);
  const box = page
    .getByRole('dialog', { name: /^Move Lamp/ })
    .getByRole('combobox', { name: 'Room, spot or box' });
  await expect(box).toHaveValue('Room 1');
  return box;
}

const onItsBox = (page: Page, message: string) =>
  expect.poll(async () => (await measure(page)).gap, { message }).toBeLessThanOrEqual(8);

/** React Aria follows the visible box, and closes nothing, for half a second after a `resize`. */
const afterResize = (page: Page) => page.waitForTimeout(600);

test("the move sheet's place list stays above a phone's keyboard, and after it", async ({
  browser,
}) => {
  onlyOn('phone');
  test.setTimeout(120_000);
  await withLamp(browser, 'Keyboard Row', async (page, lamp) => {
    const target = await placeBox(page, lamp);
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

    // After Done the focus is on the sheet: Escape closes the list first, then the sheet.
    const sheet = page.getByRole('dialog', { includeHidden: true });
    await target.click();
    await page.keyboard.type('room');
    await target.evaluate((el) => (el as HTMLElement).blur());
    await expect(sheet).toBeFocused();
    await expect(list).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(target).toHaveValue('Room 7');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});

test('a list follows its box when the sheet scrolls it clear of the keyboard', async ({
  browser,
}) => {
  onlyOn('phone');
  test.setTimeout(120_000);
  await withLamp(browser, 'Currency Row', async (page, lamp, home) => {
    await moduleOn(page, home, 'money');
    await page.goto(`/t/${lamp}`);
    await page.getByRole('button', { name: 'Add the purchase' }).click();
    const currency = page
      .getByRole('dialog', { name: /^Add the purchase of/ })
      .getByRole('combobox', { name: 'Currency' });
    const list = page.getByRole('listbox');
    const tall = await page.evaluate(() => window.innerHeight);
    const top = () => currency.evaluate((el) => el.getBoundingClientRect().top);

    await currency.click();
    await expect(list).toBeVisible();
    await atRest(currency);
    const before = await top();
    await keyboard(page, KEYBOARD);
    await atRest(currency);
    expect(Math.abs((await top()) - before), 'the box moved').toBeGreaterThan(8);
    await onItsBox(page, 'the list followed its box above the keyboard');
    const up = await measure(page);
    expect(up.top).toBeGreaterThanOrEqual(0);
    expect(up.bottom, 'the list ends above the keyboard').toBeLessThanOrEqual(tall - KEYBOARD);

    // Done: the keyboard goes, and the sheet has its room back.
    await currency.evaluate((el) => (el as HTMLElement).blur());
    await keyboard(page, 0);
    await atRest(currency);
    await expect(list).toBeVisible();
    await onItsBox(page, 'the list followed its box back');

    // Again, and then a finger beside the list scrolls the sheet: that closes the list.
    await currency.click();
    await keyboard(page, KEYBOARD);
    await atRest(currency);
    await onItsBox(page, 'the list followed its box a second time');
    await afterResize(page);
    const { y, height } = await currency.evaluate((el) => el.getBoundingClientRect().toJSON());
    const cdp = await page.context().newCDPSession(page);
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', by = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: 8, y: Math.round(y + height / 2) + by }],
      });
    await finger('touchStart');
    for (let by = 10; by <= 80; by += 10) await finger('touchMove', by);
    await finger('touchEnd');
    await expect(list).toBeHidden();
  });
});

test('a list follows its box when a finger moves the visible box over the page', async ({
  browser,
}) => {
  onlyOn('phone');
  test.setTimeout(120_000);
  await withLamp(browser, 'Panned Row', async (page, lamp) => {
    const target = await placeBox(page, lamp);
    /** Moves the visible box down the page, or into it (`scale`). */
    const pan = (offsetTop: number, scale = 1) =>
      page.evaluate(
        (to) => {
          const vv = Object.assign(window.visualViewport as unknown as EventTarget, to);
          vv.dispatchEvent(new Event('scroll'));
        },
        { offsetTop, scale },
      );
    await target.click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await keyboard(page, KEYBOARD);
    await onItsBox(page, 'the list is on its box above the keyboard');
    await afterResize(page);
    const popover = page.locator('[data-slot="combobox-popover"]');
    const scrolled = () => popover.evaluate((el) => Math.round(el.scrollTop));
    await popover.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const atEnd = await scrolled();
    expect(atEnd, 'the list has more rows than fit').toBeGreaterThan(200);
    const before = await measure(page);

    await pan(58);
    await onItsBox(page, 'the list followed its box');
    expect((await measure(page)).top - before.top, 'as far as the page moved').toBeCloseTo(58, 0);
    expect(await scrolled(), 'the list is still at its last rows').toBe(atEnd);

    // Zoomed in with two fingers: only the view moves, not the list.
    const { top } = await measure(page);
    await pan(100, 2);
    await page.waitForTimeout(400);
    expect((await measure(page)).top).toBe(top);
  });
});
