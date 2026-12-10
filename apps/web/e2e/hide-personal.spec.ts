/**
 * Hide the Personal location (#392) against the real server, on the seeded `sheet` instance: in
 * Settings → Me a person hides it, it leaves Settings → Locations and Home, a direct link still
 * opens it and says so, and showing it brings everything back. On both projects, each as its own
 * person, so the two runs on one instance don't see each other: it's a per-person preference.
 *
 * No real device is touched: this spec opens neither the camera nor the assistant.
 *
 *   KEPT_E2E_INSTANCES=sheet pnpm --filter @kept/web exec playwright test hide-personal.spec.ts
 */
import { expect, type Page, test } from '@playwright/test';
import { INSTANCES, urlOf } from './instances';

const PASSWORD = 'kept-seed-password';

const BASE = urlOf(INSTANCES.sheet);

test.use({ baseURL: BASE });

async function signIn(page: Page, email: string) {
  await page.goto('/signin');
  await page.getByLabel('Email or username', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

const personalLink = (page: Page) =>
  page.getByRole('main').getByRole('link', { name: /^Personal/ });

/** Hide Personal on or off through the API (PATCH /api/v1/me), as the switch saves it. */
async function hidePersonal(page: Page, hide: boolean) {
  const res = await page.request.patch('/api/v1/me', {
    data: { hidePersonal: hide },
    headers: { origin: BASE },
  });
  expect(res.ok(), `PATCH /api/v1/me: ${res.status()} ${await res.text()}`).toBe(true);
}

test('Hide Personal: gone from the lists, a link still opens it, and it comes back', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await signIn(page, info.project.name === 'phone' ? 'louis@kept.test' : 'bruce@kept.test');
  const me = await (await page.request.get('/api/v1/me')).json();
  const personalId = me.personalLocationId as string;
  // A failed attempt may have left Personal hidden: its retry starts with it shown.
  await hidePersonal(page, false);
  try {
    await hideAndShow(page, personalId);
  } finally {
    // Shown again whether this passed or not: it's this person's preference on a shared instance.
    // A failing clean-up is logged, never thrown, so it can't hide the test's own failure.
    await hidePersonal(page, false).catch((e) => console.warn('hide-personal clean-up failed:', e));
  }
});

async function hideAndShow(page: Page, personalId: string) {
  await page.goto('/settings/locations');
  await expect(personalLink(page)).toBeVisible();

  await page.goto('/settings');
  const toggle = page.getByRole('switch', { name: 'Hide Personal' });
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await toggle.click({ force: true });
  await expect(toggle).toBeChecked();

  await page.goto('/settings/locations');
  await expect(page.getByRole('main').getByRole('link', { name: /Home/ }).first()).toBeVisible();
  await expect(personalLink(page)).toHaveCount(0);

  await page.goto('/');
  await expect(page.getByRole('main').getByRole('link', { name: /Home/ }).first()).toBeVisible();
  await expect(personalLink(page)).toHaveCount(0);

  await page.goto(`/loc/${personalId}`);
  await expect(page.getByRole('heading', { name: 'Personal', level: 1 })).toBeVisible();
  await expect(page.getByText(/is hidden from your menu, Home, lists and search/)).toBeVisible();
  await page.getByRole('link', { name: 'Show it again' }).click();

  await expect(page).toHaveURL(/\/settings$/);
  const again = page.getByRole('switch', { name: 'Hide Personal' });
  await expect(again).toBeChecked();
  await again.click({ force: true });
  await expect(again).not.toBeChecked();

  await page.goto('/settings/locations');
  await expect(personalLink(page)).toBeVisible();
  // Nothing went sideways on a phone.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}
