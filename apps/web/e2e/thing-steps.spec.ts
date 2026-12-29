/**
 * Previous and next on a thing's page (#550), end to end against the real server (the `homebox`
 * instance, e2e/instances.ts, on the `households` seed). Each attempt makes a location of its own
 * through the API, with a Shelf holding three things made out of order, and deletes it at the end:
 *
 * - the middle thing reads "2 of 3"; Next and Previous go through them A to Z (Camera, Router,
 *   Speaker), the order the Shelf's list shows, and each is off at its end;
 * - `]` and `[` step too;
 * - Edit on the first, then "Save and next": the change is saved and the second opens in its form.
 *
 * Every page is checked with axe (nothing above "minor").
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test thing-steps.spec.ts
 */
import { test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, axe, expect, IBRAHIM, people } from './tls-people';

const { BASE, person, api, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

type Node = { id: string; parentId: string | null; name: string };

test('Previous and Next step through the things of a place, and Save and next edits on', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const name = attemptName('Steps Road');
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
      rooms: ['Shelf'],
    });
    loc = made.id;
    const { places } = await call.get<{ places: Node[] }>(`/api/v1/locations/${loc}/places`);
    const shelf = places.find((p) => p.name === 'Shelf' && p.parentId === null) as Node;
    expect(shelf, JSON.stringify(places)).toBeTruthy();
    const ids: Record<string, string> = {};
    // Made out of order: the page steps by name, not by when they were added.
    for (const thing of ['Router', 'Camera', 'Speaker']) {
      const row = await call.post<{ id: string }>('/api/v1/things', {
        locationId: loc,
        placeId: shelf.id,
        name: thing,
      });
      ids[thing] = row.id;
    }
    const heading = (n: string) => page.getByRole('heading', { name: n, level: 1 });
    const previous = page.getByRole('button', { name: 'Previous thing' });
    const next = page.getByRole('button', { name: 'Next thing' });

    // A to Z: Camera, Router, Speaker.
    await page.goto(`/t/${ids.Router}`);
    await expect(heading('Router')).toBeVisible();
    await expect(page.getByText('2 of 3')).toBeVisible();
    await axe(page, 'a thing with Previous and Next');
    await next.click();
    await expect(heading('Speaker')).toBeVisible();
    await expect(page.getByText('3 of 3')).toBeVisible();
    await expect(next).toBeDisabled();
    await previous.click();
    await expect(heading('Router')).toBeVisible();
    await previous.click();
    await expect(heading('Camera')).toBeVisible();
    await expect(page.getByText('1 of 3')).toBeVisible();
    await expect(previous).toBeDisabled();

    // The keys: ] is next, [ is previous.
    await page.keyboard.press(']');
    await expect(heading('Router')).toBeVisible();
    await page.keyboard.press('[');
    await expect(heading('Camera')).toBeVisible();

    // Edit the first, then Save and next: saved, and the second opens in its form.
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
    const form = page.getByRole('form', { name: 'Edit Camera' });
    await form.getByRole('textbox', { name: 'Notes' }).fill('Lens cap in the drawer');
    await form.getByRole('button', { name: 'Save and next' }).click();
    await expect(heading('Router')).toBeVisible();
    await expect(page.getByRole('form', { name: 'Edit Router' })).toBeVisible();
    await axe(page, 'the next thing in its form');
    const camera = await call.get<{ notes: string | null }>(`/api/v1/things/${ids.Camera}`);
    expect(camera.notes).toBe('Lens cap in the drawer');
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});
