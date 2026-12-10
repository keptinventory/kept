/**
 * Printing a label to the webhook, against the real server (kept#624): a receiver of the test's
 * own (a plain HTTP server on 127.0.0.1, which Kept may reach once the instance allows private
 * addresses) takes the label, and the sheet in the browser does what the design says.
 *
 * 1. A thing's Print opens the sheet; three copies arrive as one raw JSON body with `copies: 3`,
 *    the sheet closes and a toast says so.
 * 2. A place's "Print its label" does the same, for a place.
 * 3. A receiver that answers 500: the sheet stays open and says so in Kept's words, never the
 *    receiver's address; "Try again" sends the label once the receiver is back.
 * 4. "Print in browser instead" opens the batch builder for the same thing.
 * 5. Phone only: on a screen 320 px high (as with the keyboard up), the copies field and the Print
 *    button are inside the visible screen.
 *
 *   KEPT_E2E_INSTANCES=labelWebhook pnpm --filter @kept/web exec playwright test label-webhook.spec.ts
 *
 * Each project (phone, desktop) makes a location of its own, so the two never share a webhook.
 * Names are invented.
 */
import { existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { INSTANCES, stateDirOf, urlOf } from './instances';

const INSTANCE = INSTANCES.labelWebhook;
const BASE = urlOf(INSTANCE);
const PASSWORD = 'kept-seed-password';
const ADMIN = 'ibrahim@kept.test';

test.use({ baseURL: BASE });
test.describe.configure({ mode: 'serial' });

// ---------------------------------------------------------------------------------------------
// The receiver: records every body it is sent, answers 200 or, when told, 500.

type Received = { raw: string; headers: http.IncomingHttpHeaders };

function receiver() {
  const got: Received[] = [];
  let status = 200;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      got.push({ raw: Buffer.concat(chunks).toString('utf8'), headers: req.headers });
      res.statusCode = status;
      res.setHeader('content-type', 'text/plain');
      res.end(status === 200 ? 'ok' : 'receiver-private-failure-text');
    });
  });
  return {
    got,
    answer: (code: number) => {
      status = code;
    },
    start: () =>
      new Promise<number>((resolve) =>
        server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
      ),
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

// ---------------------------------------------------------------------------------------------
// Sessions: one sign-in per run, reused.

const stateDir = path.join(stateDirOf(INSTANCE), 'sessions');

async function storageFor(browser: Browser, login: string): Promise<string> {
  const file = path.join(stateDir, `${login}.json`);
  if (existsSync(file)) return file;
  mkdirSync(stateDir, { recursive: true });
  const ctx = await browser.newContext({ baseURL: BASE });
  const page = await ctx.newPage();
  await page.goto('/signin');
  await page.getByLabel('Email or username', { exact: true }).fill(login);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await ctx.storageState({ path: file });
  await ctx.close();
  return file;
}

async function person(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const use = test.info().project.use;
  const context = await browser.newContext({
    baseURL: BASE,
    storageState: await storageFor(browser, ADMIN),
    viewport: use.viewport ?? { width: 1280, height: 800 },
    isMobile: use.isMobile ?? false,
    hasTouch: use.hasTouch ?? false,
    timezoneId: 'Africa/Cairo',
    locale: 'en-GB',
  });
  return { context, page: await context.newPage() };
}

const send = async (page: Page, method: string, url: string, data?: unknown) => {
  const res = await page.request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: { origin: BASE },
  });
  expect(res.ok(), `${method} ${url}: ${await res.text()}`).toBe(true);
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as Record<string, unknown>;
};

/** The label's short code, once the server has made it (a new thing's takes a moment). */
async function codeOf(page: Page, kind: 'things' | 'places', id: string): Promise<string> {
  let code = '';
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get(`/api/v1/${kind}/${id}`)).json()) as {
          shortCode?: string | null;
        };
        code = body.shortCode ?? '';
        return code;
      },
      { timeout: 20_000 },
    )
    .not.toBe('');
  return code;
}

