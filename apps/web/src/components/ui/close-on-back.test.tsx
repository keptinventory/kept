/**
 * Back closes the top sheet first: CloseOnBack inside the sheets and dialogs.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sheet } from '@/components/places/sheet';
import { renderUI } from '@/test/render';
import { entriesOff } from './close-on-back';

function Harness({ nested = false }: { nested?: boolean }) {
  const [open, setOpen] = useState(true);
  const [inner, setInner] = useState(nested);
  return (
    <>
      <p>{open ? 'outer open' : 'outer closed'}</p>
      <Sheet isOpen={open} onOpenChange={setOpen} title="Filters">
        <p>{inner ? 'inner open' : 'inner closed'}</p>
        <Sheet isOpen={inner} onOpenChange={setInner} title="Person">
          <p>picking</p>
        </Sheet>
      </Sheet>
    </>
  );
}

const back = (state: unknown) =>
  act(() => {
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  });

// Each case's sheets close inside it, not in the next one: a sheet still open at the end takes its
// entry back off on a later task (and jsdom's history.back() traverses on another), which would
// otherwise land after the next case's spy and entry (the "back called 1 times" flake, PR #75).
afterEach(async () => {
  cleanup();
  await entriesOff();
  await new Promise((r) => setTimeout(r, 0));
  window.history.replaceState(null, '');
});

describe('CloseOnBack', () => {
  it('an open sheet holds a history entry of its own, and Back closes it', async () => {
    const before = window.history.length;
    await renderUI(<Harness />);
    expect(await screen.findByRole('dialog', { name: 'Filters' })).toBeInTheDocument();
    expect(window.history.length).toBe(before + 1);
    expect(window.history.state).toMatchObject({ keptSheet: 1 });
    await back(null);
    await waitFor(() => expect(screen.getByText('outer closed')).toBeInTheDocument());
  });

  it('with sheets stacked, Back closes only the top one', async () => {
    await renderUI(<Harness nested />);
    expect(await screen.findByText('picking')).toBeInTheDocument();
    expect(window.history.state).toMatchObject({ keptSheet: 2 });
    await back({ keptSheet: 1 });
    await waitFor(() => expect(screen.getByText('inner closed')).toBeInTheDocument());
    expect(screen.getByText('outer open')).toBeInTheDocument();
  });

  it('one sheet closed as another opens at its depth: the new one keeps its entry and stays open', async () => {
    // The closed sheet takes its entry back off on a later task. By then the new sheet has pushed
    // an entry at the same depth and address; only the closed sheet's own entry may be popped.
    function Swap() {
      const [which, setWhich] = useState<'a' | 'b'>('a');
      // One slot, a different sheet in it: the first unmounts in the commit the second mounts in.
      return which === 'a' ? (
        <Sheet key="a" isOpen onOpenChange={() => {}} title="First">
          <button type="button" onClick={() => setWhich('b')}>
            Next
          </button>
        </Sheet>
      ) : (
        <Sheet key="b" isOpen onOpenChange={() => {}} title="Second">
          <p>second</p>
        </Sheet>
      );
    }
    const backs = vi.spyOn(window.history, 'back');
    try {
      await renderUI(<Swap />);
      await screen.findByRole('dialog', { name: 'First' });
      act(() => screen.getByRole('button', { name: 'Next' }).click());
      expect(await screen.findByRole('dialog', { name: 'Second' })).toBeInTheDocument();
      await act(() => new Promise((r) => setTimeout(r, 20)));
      expect(backs).not.toHaveBeenCalled();
      expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument();
    } finally {
      backs.mockRestore();
    }
  });

  it('a sheet opened from a menu that is still leaving: closing it, then Back, needs one press', async () => {
    // The sheet's entry sits above the menu's, which is left behind when the menu is gone (#821).
    function Actions() {
      const [menu, setMenu] = useState(true);
      const [move, setMove] = useState(false);
      return (
        <>
          <Sheet isOpen={menu} onOpenChange={setMenu} title="Actions">
            <p>menu</p>
          </Sheet>
          <Sheet isOpen={move} onOpenChange={setMove} title="Move">
            <p>move</p>
          </Sheet>
          <button type="button" onClick={() => setMove(true)}>
            Open move
          </button>
          <button type="button" onClick={() => setMenu(false)}>
            Close menu
          </button>
          <button type="button" onClick={() => setMove(false)}>
            Cancel
          </button>
        </>
      );
    }
    const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));
    const press = (name: string) =>
      act(() => screen.getByRole('button', { name, hidden: true }).click());
    // The page before, then the one with the menu.
    window.history.replaceState({ page: 'before' }, '');
    window.history.pushState({ page: 'thing' }, '');
    await renderUI(<Actions />);
    await screen.findByRole('dialog', { name: 'Actions' });
    press('Open move');
    await screen.findByText('move');
    press('Close menu');
    await settle();
    expect(window.history.state).toMatchObject({ page: 'thing', keptSheet: 2 });
    press('Cancel');
    await settle();
    // Both entries are gone: the thing's own is on top, so Back leaves it.
    expect(window.history.state).toEqual({ page: 'thing' });
    window.history.back();
    await settle();
    expect(window.history.state).toEqual({ page: 'before' });
  });

  it('closed just before the step back over the one above lands, a sheet takes its entry off once', async () => {
    function Two() {
      const [outer, setOuter] = useState(true);
      const [inner, setInner] = useState(true);
      return (
        <>
          <Sheet isOpen={outer} onOpenChange={setOuter} title="Outer">
            <p>outer</p>
          </Sheet>
          {outer ? (
            <Sheet isOpen={inner} onOpenChange={setInner} title="Inner">
              <p>inner</p>
            </Sheet>
          ) : null}
          <button type="button" onClick={() => setInner(false)}>
            Close inner
          </button>
          <button type="button" onClick={() => setOuter(false)}>
            Close outer
          </button>
        </>
      );
    }
    const press = (name: string) =>
      act(() => screen.getByRole('button', { name, hidden: true }).click());
    const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
    window.history.replaceState({ page: 'before' }, '');
    window.history.pushState({ page: 'thing' }, '');
    await renderUI(<Two />);
    await screen.findByText('inner');
    expect(window.history.state).toMatchObject({ page: 'thing', keptSheet: 2 });
    const stepBack = window.history.back.bind(window.history);
    const steps = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    try {
      press('Close inner');
      await wait(20);
      expect(steps).toHaveBeenCalledTimes(1);
      // The outer sheet closes, and the inner one's step lands before the outer's timer runs.
      const held: (() => void)[] = [];
      const timers = vi
        .spyOn(globalThis, 'setTimeout')
        .mockImplementation(((run: () => void) => held.push(run)) as never);
      press('Close outer');
      timers.mockRestore();
      steps.mockImplementation(() => {
        setTimeout(stepBack, 30);
      });
      const landed = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
      stepBack();
      await landed;
      for (const run of held) run();
      await wait(150);
      expect(steps).toHaveBeenCalledTimes(2);
      expect(window.history.state).toEqual({ page: 'thing' });
    } finally {
      steps.mockRestore();
    }
  });

  it('a page the modal led to: Back leaves it, and Forward returns to it', async () => {
    function Palette() {
      const [open, setOpen] = useState(true);
      return (
        <Sheet isOpen={open} onOpenChange={setOpen} title="Search">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              window.history.pushState({ page: 'result' }, '');
            }}
          >
            Result
          </button>
        </Sheet>
      );
    }
    const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));
    window.history.replaceState({ page: 'start' }, '');
    await renderUI(<Palette />);
    await screen.findByRole('dialog', { name: 'Search' });
    act(() => screen.getByRole('button', { name: 'Result' }).click());
    await settle();
    window.history.back();
    await settle();
    expect(window.history.state).toMatchObject({ page: 'start' });
    window.history.forward();
    await settle();
    expect(window.history.state).toEqual({ page: 'result' });
  });

  // Keep this case last: the beforeunload it fires counts the page as leaving for 2 s, for any
  // case after it in this file.
  it('closed while the page is leaving, it leaves the history alone (a load in flight survives)', async () => {
    function One() {
      const [open, setOpen] = useState(true);
      return (
        <Sheet isOpen={open} onOpenChange={setOpen} title="Filters">
          <button type="button" onClick={() => setOpen(false)}>
            Done
          </button>
        </Sheet>
      );
    }
    const backs = vi.spyOn(window.history, 'back');
    try {
      await renderUI(<One />);
      await screen.findByRole('dialog', { name: 'Filters' });
      // A full-page navigation has begun (page.goto, or location.href set): beforeunload fired.
      act(() => {
        window.dispatchEvent(new Event('beforeunload'));
      });
      screen.getByRole('button', { name: 'Done' }).click();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await new Promise((r) => setTimeout(r, 20));
      expect(backs).not.toHaveBeenCalled();
    } finally {
      backs.mockRestore();
    }
  });
});
