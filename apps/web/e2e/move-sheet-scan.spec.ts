/**
 * The move sheet's clear buttons and "Scan a label" (#575), end to end against the real server
 * (the `homebox` instance, e2e/instances.ts, on the `households` seed). Each attempt makes a
 * location of its own through the API, Shelf A holding a Drill case and an empty Shelf B, and
 * deletes it at the end:
 *
 * - the × in "Room, spot or box" empties it, keeps the focus and opens the list;
 * - "Scan a label", then "Type the code" (the browser's camera is Chromium's fake one, which shows
 *   no label): the thing's own code says why and changes nothing; Shelf B's code fills the target,
 *   and Move here moves it there.
 *
 * Every state is checked with axe (nothing above "minor"). On a phone, in English, German and
 * French, the emptied place picker's placeholder fits whole beside Scan a label (nothing is cut
 * short on a phone).
 *
 *   KEPT_E2E_INSTANCES=homebox pnpm --filter @kept/web exec playwright test move-sheet-scan.spec.ts
 */
import { test } from '@playwright/test';
import { HOMEBOX_INSTANCE } from './instances';
import { attemptName, axe, expect, IBRAHIM, people } from './tls-people';

const { BASE, person, api, dropLocation } = people(HOMEBOX_INSTANCE);

test.use({ baseURL: BASE, ignoreHTTPSErrors: true });

type Node = { id: string; parentId: string | null; name: string };

test('the move sheet clears a picker and takes its target from a scanned label', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const name = attemptName('Scan Road');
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
      rooms: ['Shelf A', 'Shelf B'],
    });
    loc = made.id;
    const { places } = await call.get<{ places: Node[] }>(`/api/v1/locations/${loc}/places`);
    const room = (n: string) => places.find((p) => p.name === n && p.parentId === null) as Node;
    // A place gets its code when its label is made: a sheet of Shelf B's label.
    await call.post('/api/v1/labels/batches', {
      locationId: loc,
      kind: 'places',
      placeIds: [room('Shelf B').id],
      stock: 'a4_24_70x37',
    });
    const shelfB = await call.get<{ id: string; shortCode: string | null }>(
      `/api/v1/places/${room('Shelf B').id}`,
    );
    expect(shelfB.shortCode, 'Shelf B has a code').toBeTruthy();
    const drill = await call.post<{ id: string; shortCode: string | null }>('/api/v1/things', {
      locationId: loc,
      placeId: room('Shelf A').id,
      name: 'Drill case',
    });
    expect(drill.shortCode, 'the drill case has a code').toBeTruthy();

    await page.goto(`/t/${drill.id}?sheet=move`);
    const dialog = page.getByRole('dialog', { name: /^Move Drill case/ });
    const target = dialog.getByRole('combobox', { name: 'Room, spot or box' });
    await expect(target).toHaveValue('Shelf A');
    await axe(page, 'the move sheet');

    // The ×: empty, focused, and the list open for the next keystrokes.
    await dialog.getByRole('button', { name: 'Clear the place' }).click();
    await expect(target).toHaveValue('');
    await expect(target).toBeFocused();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');

    // Its own label: said, and nothing changes.
    await dialog.getByRole('button', { name: 'Scan a label' }).click();
    await dialog.getByRole('button', { name: 'Type the code' }).click();
    const code = dialog.getByRole('textbox', { name: 'Code on the label' });
    await code.fill(drill.shortCode ?? '');
    await dialog.getByRole('button', { name: 'Find' }).click();
    await expect(dialog.getByText("A thing can't go inside itself.")).toBeVisible();
    await expect(target).toHaveValue('');

    // Shelf B's label: the target, and Move here moves it.
    await code.fill(shelfB.shortCode ?? '');
    await dialog.getByRole('button', { name: 'Find' }).click();
    await expect(target).toHaveValue('Shelf B');
    await axe(page, 'the move sheet after a scan');
    await dialog.getByRole('button', { name: 'Move here' }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(
        async () =>
          (await call.get<{ placeId: string | null }>(`/api/v1/things/${drill.id}`)).placeId,
      )
      .toBe(room('Shelf B').id);
  } finally {
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});

test('on a phone the empty place picker shows its whole placeholder, in en, de and fr', async ({
  browser,
}) => {
  test.skip(test.info().project.name !== 'phone', 'the phone width is the tight one');
  test.setTimeout(180_000);
  const name = attemptName('Narrow Road');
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
      rooms: ['Shelf A'],
    });
    loc = made.id;
    const { places } = await call.get<{ places: Node[] }>(`/api/v1/locations/${loc}/places`);
    const shelf = places.find((p) => p.name === 'Shelf A') as Node;
    const lamp = await call.post<{ id: string }>('/api/v1/things', {
      locationId: loc,
      placeId: shelf.id,
      name: 'Lamp',
    });
    // localStorage is the app origin's: be on it first.
    await page.goto(`/t/${lamp.id}`);
    for (const locale of ['en', 'de', 'fr']) {
      await page.evaluate((l) => localStorage.setItem('kept.locale', l), locale);
      await page.goto(`/t/${lamp.id}?sheet=move`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      const dialog = page.getByRole('dialog');
      const box = dialog.locator('input[role="combobox"]').last();
      await expect(box).toHaveValue('Shelf A');
      // The place's own clear (the last one: Location's comes first).
      await dialog.locator('[data-slot="combobox-clear"]').last().click();
      await expect(box).toHaveValue('');
      await page.keyboard.press('Escape');
      const fit = await box.evaluate((el: HTMLInputElement) => {
        const cs = getComputedStyle(el);
        const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        return {
          text: ctx.measureText(el.placeholder).width,
          room:
            el.clientWidth -
            Number.parseFloat(cs.paddingInlineStart) -
            Number.parseFloat(cs.paddingInlineEnd),
        };
      });
      expect(fit.text, `${locale}: ${JSON.stringify(fit)}`).toBeLessThanOrEqual(fit.room);
    }
  } finally {
    await page.evaluate(() => localStorage.removeItem('kept.locale')).catch(() => {});
    await dropLocation(page, { id: loc, name });
    await context.close();
  }
});
