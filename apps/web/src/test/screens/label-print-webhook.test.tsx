/**
 * Printing a label to the webhook (kept#624): with a webhook set up, "Print" on a thing, a
 * container or a place opens a small sheet (copies, then Print) instead of the batch builder; the
 * browser way stays one tap away. Without a webhook nothing changes. The sheet sends once, says
 * what went wrong in Kept's words and stays open on a failure, and a member who may not open the
 * settings gets it too.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { failLabelWebhook, labelsSent, seedLabelWebhook } from '@/api/label-webhook/mock';
import { labelWebhookPaths } from '@/api/label-webhook/paths';
import { IDS, ownerScenario } from '@/api/mock/fixtures';
import { err } from '@/api/mock/kit';
import { findHeading, pathOf, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 20_000 });

const T = INV_IDS.thing;
const PRINT = labelWebhookPaths.print(IDS.home);
const STATUS = labelWebhookPaths.status(IDS.home);
const CONFIG = labelWebhookPaths.config(IDS.home);

afterEach(() => vi.restoreAllMocks());

/** A scenario with a webhook (and optionally a plain member instead of the owner). */
function withWebhook({ member = false }: { member?: boolean } = {}) {
  const state = ownerScenario();
  seedLabelWebhook(state, IDS.home);
  if (member) {
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'member';
  }
  return state;
}

