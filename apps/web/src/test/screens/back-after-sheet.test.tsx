/**
 * Back after a window was closed, in the browser's own history (the other screen tests keep theirs
 * in memory, apart from the entry an open window adds): the page before shows, and the window
 * never opens again (#821).
 */
import { createBrowserHistory } from '@tanstack/react-router';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { IDS } from '@/api/mock/fixtures';
import { paths } from '@/api/paths';
import { findHeading, pathOf, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 30_000 });

const settle = () => act(() => new Promise((r) => setTimeout(r, 80)));
const back = async () => {
  window.history.back();
  await settle();
};
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

/** `path`, reached from Settings. */
async function from(path: string) {
  window.history.pushState(null, '', '/settings');
  const app = await renderApp('/settings', { history: createBrowserHistory() });
  await findHeading('Settings');
  await act(() => app.router.navigate({ to: path } as never));
  return app;
}

afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
});

describe('Back after a window was closed', () => {
  it.each(['Move', 'Label', 'Change lifecycle…'])(
    'a thing: %s from Actions, closed with Escape',
    async (action) => {
      const { user } = await from(`/t/${INV_IDS.thing.drill}`);
      await findHeading(/Bosch drill/);
      await settle();
      const thing = window.location.pathname;
      await user.click(await screen.findByRole('button', { name: 'Actions' }));
      await user.click(await screen.findByRole('menuitem', { name: action }));
      await screen.findByRole('dialog');
      await settle();
      await user.keyboard('{Escape}');
      await noDialog();
      await settle();
      expect(window.location.pathname + window.location.search).toBe(thing);
      await back();
      expect(window.location.pathname).toBe('/settings');
      expect(screen.queryByRole('dialog')).toBeNull();
    },
  );

  it('a thing: Back while Move is open closes it and stays on the thing', async () => {
    const { user } = await from(`/t/${INV_IDS.thing.drill}`);
    await findHeading(/Bosch drill/);
    await settle();
    const thing = window.location.pathname;
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move' }));
    await screen.findByRole('dialog');
    await settle();
    await back();
    await noDialog();
    expect(window.location.pathname).toBe(thing);
    await back();
    expect(window.location.pathname).toBe('/settings');
  });

  it("a thing's link with ?sheet=move: closed, Back doesn't open it again", async () => {
    const { user } = await from(`/t/${INV_IDS.thing.drill}?sheet=move`);
    await screen.findByRole('dialog');
    await settle();
    await user.keyboard('{Escape}');
    await noDialog();
    await settle();
    await back();
    expect(window.location.pathname).toBe('/settings');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  /**
   * A browser takes a moment to step back over a closed window's entry: `ms` here, or when `first`
   * says for the first step. Steps land one after the other (jsdom makes two at once a single one).
   * The answers from `path` come once the first step has started.
   */
  function slowSteps(ms: number, path: string, first?: (land: () => void) => void) {
    const stepBack = window.history.back.bind(window.history);
    const steps = vi.spyOn(window.history, 'back');
    let last = Promise.resolve();
    const stepping = new Promise<void>((started) => {
      steps.mockImplementation(() => {
        started();
        const isFirst = steps.mock.calls.length === 1;
        last = last.then(
          () =>
            new Promise<void>((landed) => {
              const land = () => {
                window.addEventListener('popstate', () => landed(), { once: true });
                stepBack();
              };
              if (first && isFirst) first(land);
              else setTimeout(land, ms);
            }),
        );
      });
    });
    const answers = window.fetch;
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      const answer = await answers(...args);
      if (String(args[0]).endsWith(path)) await stepping;
      return answer;
    });
    return steps;
  }
  const conflict = (error: string, code: string, details: object) =>
    new Response(JSON.stringify({ error, code, ...details }), {
      status: 409,
      headers: { 'content-type': 'application/json' },
    });
  const later = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

  it('Move to Trash, answered while the confirm window steps back: the place shows (#827)', async () => {
    const { user, router } = await from(`/t/${INV_IDS.thing.drill}`);
    await findHeading(/Bosch drill/);
    await settle();
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Trash' }));
    const confirm = await screen.findByRole('alertdialog');
    await settle();
    const steps = slowSteps(40, '/trash');
    try {
      await user.click(within(confirm).getByRole('button', { name: 'Move to Trash' }));
      await waitFor(() => expect(pathOf(router)).toMatch(/^\/p\//));
      await later(150);
      expect(steps).toHaveBeenCalled();
      expect(window.location.pathname).toMatch(/^\/p\//);
    } finally {
      steps.mockRestore();
    }
  });

  it('a box with someone, trashed with what is in it: the place shows, not the page before', async () => {
    const { user, mock, router } = await from(`/t/${INV_IDS.thing.box3}`);
    await findHeading('Box 3');
    await settle();
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) =>
      String(args[0]).endsWith('/trash') && !String(args[1]?.body).includes('onLoan')
        ? conflict('It is with Sam.', 'on_loan', { with: { person: 'Sam', name: 'Box 3' } })
        : mock.fetch(...args),
    );
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Trash' }));
    const sheet = await screen.findByRole('dialog', { name: 'Box 3 has things in it' });
    await settle();
    await user.click(within(sheet).getByRole('button', { name: 'Trash them with it' }));
    const ask = await screen.findByRole('alertdialog', { name: /This is with .*Sam/ });
    await settle();
    // The worst moment for the first step to land: the sheet under the question has just closed (it
    // stops listening for Back), and its own timer is yet to run. Else it lands soon after.
    const steps = slowSteps(40, '/trash', (land) => {
      const now = () => {
        clearTimeout(soon);
        letGo.mockRestore();
        land();
      };
      const soon = setTimeout(now, 100);
      const remove = window.removeEventListener.bind(window);
      const letGo = vi
        .spyOn(window, 'removeEventListener')
        .mockImplementation((type: string, listener: EventListenerOrEventListenerObject) => {
          remove(type, listener);
          if (type === 'popstate') now();
        });
    });
    try {
      await user.click(within(ask).getByRole('button', { name: 'Move to Trash anyway' }));
      await waitFor(() => expect(pathOf(router)).toMatch(/^\/p\//));
      await later(200);
      expect(window.location.pathname).toMatch(/^\/p\//);
      expect(pathOf(router)).toMatch(/^\/p\//);
    } finally {
      steps.mockRestore();
    }
  });

  it('Convert to a room or spot: the second question stays open, and then the place shows', async () => {
    const { user, mock, router } = await from(`/t/${INV_IDS.thing.box3}`);
    await findHeading('Box 3');
    await settle();
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) =>
      String(args[0]).endsWith('/convert-to-place') && !String(args[1]?.body).includes('discard')
        ? conflict('It would lose some of it.', 'conflict', {
            reason: 'discards',
            discards: ['tags'],
          })
        : mock.fetch(...args),
    );
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Convert to a room or spot' }));
    const first = await screen.findByRole('alertdialog', { name: /^Turn Box 3 into/ });
    await settle();
    const steps = slowSteps(40, '/convert-to-place');
    try {
      await user.click(within(first).getByRole('button', { name: 'Convert' }));
      await screen.findByRole('alertdialog', { name: 'Convert and lose these?' });
      await later(150);
      const second = screen.getByRole('alertdialog', { name: 'Convert and lose these?' });
      await user.click(within(second).getByRole('button', { name: 'Convert anyway' }));
      await waitFor(() => expect(pathOf(router)).toBe('/p/B0X3AA'));
      await later(150);
      expect(window.location.pathname).toBe('/p/B0X3AA');
    } finally {
      steps.mockRestore();
    }
  });

  it('Delete a location, answered while the window steps back: Home shows (#872)', async () => {
    const { user, mock, router } = await from(`/settings/location/${IDS.garage}/general`);
    await user.click(await screen.findByRole('button', { name: 'Delete Garage…' }));
    const sheet = await screen.findByRole('dialog', { name: 'Delete Garage?' });
    await user.type(within(sheet).getByRole('textbox', { name: /to confirm$/ }), 'Garage');
    await settle();
    const steps = slowSteps(40, '/locations?limit=200');
    try {
      await user.click(within(sheet).getByRole('button', { name: 'Delete Garage' }));
      await waitFor(() => expect(pathOf(router)).toBe('/'));
      await later(150);
      expect(window.location.pathname).toBe('/');
      expect(pathOf(router)).toBe('/');
      expect(steps).toHaveBeenCalledTimes(1);
      expect(mock.lastCall('DELETE', paths.location(IDS.garage))).toBeDefined();
    } finally {
      steps.mockRestore();
    }
  });

  it('Export: a location, closed with Escape', async () => {
    const { user } = await from('/settings/export');
    await user.click(await screen.findByRole('button', { name: 'Export a location' }));
    await screen.findByRole('dialog', { name: 'Export a location' });
    await settle();
    await user.keyboard('{Escape}');
    await noDialog();
    await settle();
    await back();
    expect(window.location.pathname).toBe('/settings');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
