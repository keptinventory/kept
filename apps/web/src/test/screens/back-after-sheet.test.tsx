/**
 * Back after a window was closed, in the browser's own history (the other screen tests keep theirs
 * in memory, apart from the entry an open window adds): the page before shows, and the window
 * never opens again (#821).
 */
import { createBrowserHistory } from '@tanstack/react-router';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';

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
