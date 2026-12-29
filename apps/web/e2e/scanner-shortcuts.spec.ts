/**
 * The installed app's shortcuts (#577), end to end against the real server (the `homebox`
 * instance, e2e/instances.ts, on the `households` seed): the manifest served offers Scan and Scan
 * session, each icon is served as a 96 px PNG, and a shortcut opened signed out goes through the
 * usual sign-in and lands on the scanner. The browser's camera is Chromium's fake one.
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test scanner-shortcuts.spec.ts
 */
import { test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { expect, IBRAHIM, PASSWORD, people } from './tls-people';

const { BASE } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

type Shortcut = { name: string; url: string; icons: { src: string; sizes: string }[] };

test('the manifest offers Scan and Scan session, with their icons', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const { shortcuts } = (await res.json()) as { shortcuts: Shortcut[] };
  expect(shortcuts.map((s) => [s.name, s.url])).toEqual([
    ['Scan', '/scan'],
    ['Scan session', '/scan-session'],
  ]);
  for (const s of shortcuts) {
    const icon = await request.get(s.icons[0]?.src ?? '');
    expect(icon.status(), s.name).toBe(200);
    expect(icon.headers()['content-type']).toBe('image/png');
  }
});

for (const path of ['/scan', '/scan-session'])
  test(`${path} opened signed out signs in, then lands on it`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    try {
      await page.goto(path);
      await expect(page).toHaveURL(/\/signin\?next=/);
      await page.getByLabel('Email or username', { exact: true }).fill(IBRAHIM);
      await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}(\\?|$)`));
    } finally {
      await context.close();
    }
  });