// ---------------------------------------------------------------------------------------------

/** A picture of the page for a person to look at, when KEPT_E2E_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  const dir = process.env.KEPT_E2E_SHOTS;
  if (dir)
    await page.screenshot({ path: path.join(dir, `${test.info().project.name}-${name}.png`) });
}

const rx = receiver();
let loc = '';
let thing = { id: '', name: '', code: '' };
let place = { id: '', name: '', code: '' };

test.beforeAll(async ({ browser }) => {
  const port = await rx.start();
  const { context, page } = await person(browser);
  const tag = `${test.info().project.name} ${Date.now() % 100000}`;
  // The receiver is on this machine: the instance has to allow a private address.
  await send(page, 'PUT', '/api/v1/admin/settings', { ssrfAllowPrivate: true });
  const made = await send(page, 'POST', '/api/v1/locations', {
    name: `Print ${tag}`,
    kind: 'home',
    preset: 'essentials',
    timezone: 'Africa/Cairo',
    currency: 'EGP',
    rooms: [],
  });
  loc = made.id as string;
  await send(page, 'POST', `/api/v1/locations/${loc}/modules`, { module: 'labels', enabled: true });
  const room = await send(page, 'POST', `/api/v1/locations/${loc}/places`, {
    name: `Workshop ${tag}`,
    kindKey: 'zone',
  });
  place = { id: room.id as string, name: `Workshop ${tag}`, code: '' };
  const t = await send(page, 'POST', '/api/v1/things', {
    locationId: loc,
    placeId: place.id,
    name: `Cordless drill ${tag}`,
  });
  thing = { id: t.id as string, name: `Cordless drill ${tag}`, code: '' };
  thing.code = await codeOf(page, 'things', thing.id);
  // A place gets its code when it is first labelled; ask for it the way the page does.
  await send(page, 'POST', `/api/v1/places/${place.id}/label`);
  place.code = await codeOf(page, 'places', place.id);
  await send(page, 'PUT', `/api/v1/locations/${loc}/label-webhook`, {
    url: `http://127.0.0.1:${port}/print`,
    params: { printer: 'bench' },
  });
  await context.close();
});

test.afterAll(async () => {
  await rx.stop();
});

test.beforeEach(() => {
  rx.got.length = 0;
  rx.answer(200);
});

/** Print on the thing's page: the Label card from md up, the Label sheet from the menu on a phone. */
async function openThingPrint(page: Page) {
  await page.goto(`/t/${thing.id}`);
  await expect(page.getByRole('heading', { name: thing.name }).first()).toBeVisible();
  if (test.info().project.name === 'phone') {
    await page.getByRole('button', { name: 'Actions' }).click();
    await page.getByRole('menuitem', { name: /^Label/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Label' });
    await sheet.getByRole('button', { name: 'Print', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Print', exact: true }).click();
  }
  const dialog = page.getByRole('dialog', { name: 'Print label' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openPlacePrint(page: Page) {
  await page.goto(`/p/${place.id}`);
  await expect(page.getByRole('heading', { name: place.name }).first()).toBeVisible();
  await page.getByRole('button', { name: /^Print its label/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Print label' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('a thing: three copies reach the receiver as one label, the sheet closes and says so', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  const dialog = await openThingPrint(page);
  // Not printed yet: the quiet code. Printed: the amber tape (IdChip's two variants).
  const chip = (variant: 'quiet' | 'tape') =>
    page.locator(`[data-variant="${variant}"][aria-label="${thing.code}"]`);
  await expect(chip('quiet').first()).toBeAttached();
  await expect(dialog.getByText(thing.name)).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Copies' })).toHaveValue('1');
  // The sheet has settled: its entrance animation is over.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))),
  );
  await shot(page, 'open');
  await dialog.getByRole('button', { name: /^More/ }).click();
  await dialog.getByRole('button', { name: /^More/ }).click();
  await dialog.getByRole('button', { name: 'Print', exact: true }).click();
  await expect(page.getByText('3 labels sent to the printer')).toBeVisible();
  await expect(dialog).toBeHidden();
  // Kept holds it as printed now: the thing says so, and so does the page.
  await expect
    .poll(
      async () =>
        (
          (await (await page.request.get(`/api/v1/things/${thing.id}`)).json()) as {
            labelPrinted: boolean;
          }
        ).labelPrinted,
    )
    .toBe(true);
  await expect(chip('tape').first()).toBeAttached();

  expect(rx.got).toHaveLength(1);
  const body = JSON.parse(rx.got[0]?.raw ?? '{}') as Record<string, unknown>;
  expect(body).toMatchObject({
    event: 'label.print',
    kind: 'thing',
    id: thing.id,
    short_code: thing.code,
    name: thing.name,
    copies: 3,
    params: { printer: 'bench' },
  });
  await context.close();
});

test('a place: "Print its label" sends the place', async ({ browser }) => {
  const { context, page } = await person(browser);
  const dialog = await openPlacePrint(page);
  await expect(dialog.getByText(place.name)).toBeVisible();
  await dialog.getByRole('button', { name: 'Print', exact: true }).click();
  await expect(page.getByText('1 label sent to the printer')).toBeVisible();
  await expect
    .poll(
      async () =>
        (
          (await (await page.request.get(`/api/v1/places/${place.id}`)).json()) as {
            labelPrinted: boolean;
          }
        ).labelPrinted,
    )
    .toBe(true);
  await expect(
    page.locator(`[data-variant="tape"][aria-label="${place.code}"]`).first(),
  ).toBeAttached();
  expect(rx.got).toHaveLength(1);
  expect(JSON.parse(rx.got[0]?.raw ?? '{}')).toMatchObject({
    event: 'label.print',
    kind: 'place',
    id: place.id,
    short_code: place.code,
    copies: 1,
  });
  await context.close();
});

test('a receiver that refuses: the sheet stays open and says so, never the address; Try again works', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  const dialog = await openThingPrint(page);
  rx.answer(500);
  await dialog.getByRole('button', { name: 'Print', exact: true }).click();
  const alert = dialog.getByRole('alert');
  await expect(alert).toContainText("The printer didn't take the label");
  await expect(alert).toContainText('answered 500');
  await expect(dialog).toBeVisible();
  await shot(page, 'error');
  const shown = (await dialog.textContent()) ?? '';
  expect(shown).not.toContain('127.0.0.1');
  expect(shown).not.toContain('receiver-private-failure-text');

  rx.answer(200);
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('1 label sent to the printer')).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(rx.got.map((g) => JSON.parse(g.raw).copies)).toEqual([1, 1]);
  await context.close();
});

test('"Print in browser instead" opens the batch builder for the same thing', async ({
  browser,
}) => {
  const { context, page } = await person(browser);
  const dialog = await openThingPrint(page);
  await dialog.getByRole('button', { name: 'Print in browser instead' }).click();
  await expect(page).toHaveURL(new RegExp(`/labels\\?.*things=${thing.id}`));
  expect(rx.got).toHaveLength(0);
  await context.close();
});

test('with the screen as short as one with the keyboard open, copies and Print stay reachable', async ({
  browser,
}) => {
  test.skip(test.info().project.name !== 'phone', 'a phone matter');
  const { context, page } = await person(browser);
  const dialog = await openThingPrint(page);
  await page.setViewportSize({ width: 375, height: 320 });
  const copies = dialog.getByRole('textbox', { name: 'Copies' });
  await copies.focus();
  const print = dialog.getByRole('button', { name: 'Print', exact: true });
  for (const el of [copies, print]) {
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? -1) >= 0).toBe(true);
    expect((box?.y ?? 0) + (box?.height ?? 0) <= 320).toBe(true);
  }
  await expect(dialog.getByRole('button', { name: /^More/ })).toBeVisible();
  await shot(page, 'short');
  await context.close();
});
