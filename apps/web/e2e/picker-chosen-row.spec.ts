/**
 * A pick list opens at the chosen row, in a real browser: jsdom has no layout (#868). The `homebox`
 * instance (e2e/instances.ts, on the `households` seed), in a location of each attempt's own, with
 * more rooms than a list shows. In the move sheet of a thing in one of the last ones, at window
 * heights where the list opens upwards and gets less height than it asks for.
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test picker-chosen-row.spec.ts
 */
import { test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, expect, IBRAHIM, onlyOn, people } from './tls-people';

const { BASE, person, api, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

test('a long pick list opens with the chosen row in view', async ({ browser }) => {
  onlyOn('desktop');
  const name = attemptName('Long List Row');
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
      rooms: Array.from({ length: 40 }, (_, i) => `Room ${i + 1}`),
    });
    loc = made.id;
    const { places } = await call.get<{ places: { id: string; name: string }[] }>(
      `/api/v1/locations/${loc}/places`,
    );
    const lamp = await call.post<{ id: string }>('/api/v1/things', {
      locationId: loc,
      placeId: places.find((p) => p.name === 'Room 38')?.id,
      name: 'Lamp',
    });
    await page.goto(`/t/${lamp.id}?sheet=move`);
    const box = page
      .getByRole('dialog', { name: /^Move Lamp/ })
      .getByRole('combobox', { name: 'Room, spot or box' });
    await expect(box).toHaveValue('Room 38');
    for (const height of [800, 640, 480]) {
      await page.setViewportSize({ width: 1280, height });
      await box.click();
      const row = page.getByRole('option', { name: 'Room 38', exact: true });
      await expect(row).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('listbox')).toBeHidden();
    }
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});
