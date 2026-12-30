/**
 * "Leave without saving?" on a page with something to lose, over the browser's own history: after
 * Stay the page is still there with what was typed in it, whichever way the person was leaving.
 */
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { entriesOff } from '@/components/ui/close-on-back';
import { useConfirm } from '@/components/ui/confirm';
import { renderUI } from '@/test/render';
import { useAskBeforeLeaving } from './ask-before-leaving';

function Table() {
  const confirm = useConfirm();
  const [text, setText] = useState('');
  useAskBeforeLeaving({
    hasUnsaved: () => text !== '',
    leaves: (current, next) => current.pathname !== next.pathname,
    ask: () => confirm({ title: 'Leave?', confirmLabel: 'Leave', cancelLabel: 'Stay' }),
  });
  return (
    <label>
      Name
      <input value={text} onChange={(e) => setText(e.target.value)} />
    </label>
  );
}

let history: RouterHistory;
/** Three pages, opened in this order: the list, the table, and what came after it. */
async function open() {
  window.history.replaceState(null, '', '/list');
  history = createBrowserHistory();
  const root = createRootRoute({ component: Outlet });
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    history,
    routeTree: root.addChildren([
      page('/list', () => <p>The list</p>),
      page('/table', Table),
      page('/after', () => <p>What came after</p>),
    ]),
  });
  const { user } = await renderUI(<RouterProvider router={router as never} />);
  const go = (to: string) => act(() => router.navigate({ to } as never));
  await go('/table');
  await go('/after');
  await act(async () => window.history.back());
  await user.type(await screen.findByLabelText('Name'), 'Lamp');
  /** Not waited for: it is answered first. */
  const press = (to: string) => void router.navigate({ to } as never);
  return { user, press };
}
const answer = async (user: { click: (el: Element) => Promise<void> }, name: string) => {
  await user.click(await screen.findByRole('button', { name }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await act(() => entriesOff());
};
const stillThere = () => {
  expect(window.location.pathname).toBe('/table');
  expect(screen.getByLabelText('Name')).toHaveValue('Lamp');
};

afterEach(async () => {
  cleanup();
  await entriesOff();
  await new Promise((r) => setTimeout(r, 0));
  history.destroy();
  window.history.replaceState(null, '', '/');
});

describe('useAskBeforeLeaving', () => {
  it('Back asks with the page still there, and Stay keeps it, however often (#860)', async () => {
    const { user } = await open();
    for (const _ of [1, 2]) {
      await act(async () => window.history.back());
      expect(await screen.findByRole('alertdialog', { name: 'Leave?' })).toBeInTheDocument();
      stillThere();
      await answer(user, 'Stay');
      stillThere();
    }
  });

  it('Back, then Leave, goes to the page before in one press', async () => {
    const { user } = await open();
    await act(async () => window.history.back());
    await answer(user, 'Leave');
    expect(await screen.findByText('The list')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/list');
  });

  it('Forward asks too, and Stay keeps the page', async () => {
    const { user } = await open();
    await act(async () => window.history.forward());
    await answer(user, 'Stay');
    stillThere();
  });

  it('Forward, then Leave, goes to the page ahead', async () => {
    const { user } = await open();
    await act(async () => window.history.forward());
    await answer(user, 'Leave');
    expect(await screen.findByText('What came after')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/after');
  });

  it('a link asks where it is', async () => {
    const { user, press } = await open();
    press('/list');
    await answer(user, 'Stay');
    stillThere();
    press('/list');
    await answer(user, 'Leave');
    expect(await screen.findByText('The list')).toBeInTheDocument();
  });

  it('nothing to lose, nothing asked', async () => {
    const { user } = await open();
    await user.clear(screen.getByLabelText('Name'));
    await act(async () => window.history.back());
    expect(await screen.findByText('The list')).toBeInTheDocument();
  });
});
