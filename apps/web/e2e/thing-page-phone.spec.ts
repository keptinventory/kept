/**
 * A thing's page on a phone, in a real browser: jsdom has no layout. The `homebox` instance
 * (e2e/instances.ts, on the `households` seed), in a location of each attempt's own, with a thing
 * whose name takes two lines or more in the top bar:
 *
 * - the section pills stay right under the top bar, not behind it, and the marked one follows a
 *   tap, Back and the scrolling (#822);
 * - Move, opened from Actions and closed, isn't opened again by Back, which leaves the page (#821),
 *   and the page stays where it was, not back at the section tapped earlier (#828);
 * - an address that names a section opens at it, and so does the page loaded again (#864).
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test thing-page-phone.spec.ts
 */
import { type Page, test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, axe, expect, IBRAHIM, onlyOn, people } from './tls-people';

const { BASE, person, api, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

const pills = (page: Page) => page.getByRole('navigation', { name: 'Sections' });

/** The top bar's height, and the space between it and the pills. */
const measure = (page: Page) =>
  pills(page).evaluate((nav) => {
    const bar = (document.querySelector('header') as HTMLElement).getBoundingClientRect();
    return { bar: bar.height, gap: nav.getBoundingClientRect().top - bar.bottom };
  });

/** The page has stopped growing: a section that fills in after a tap pushes the tapped one away. */
const loaded = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const height = document.documentElement.scrollHeight;
        await new Promise((done) => setTimeout(done, 750));
        return document.documentElement.scrollHeight === height;
      }),
    )
    .toBe(true);

test("a thing's section pills and Back after Move, on a phone", async ({ browser }) => {
  onlyOn('phone');
  test.setTimeout(120_000);
  const name = attemptName('Pill Lane');
  const { context, page } = await person(browser, IBRAHIM);
  let loc: string | undefined;
  try {
    const call = api(page);
    const made = await call.post<{ id: string }>('/api/v1/locations', {
      name,
      kind: 'home',
      preset: 'essentials',
      timezone: 'Africa/Cairo',
      currency: 'EGP',
      rooms: ['Workshop'],
    });
    loc = made.id;
    const { places } = await call.get<{ places: { id: string; name: string }[] }>(
      `/api/v1/locations/${loc}/places`,
    );
    const workshop = places.find((p) => p.name === 'Workshop');
    const ladder = await call.post<{ id: string }>('/api/v1/things', {
      locationId: loc,
      placeId: workshop?.id,
      name: 'Folding ladder with three steps',
    });

    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await page.goto(`/t/${ladder.id}`);
    const marked = pills(page).locator('[aria-current="location"]');
    await expect(marked).toHaveText('Details');
    await loaded(page);

    // A tap: that section's pill, in view in its row, under a top bar of two lines.
    await pills(page).getByRole('link', { name: 'History' }).click();
    await expect(marked).toHaveText('History');
    await expect(marked).toBeInViewport({ ratio: 1 });
    const { bar, gap } = await measure(page);
    // 61 px with a name on one line, 69 on two.
    expect(bar, 'the name takes two lines or more').toBeGreaterThan(62);
    expect(Math.abs(gap), 'the pills start where the top bar ends').toBeLessThanOrEqual(1);
    await axe(page, "a thing's page on a phone, scrolled");

    // Move from Actions, closed, before any Back on this page: Chromium has no place of its own to
    // go back to yet, so it would go to the section.
    const scrollUp = async () => {
      await page.mouse.move(180, 400);
      await page.mouse.wheel(0, -5000);
      await expect(marked).toHaveText('Details');
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    };
    const move = page.getByRole('dialog', { name: /^Move Folding ladder/ });
    const openAndCloseMove = async () => {
      const address = page.url();
      await page.getByRole('button', { name: 'Actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Move', exact: true }).click();
      await expect(move).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(move).toBeHidden();
      await expect(page).toHaveURL(address);
      // The closed windows' own history entries come off right after.
      await expect
        .poll(() => page.evaluate(() => window.history.state?.keptSheet ?? 0), { intervals: [100] })
        .toBe(0);
      // Still at the top, where the page was scrolled to. The browser's own scroll comes a frame
      // later.
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(marked).toHaveText('Details');
    };
    await scrollUp();
    await openAndCloseMove();
    await pills(page).getByRole('link', { name: 'History' }).click();
    await expect(marked).toHaveText('History');

    // Back undoes the tap: the top of the page, and its pill.
    await page.goBack();
    await expect(marked).toHaveText('Details');
    await pills(page).getByRole('link', { name: 'History' }).click();
    await expect(marked).toHaveText('History');

    // Scrolling back up by hand: the first section's again.
    await scrollUp();

    // Move from Actions, closed: still the thing, and Back leaves it.
    const address = page.url();
    await openAndCloseMove();
    // The tapped pill's address (#thing-history) is one step, then the page before.
    await page.goBack();
    await expect(page).toHaveURL(address.replace(/#.*$/, ''));
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(move).toBeHidden();

    // The section's own address, opened from elsewhere and loaded again, opens at the section.
    const atHistory = async () => {
      await expect(marked).toHaveText('History');
      await expect(page.locator('#thing-history')).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    };
    await page.goto(`/t/${ladder.id}#thing-history`);
    await atHistory();
    await loaded(page);
    await atHistory();
    await page.reload();
    await loaded(page);
    await atHistory();
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});