/** The thing's Label sheet, as the Actions menu opens it. */
async function openLabelSheet(user: Awaited<ReturnType<typeof renderApp>>['user']) {
  await findHeading('Box 3');
  await user.click(await screen.findByRole('button', { name: 'Actions' }));
  await user.click(await screen.findByRole('menuitem', { name: /^Label/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Label' });
  await within(sheet).findByRole('img', { name: /^The label as it prints/ });
  return sheet;
}

/** Print on the thing page, up to the open print sheet. */
async function openPrintSheet(user: Awaited<ReturnType<typeof renderApp>>['user']) {
  const sheet = await openLabelSheet(user);
  await user.click(await within(sheet).findByRole('button', { name: 'Print' }));
  return screen.findByRole('dialog', { name: 'Print label' });
}

describe('Print to the webhook', () => {
  it('print_without_webhook_opens_batch_builder', async () => {
    const { user, router, mock } = await renderApp(`/t/${T.box3}`);
    const sheet = await openLabelSheet(user);
    await user.click(within(sheet).getByRole('link', { name: 'Print' }));
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
    expect(router.state.location.search).toMatchObject({ loc: IDS.home, things: T.box3 });
    expect(screen.queryByRole('dialog', { name: 'Print label' })).toBeNull();
    expect(mock.lastCall('POST', PRINT)).toBeUndefined();
  });

  it('member_without_settings_gets_the_dialog', async () => {
    const { user, mock } = await renderApp(`/t/${T.box3}`, {
      state: withWebhook({ member: true }),
    });
    const dialog = await openPrintSheet(user);
    expect(within(dialog).getByRole('button', { name: 'Print' })).toBeEnabled();
    // The weiche asks the status every member may read, never the admin's configuration.
    expect(mock.lastCall('GET', STATUS)).toBeTruthy();
    expect(mock.lastCall('GET', CONFIG)).toBeUndefined();
  });

  it('shows what is printed and where, never the address', async () => {
    const { user } = await renderApp(`/t/${T.box3}`, { state: withWebhook() });
    const dialog = await openPrintSheet(user);
    expect(within(dialog).getByText('Box 3')).toBeInTheDocument();
    expect(within(dialog).getByText(/To the printer/)).toBeInTheDocument();
    expect(dialog.textContent).not.toContain('labels.example.com');
    expect(within(dialog).getByRole('textbox', { name: 'Copies' })).toHaveValue('1');
  });

  it('dialog_posts_copies: sends the copies, thanks with a toast, closes, marks it printed', async () => {
    const state = withWebhook();
    const box = state.inventory.things.find((t) => t.id === T.box3);
    if (box) box.labelPrinted = false;
    const { user, mock } = await renderApp(`/t/${T.box3}`, { state });
    const dialog = await openPrintSheet(user);
    const chip = () => document.querySelector('[data-variant][aria-label="B0X3AA"]');
    expect(chip()).toHaveAttribute('data-variant', 'quiet');
    const thingReads = () =>
      mock.calls.filter((c) => c.method === 'GET' && c.path === `/api/v1/things/${T.box3}`).length;
    const before = thingReads();
    await user.click(within(dialog).getByRole('button', { name: /^More/ }));
    await user.click(within(dialog).getByRole('button', { name: /^More/ }));
    expect(within(dialog).getByRole('textbox', { name: 'Copies' })).toHaveValue('3');
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    expect(await screen.findByText('3 labels sent to the printer')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Print label' })).toBeNull());
    expect(mock.lastCall('POST', PRINT)?.body).toEqual({
      target: { kind: 'thing', id: T.box3 },
      copies: 3,
    });
    expect(labelsSent(state)).toHaveLength(1);
    // Marked as printed: the thing is read again, so its page drops the "not printed" band.
    await waitFor(() => expect(thingReads()).toBeGreaterThan(before));
    // And Kept shows the label as printed: the amber tape instead of the quiet code.
    await waitFor(() => expect(chip()).toHaveAttribute('data-variant', 'tape'));
    expect(box?.labelPrinted).toBe(true);
  });

  it('a refused label stays unprinted', async () => {
    const state = withWebhook();
    failLabelWebhook(state, 'http_500');
    const box = state.inventory.things.find((t) => t.id === T.box3);
    if (box) box.labelPrinted = false;
    const { user } = await renderApp(`/t/${T.box3}`, { state });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    await within(dialog).findByRole('alert');
    expect(box?.labelPrinted).toBe(false);
  });

  it('the toast and the refresh still happen when the sheet is closed while it sends', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const state = withWebhook();
    const { user, mock } = await renderApp(`/t/${T.box3}`, {
      state,
      setup: (m) =>
        m.on('POST', PRINT, async () => {
          await gate;
          return { ok: true, status: 200 };
        }),
    });
    const dialog = await openPrintSheet(user);
    const thingReads = () =>
      mock.calls.filter((c) => c.method === 'GET' && c.path === `/api/v1/things/${T.box3}`).length;
    const before = thingReads();
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    await within(dialog).findByRole('button', { name: 'Sending…' });
    // The sheet under it goes away while the label is on its way.
    await user.keyboard('{Escape}');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Print label' })).toBeNull());
    release();
    expect(await screen.findByText('1 label sent to the printer')).toBeInTheDocument();
    await waitFor(() => expect(thingReads()).toBeGreaterThan(before));
  });

  it('says "1 label" for one copy', async () => {
    const { user } = await renderApp(`/t/${T.box3}`, { state: withWebhook() });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    expect(await screen.findByText('1 label sent to the printer')).toBeInTheDocument();
  });

  it('copies_bounds: 0 becomes 1, 100 becomes 99, text is not accepted, 99 is fine', async () => {
    const { user, mock } = await renderApp(`/t/${T.box3}`, { state: withWebhook() });
    const dialog = await openPrintSheet(user);
    const copies = within(dialog).getByRole('textbox', { name: 'Copies' });
    expect(within(dialog).getByRole('button', { name: /^Fewer/ })).toBeDisabled();

    await user.clear(copies);
    await user.type(copies, '0');
    await user.tab();
    expect(copies).toHaveValue('1');

    await user.clear(copies);
    await user.type(copies, '100');
    await user.tab();
    expect(copies).toHaveValue('99');
    expect(within(dialog).getByRole('button', { name: /^More/ })).toBeDisabled();

    await user.clear(copies);
    await user.type(copies, 'abc');
    await user.tab();
    expect(copies).not.toHaveValue('abc');

    await user.clear(copies);
    await user.type(copies, '99');
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    await waitFor(() => expect(mock.lastCall('POST', PRINT)).toBeTruthy());
    expect(mock.lastCall('POST', PRINT)?.body).toMatchObject({ copies: 99 });
  });

  it.each([
    ['http_500', /answered 500 and refused the label/],
    ['timeout', /didn't answer in time/],
    ['network', /couldn't reach the receiver/],
  ] as const)('receiver_error_keeps_dialog_open_with_message: %s', async (reason, words) => {
    const state = withWebhook();
    failLabelWebhook(state, reason);
    const { user } = await renderApp(`/t/${T.box3}`, { state });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent("The printer didn't take the label");
    expect(alert).toHaveTextContent(words);
    expect(screen.getByRole('dialog', { name: 'Print label' })).toBeInTheDocument();
    expect(screen.queryByText(/labels? sent to the printer/)).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(dialog.textContent).not.toContain('labels.example.com');
  });

  it('a failure and the copies do not stay for the next time the sheet opens', async () => {
    const state = withWebhook();
    failLabelWebhook(state, 'timeout');
    const { user } = await renderApp(`/t/${T.box3}`, { state });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: /^More/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    await within(dialog).findByRole('alert');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Print label' })).toBeNull());
    const again = await (async () => {
      const sheet = await screen.findByRole('dialog', { name: 'Label' });
      await user.click(within(sheet).getByRole('button', { name: 'Print' }));
      return screen.findByRole('dialog', { name: 'Print label' });
    })();
    expect(within(again).queryByRole('alert')).toBeNull();
    expect(within(again).getByRole('textbox', { name: 'Copies' })).toHaveValue('1');
    expect(within(again).getByRole('button', { name: 'Print' })).toBeEnabled();
  });

  it('Try again sends once more and succeeds when the receiver is back', async () => {
    const state = withWebhook();
    failLabelWebhook(state, 'http_500');
    const { user } = await renderApp(`/t/${T.box3}`, { state });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    await within(dialog).findByRole('alert');
    failLabelWebhook(state, null);
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('1 label sent to the printer')).toBeInTheDocument();
    expect(labelsSent(state)).toHaveLength(1);
  });

  it('label_code_pending says its ID is still being made', async () => {
    const { user } = await renderApp(`/t/${T.box3}`, {
      state: withWebhook(),
      setup: (mock) =>
        mock.on('POST', PRINT, () =>
          err(
            409,
            'label_code_pending',
            "This label has no short code yet, so it can't be printed.",
          ),
        ),
    });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Its ID is still being made. Try again in a moment.');
    expect(screen.getByRole('dialog', { name: 'Print label' })).toBeInTheDocument();
  });

  it('double_press_sends_once', async () => {
    const state = withWebhook();
    const { user } = await renderApp(`/t/${T.box3}`, { state });
    const dialog = await openPrintSheet(user);
    const print = within(dialog).getByRole('button', { name: 'Print' });
    await user.dblClick(print);
    await screen.findByText('1 label sent to the printer');
    expect(labelsSent(state)).toHaveLength(1);
  });

  it('locks the button while it sends', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const state = withWebhook();
    const { user } = await renderApp(`/t/${T.box3}`, {
      state,
      setup: (mock) =>
        mock.on('POST', PRINT, async () => {
          await gate;
          return { ok: true, status: 200 };
        }),
    });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    const busy = await within(dialog).findByRole('button', { name: 'Sending…' });
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    release();
    await screen.findByText('1 label sent to the printer');
  });

  it('print_in_browser_opens_batch_builder', async () => {
    const { user, router } = await renderApp(`/t/${T.box3}`, { state: withWebhook() });
    const dialog = await openPrintSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Print in browser instead' }));
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
    expect(router.state.location.search).toMatchObject({ loc: IDS.home, things: T.box3 });
  });

  it('with "Print the place" off, says nothing about it: the webhook sends the place either way (#695)', async () => {
    localStorage.setItem('kept.labels.place', 'off');
    const { user } = await renderApp(`/t/${T.box3}`, { state: withWebhook() });
    const sheet = await openLabelSheet(user);
    // Print is a button, not the builder's link, once the webhook's status has arrived.
    await within(sheet).findByRole('button', { name: 'Print' });
    expect(within(sheet).queryByText(/The place is left out/)).toBeNull();
    localStorage.removeItem('kept.labels.place');
  });

  it('with "Print the place" off, the preview still draws the place: the webhook sends it (#695)', async () => {
    localStorage.setItem('kept.labels.place', 'off');
    const { user } = await renderApp(`/t/${T.box3}`, { state: withWebhook() });
    const sheet = await openLabelSheet(user);
    await within(sheet).findByRole('button', { name: 'Print' });
    await waitFor(() => expect(sheet.querySelector('[data-slot="label-place"]')).not.toBeNull());
    localStorage.removeItem('kept.labels.place');
  });

  it('download_still_available', async () => {
    const { user } = await renderApp(`/t/${T.box3}`, { state: withWebhook() });
    const sheet = await openLabelSheet(user);
    expect(within(sheet).getByRole('button', { name: 'Download' })).toBeInTheDocument();
  });

  it('place_row_uses_webhook', async () => {
    const state = withWebhook();
    const office = state.inventory.places.find((p) => p.id === INV_IDS.place.office);
    if (office) office.labelPrinted = false;
    const { user, mock } = await renderApp(`/p/${INV_IDS.place.office}`, { state });
    await findHeading('Office');
    const chip = () => document.querySelector('[data-variant][aria-label="R00M4K"]');
    expect(chip()).toHaveAttribute('data-variant', 'quiet');
    await user.click(await screen.findByRole('button', { name: /^Print its label/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Print label' });
    expect(within(dialog).getByText('Office')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Print' }));
    expect(await screen.findByText('1 label sent to the printer')).toBeInTheDocument();
    expect(mock.lastCall('POST', PRINT)?.body).toEqual({
      target: { kind: 'place', id: INV_IDS.place.office },
      copies: 1,
    });
    await waitFor(() => expect(chip()).toHaveAttribute('data-variant', 'tape'));
  });

  it('place_row_without_webhook_still_opens_batch_builder', async () => {
    const { user, router } = await renderApp(`/p/${INV_IDS.place.office}`);
    await findHeading('Office');
    await user.click(await screen.findByRole('button', { name: /^Print its label/ }));
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
    expect(screen.queryByRole('dialog', { name: 'Print label' })).toBeNull();
  });

  it('a press before the status has arrived waits for it, instead of taking the old way', async () => {
    let answer: () => void = () => {};
    const slow = new Promise<void>((r) => {
      answer = r;
    });
    const state = withWebhook();
    const { user, router } = await renderApp(`/p/${INV_IDS.place.office}`, {
      state,
      setup: (mock) =>
        mock.on('GET', STATUS, async () => {
          await slow;
          return { configured: true };
        }),
    });
    await findHeading('Office');
    const here = pathOf(router);
    await user.click(await screen.findByRole('button', { name: /^Print its label/ }));
    // Still waiting: neither the builder nor the sheet yet.
    expect(pathOf(router)).toBe(here);
    answer();
    expect(await screen.findByRole('dialog', { name: 'Print label' })).toBeInTheDocument();
    expect(pathOf(router)).toBe(here);
  });

  it('a press on the thing before the status has arrived waits for it and opens the sheet', async () => {
    let answer: () => void = () => {};
    const slow = new Promise<void>((r) => {
      answer = r;
    });
    const { user, router } = await renderApp(`/t/${T.box3}`, {
      state: withWebhook(),
      setup: (mock) =>
        mock.on('GET', STATUS, async () => {
          await slow;
          return { configured: true };
        }),
    });
    const sheet = await openLabelSheet(user);
    const here = pathOf(router);
    await user.click(within(sheet).getByRole('link', { name: 'Print' }));
    expect(pathOf(router)).toBe(here);
    answer();
    expect(await screen.findByRole('dialog', { name: 'Print label' })).toBeInTheDocument();
    expect(pathOf(router)).toBe(here);
  });

  it("a Ctrl-click on the link is the browser's, not taken over while the status is on its way", async () => {
    let answer: () => void = () => {};
    const slow = new Promise<void>((r) => {
      answer = r;
    });
    const { user } = await renderApp(`/t/${T.box3}`, {
      state: withWebhook(),
      setup: (mock) =>
        mock.on('GET', STATUS, async () => {
          await slow;
          return { configured: true };
        }),
    });
    const sheet = await openLabelSheet(user);
    await user.keyboard('{Control>}');
    await user.click(within(sheet).getByRole('link', { name: 'Print' }));
    await user.keyboard('{/Control}');
    answer();
    // The status arrives and Print becomes the button; nothing opened by itself.
    await within(sheet).findByRole('button', { name: 'Print' });
    expect(screen.queryByRole('dialog', { name: 'Print label' })).toBeNull();
  });

  it('a viewer never asks whether there is a webhook', async () => {
    const state = withWebhook();
    const home = state.locations.find((l) => l.id === IDS.home);
    if (home) home.role = 'viewer';
    const { user, mock, router } = await renderApp(`/p/${INV_IDS.place.office}`, { state });
    await findHeading('Office');
    // Whatever the row does for a viewer, it neither asks about the webhook nor opens the sheet.
    const row = screen.queryByRole('button', { name: /^Print its label/ });
    if (row) {
      await user.click(row);
      await waitFor(() => expect(pathOf(router)).toBe('/labels'));
    }
    expect(mock.calls.some((c) => c.path === STATUS)).toBe(false);
    expect(screen.queryByRole('dialog', { name: 'Print label' })).toBeNull();
  });

  it('a press before the status has arrived goes to the builder when there is no webhook', async () => {
    let answer: () => void = () => {};
    const slow = new Promise<void>((r) => {
      answer = r;
    });
    const { user, router } = await renderApp(`/t/${T.box3}`, {
      setup: (mock) =>
        mock.on('GET', STATUS, async () => {
          await slow;
          return { configured: false };
        }),
    });
    const sheet = await openLabelSheet(user);
    const here = pathOf(router);
    await user.click(within(sheet).getByRole('link', { name: 'Print' }));
    expect(pathOf(router)).toBe(here);
    answer();
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
  });

  it('Label everything here stays the batch builder, with a webhook too', async () => {
    const { user, router } = await renderApp(`/p/${INV_IDS.place.office}`, {
      state: withWebhook(),
    });
    await findHeading('Office');
    await user.click(await screen.findByRole('button', { name: /^Label everything here/ }));
    await waitFor(() => expect(pathOf(router)).toBe('/labels'));
  });
});
