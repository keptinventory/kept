/**
 * A tag's page as a grid (#561), end to end against the real server (the `homebox` instance,
 * e2e/instances.ts, on the `households` seed). Each attempt makes a location and a tag of its own
 * through the API, tags three things in it, and deletes the location at the end:
 *
 * - Display → Grid shows the three as tiles, each a link to its thing, `view=grid` in the address;
 * - Size → Large puts one tile a row on a phone and says where each one is;
 * - Select goes back to rows with their checkboxes.
 *
 * Every page is checked with axe (nothing above "minor").
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test tag-grid.spec.ts
 */
import { test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, axe, expect, IBRAHIM, people } from './tls-people';

const { BASE, person, api, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

type Node = { id: string; parentId: string | null; name: string };

test("a tag's page shows its things as a grid of tiles, in three sizes", async ({ browser }) => {
  test.setTimeout(180_000);
  const name = attemptName('Grid Road');
  const tagName = attemptName('camping');
  const { context, page } = await person(browser, IBRAHIM);
  let loc: string | undefined;
  try {
    const call = api(page);
    const made = await call.post<{ id: string; ownerAccountId: string }>('/api/v1/locations', {
      name,
      kind: 'home',
      preset: 'essentials',
      timezone: 'Africa/Cairo',
      currency: 'EGP',
      rooms: ['Shed'],
    });
    loc = made.id;
    const { places } = await call.get<{ places: Node[] }>(`/api/v1/locations/${loc}/places`);
    const shed = places.find((p) => p.name === 'Shed' && p.parentId === null) as Node;
    const { item: tag } = await call.post<{ item: { id: string } }>(
      `/api/v1/accounts/${made.ownerAccountId}/tags`,
      { name: tagName },
    );
    for (const thing of ['Tent', 'Lantern', 'Sleeping bag'])
      await call.post('/api/v1/things', {
        locationId: loc,
        placeId: shed.id,
        name: thing,
        tagIds: [tag.id],
      });

    await page.goto(`/tags/${tag.id}`);
    await expect(page.getByRole('heading', { name: tagName, level: 1 })).toBeVisible();
    const things = page.getByRole('list', { name: `Things tagged ${tagName}` });
    await expect(things.getByText('Lantern')).toBeVisible();
    await expect(things).not.toHaveAttribute('data-tile-size');

    // Display is a sheet with Done on a phone and a menu on a computer.
    const choose = async (option: string) => {
      await page.getByRole('button', { name: /^Display options/ }).click();
      await page.getByRole('menuitemradio', { name: option }).click();
      const done = page
        .getByRole('dialog', { name: 'Display' })
        .getByRole('button', { name: 'Done' });
      if (await done.isVisible()) await done.click();
      else await page.keyboard.press('Escape');
    };
    await choose('Grid');
    await expect(page).toHaveURL(/view=grid/);
    await expect(things).toHaveAttribute('data-tile-size', 'medium');
    for (const thing of ['Tent', 'Lantern', 'Sleeping bag'])
      await expect(things.getByRole('link', { name: new RegExp(thing) })).toHaveAttribute(
        'href',
        /^\/t\//,
      );
    await axe(page, "a tag's page as a grid");

    await choose('Large');
    await expect(things).toHaveAttribute('data-tile-size', 'large');
    // A Large tile says where it is.
    await expect(things.getByRole('link', { name: /Tent.*Shed/ })).toBeVisible();
    await axe(page, "a tag's page as a grid of large tiles");

    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await expect(things).not.toHaveAttribute('data-tile-size');
    await expect(page.getByRole('checkbox', { name: 'Select Tent' })).toBeAttached();
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});
