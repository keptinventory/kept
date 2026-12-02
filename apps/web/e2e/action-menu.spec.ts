/**
 * The desktop Actions menu scrolls when it is taller than the room below its button (#591), on the
 * seeded `household` instance (e2e/instances.ts). A box has the longest menu; in a short window
 * its last item, Move to Trash, is reached by scrolling the menu and stays inside its panel.
 *
 *   KEPT_E2E_INSTANCES=household pnpm --filter @kept/web exec playwright test action-menu.spec.ts
 */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { type Browser, expect, test } from '@playwright/test';
import { INSTANCES, stateDirOf, urlOf } from './instances';

const HOUSEHOLD = INSTANCES.household;
const BASE = urlOf(HOUSEHOLD);
const PASSWORD = 'kept-seed-password';
const LOGIN = 'ibrahim@kept.test';
/** The seed's Ramadan decorations box (apps/server/src/seed/inventory.ts). */
const BOX = { name: 'Ramadan decorations box', code: '3RD6FX' };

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

test("a box's Actions menu scrolls inside its panel in a short window", async ({ browser }) => {
  test.skip(test.info().project.name !== 'desktop', 'the menu is a bottom sheet on a phone');
  // Wide enough for the menu (md and up), too short for the whole list below the button.
  const context = await browser.newContext({
    baseURL: BASE,
    storageState: await storageFor(browser),
    viewport: { width: 1280, height: 600 },
    locale: 'en-GB',
  });
  const page = await context.newPage();
  await page.goto(`/t/${BOX.code}`);
  await expect(page.getByRole('heading', { name: BOX.name, level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'More actions' }).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  const panel = page.locator('[data-trigger="MenuTrigger"]');
  const last = menu.getByRole('menuitem', { name: 'Move to Trash' });

  // The menu is taller than its panel here, so the test covers the scroll and not a menu that fits.
  expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

  // The panel ends inside the window, and the menu scrolls to its last item.
  const box = await panel.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  expect(box.y + box.height).toBeLessThanOrEqual(600);
  await last.scrollIntoViewIfNeeded();
  const item = await last.boundingBox();
  expect(item).not.toBeNull();
  if (!item) return;
  expect(item.y).toBeGreaterThanOrEqual(box.y);
  expect(item.y + item.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
  await context.close();
});
