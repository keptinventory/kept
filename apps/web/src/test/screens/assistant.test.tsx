/**
 * The assistant, on
 * the mock (api/assistant/mock): the sheet and the docked panel, threads, the context chip, the
 * composer's states, dictation with a stubbed recogniser only (never the real microphone), the
 * palette's hand-off (search.test.tsx), and the confirmation card drawn from the proposal.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASSISTANT_IDS as A, assistantMock } from '@/api/assistant/mock/state';
import { assistantPaths } from '@/api/assistant/paths';
import type { ConfirmBody } from '@/api/assistant/types';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths } from '@/api/inventory/paths';
import { ownerScenario } from '@/api/mock/fixtures';
import { reply } from '@/api/mock/kit';
import { resetDictation } from '@/assistant/dictation';
import { openAssistant, showThread } from '@/assistant/store';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';
import { installSpeechStub, StubRecognition } from '@/test/speech';

const GARAGE = `/loc/${INV_IDS.loc.garage}`;

/** jsdom has no matchMedia: the queries listed match (the desktop's docked panel). */
function media(matching: string[]) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: matching.includes(q),
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

/** The header's button, once the page has loaded (a loading page's header is replaced). */
async function assistantButton(heading: string | RegExp = 'Garage') {
  await findHeading(heading);
  return screen.getByRole('button', { name: 'Assistant' });
}

const sheet = () => screen.findByRole('dialog', { name: 'Assistant' }, { timeout: 4000 });
const composer = (root: HTMLElement) =>
  within(root).getByRole('textbox', { name: 'Ask about your things' });

afterEach(() => resetDictation());

describe('the assistant sheet (phone)', () => {
  it('opens from the header, asks with the page as context, answers with internal links, and gives focus back', async () => {
    const { user, mock } = await renderApp(GARAGE);
    const button = await assistantButton();
    await user.click(button);
    const s = await sheet();
    await waitFor(() => expect(composer(s)).toHaveFocus());
    // The context chip: the page it came from.
    expect(within(s).getByRole('button', { name: 'Remove page context' })).toBeInTheDocument();
    expect(within(s).getByText('Garage')).toBeInTheDocument();

    await user.type(composer(s), 'Where is the HDMI cable?{Enter}');
    expect(await within(s).findByText('Where is the HDMI cable?')).toBeInTheDocument();
    const turns = mock.calls.find((c) => c.method === 'POST' && c.path.endsWith('/turns'));
    expect(turns?.body).toEqual({
      text: 'Where is the HDMI cable?',
      context: { kind: 'location', id: INV_IDS.loc.garage },
      locale: 'en',
    });
    const links = await within(s).findAllByRole(
      'link',
      { name: /HDMI cable, 2 m/ },
      { timeout: 6000 },
    );
    expect(links[0]).toHaveAttribute('href', `/t/${INV_IDS.thing.hdmiCable}`);
    // The composer was cleared, and nothing on the phone is cut short with an ellipsis.
    expect(composer(s)).toHaveValue('');
    expect(s.querySelector('.truncate, .text-ellipsis')).toBeNull();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Assistant' })).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  }, 20_000);

  it('removes the page context, and says why it can’t ask while AI is paused', async () => {
    const { user } = await renderApp(`/t/${INV_IDS.thing.hdmiCable}`);
    await user.click(await assistantButton('HDMI cable, 2 m'));
    const s = await sheet();
    // Home's AI is paused in the mock: the composer is disabled with the reason.
    expect(await within(s).findByText(/AI paused until/)).toBeInTheDocument();
    expect(composer(s)).toBeDisabled();
    await user.click(within(s).getByRole('button', { name: 'Remove page context' }));
    expect(within(s).queryByRole('button', { name: 'Remove page context' })).toBeNull();
    // Without the context nothing names Home's pause: the person's own cascade answers.
    await waitFor(() => expect(composer(s)).toBeEnabled());
  });

  it('shows a viewer their line, and is disabled offline', async () => {
    const state = ownerScenario();
    state.locations = state.locations.map((l) =>
      l.id === INV_IDS.loc.garage ? { ...l, role: 'viewer' } : l,
    );
    const { user } = await renderApp(GARAGE, { state });
    await user.click(await assistantButton());
    const s = await sheet();
    expect(within(s).getByText('Viewers can ask; changes need an admin')).toBeInTheDocument();
    await user.click(within(s).getByRole('button', { name: 'Close' }));

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(
      await screen.findByRole('button', { name: 'Assistant, needs a connection' }),
    ).toBeDisabled();
    vi.restoreAllMocks();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
  });

  it('says when a question is more than the AI plan allows in a minute, instead of "Ask again"', async () => {
    // The maintainer's instance, 2026-10-07: Groq's free tier refused the request's size (413).
    const { user } = await renderApp(GARAGE, {
      setup: (m) =>
        m.on('GET', assistantPaths.turn(':id'), () =>
          reply(200, {
            status: 'failed',
            statusReason: 'too_large',
            pausedUntil: null,
            steps: 1,
            messages: [],
            proposals: [],
          }),
        ),
    });
    await user.click(await assistantButton());
    const s = await sheet();
    await user.type(composer(s), 'How many things do I have?{Enter}');
    expect(
      await within(s).findByText(/more than your AI plan allows in one minute/, undefined, {
        timeout: 4000,
      }),
    ).toBeInTheDocument();
    expect(within(s).queryByText(/Ask again/)).toBeNull();
  });

  it('says why a question from a page with no location is refused, and waits for an edit', async () => {
    // No location in the context: the status can't say whose AI would answer, so Send is on,
    // and the server's 400 ai_unavailable is said under the field.
    const { user } = await renderApp('/', {
      setup: (m) =>
        m.on('POST', assistantPaths.threadTurns(':id'), () =>
          reply(400, { error: 'connect AI in Settings', code: 'ai_unavailable' }),
        ),
    });
    await user.click(await assistantButton('Home'));
    const s = await sheet();
    await user.type(composer(s), 'Where is the drill?{Enter}');
    expect(
      await within(s).findByText(/You have no AI of your own to answer here/),
    ).toBeInTheDocument();
    // The question comes back into the field, and Send waits until it changes.
    expect(composer(s)).toHaveValue('Where is the drill?');
    expect(within(s).getByRole('button', { name: 'Send' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.type(composer(s), '?');
    expect(within(s).getByRole('button', { name: 'Send' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  it('lists threads, opens one, and deletes one after asking', async () => {
    const { user } = await renderApp(GARAGE);
    await assistantButton();
    act(() => openAssistant());
    const s = await sheet();
    await user.click(within(s).getByRole('button', { name: 'Threads' }));
    const list = await within(s).findByRole('list', { name: 'Your threads' });
    expect(within(list).getByText('Where is the HDMI cable?')).toBeInTheDocument();
    expect(within(s).getByText(/Deleted after/)).toBeInTheDocument();
    // Talia's thread is hers alone.
    expect(within(list).queryByText('Can you move the kettle?')).toBeNull();

    await user.click(within(list).getByRole('button', { name: /Delete “.*Arabic|Delete “.*وين/ }));
    const ask = await screen.findByRole('alertdialog');
    await user.click(within(ask).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(within(list).queryByText('وين كابل الـ HDMI؟')).toBeNull());

    await user.click(within(list).getByText('Where is the HDMI cable?'));
    expect(await within(s).findByText(/There are 3/)).toBeInTheDocument();
    expect(within(s).getByText(/Looked in .*Home/)).toBeInTheDocument();
  });

  it('reads an Arabic thread right to left', async () => {
    await renderApp(GARAGE, { locale: 'ar' });
    await screen.findAllByRole('navigation', {}, { timeout: 4000 });
    act(() => showThread(A.thread.arabic));
    const s = await screen.findByRole('dialog', { name: 'المساعد' }, { timeout: 4000 });
    expect(await within(s).findByText('وين كابل الـ HDMI؟')).toBeInTheDocument();
    expect(within(s).getAllByRole('link', { name: 'كابل HDMI' })[0]).toBeInTheDocument();
    expectLogicalOnly(s);
  });

  it('dictates into the composer with a stubbed recogniser, and has no mic without one', async () => {
    const { user } = await renderApp(GARAGE);
    await user.click(await assistantButton());
    let s = await sheet();
    expect(within(s).queryByRole('button', { name: 'Dictate' })).toBeNull();
    await user.click(within(s).getByRole('button', { name: 'Close' }));

    installSpeechStub();
    await user.click(screen.getByRole('button', { name: 'Assistant' }));
    s = await sheet();
    await user.click(within(s).getByRole('button', { name: 'Dictate' }));
    act(() => StubRecognition.last.hear(['I have a drill and two paint cans'], true));
    expect(composer(s)).toHaveValue('I have a drill and two paint cans');
    expect(StubRecognition.last.lang).toBe('en');
  });
});

describe('the docked panel (768 px and up)', () => {
  it('docks beside the page, follows the route, and toggles with ⌘J', async () => {
    media(['(min-width: 768px)', '(min-width: 1024px)']);
    const { user, router } = await renderApp(GARAGE);
    const button = await assistantButton();
    fireEvent.keyDown(document.body, { key: 'j', metaKey: true });
    const panel = await screen.findByRole('complementary', { name: 'Assistant' });
    expect(within(panel).getByText('About')).toBeInTheDocument();
    expect(within(panel).getByText('Garage')).toBeInTheDocument();
    await act(() => router.navigate({ to: '/t/$id', params: { id: INV_IDS.thing.hdmiCable } }));
    expect(
      await within(panel).findByText('HDMI cable, 2 m', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await user.click(within(panel).getByRole('button', { name: 'Close panel' }));
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
  });
});

describe('the confirmation card', () => {
  it('confirms a move drawn from its arguments, with Undo', async () => {
    const { user, mock } = await renderApp(GARAGE);
    await assistantButton();
    act(() => showThread(A.thread.found));
    const s = await sheet();
    await within(s).findByText('Confirm 1 change');
    // The open card; the expired and changed-since ones from the same thread come after it.
    const card = within(s)
      .getAllByRole('group', { name: 'Changes for you to confirm, drawn by Kept' })
      .find((r) => within(r).queryByText('Confirm 1 change')) as HTMLElement;
    expect(within(card).getByRole('timer')).toBeInTheDocument();
    expect(within(card).getByText('Move')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'HDMI cable, 2 m' })).toBeInTheDocument();
    expect(within(card).getByText('From')).toBeInTheDocument();
    expect(within(card).getByText('To')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Confirm 1' }));
    // The card says what was done, and the toast offers Undo, in the same fixed words.
    expect(await screen.findAllByText(/Moved .*HDMI cable, 2 m.* to .*Box 3/)).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    const body = mock.lastCall('POST', assistantPaths.proposalsConfirm)?.body as ConfirmBody;
    expect(body.proposals).toEqual([{ id: A.proposal.open, argsHash: expect.any(String) }]);
  });

  it('undoes a move into a rack and its unit together, all or none (#547)', async () => {
    const { user, mock } = await renderApp(GARAGE);
    const open = assistantMock(mock.state).proposals.find((x) => x.id === A.proposal.open);
    if (open)
      open.args = { ...open.args, rack_units: 1, rack_at: { u: 4, face: 'front', full: true } };
    // The second event (the unit) was changed since: the server refuses the pair.
    mock.on('POST', inventoryPaths.undoTogether, () =>
      reply(409, {
        error: 'Can’t undo',
        code: 'undo_refused',
        reason: 'changed_since',
        hint: 'Someone changed rack_at since.',
      }),
    );
    await assistantButton();
    act(() => showThread(A.thread.found));
    const s = await sheet();
    await within(s).findByText('Confirm 1 change');
    const card = within(s)
      .getAllByRole('group', { name: 'Changes for you to confirm, drawn by Kept' })
      .find((r) => within(r).queryByText('Confirm 1 change')) as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Confirm 1' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(mock.calls.filter((c) => c.path === inventoryPaths.undoTogether)).toHaveLength(1),
    );
    const sent = mock.calls.find((c) => c.path === inventoryPaths.undoTogether)?.body as {
      eventIds: string[];
    };
    expect(sent.eventIds).toHaveLength(2);
    // Never one at a time: a refused unit leaves the move as it is.
    expect(mock.calls.filter((c) => /\/audit\/[^/]+\/undo$/.test(c.path))).toEqual([]);
    // The refusal still offers the thing, to see what changed.
    expect(await screen.findByRole('button', { name: 'Open the thing' })).toBeInTheDocument();
  });

  it('undoes a plain move and a list added with it one at a time, not as a pair', async () => {
    const { user, mock } = await renderApp(GARAGE);
    mock.on('POST', '/api/v1/audit/:id/undo', () => reply(200, { undone: true }));
    // One card: the move (one event) and the spoken list (a new place and three things).
    const list = assistantMock(mock.state).proposals.find((x) => x.id === A.proposal.list);
    if (!list) throw new Error('no list fixture');
    Object.assign(list, {
      batchId: A.batch.open,
      threadId: A.thread.found,
      turnId: A.turn.proposed,
    });
    await assistantButton();
    act(() => showThread(A.thread.found));
    const s = await sheet();
    const confirm = await within(s).findByRole('button', { name: 'Confirm 4' });
    await user.click(confirm);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(mock.calls.filter((c) => /\/audit\/[^/]+\/undo$/.test(c.path))).toHaveLength(5),
    );
    expect(mock.calls.filter((c) => c.path === inventoryPaths.undoTogether)).toEqual([]);
  });

  it('shows an expired card and a changed-since card without Confirm', async () => {
    await renderApp(GARAGE);
    await assistantButton();
    act(() => showThread(A.thread.found));
    const s = await sheet();
    expect(await within(s).findByText('Expired, ask again')).toBeInTheDocument();
    expect(within(s).getByText('Changed since you asked')).toBeInTheDocument();
    expect(within(s).getByText(/Bruce/)).toBeInTheDocument();
    expect(within(s).getAllByRole('button', { name: 'Ask again' })).toHaveLength(2);
    expect(within(s).getAllByRole('button', { name: /^Confirm/ })).toHaveLength(1);
  });

  it('adds a spoken list as one card: untick, edit, one Confirm, and Undo in reverse', async () => {
    const { user, mock } = await renderApp(GARAGE);
    mock.on('POST', '/api/v1/audit/:id/undo', () => reply(200, { undone: true }));
    await assistantButton();
    act(() => showThread(A.thread.list));
    const s = await sheet();
    const card = await within(s).findByRole('group', {
      name: 'Changes for you to confirm, drawn by Kept',
    });
    expect(within(card).getAllByRole('checkbox')).toHaveLength(3);
    expect(within(card).getByText('New place')).toBeInTheDocument();
    await user.click(within(card).getByRole('checkbox', { name: /Ladder/ }));
    expect(within(card).getByRole('button', { name: 'Confirm 2' })).toBeInTheDocument();
    const edits = within(card).getAllByRole('button', { name: 'Edit' });
    await user.click(edits[2] as HTMLElement);
    const name = within(card).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'Paint tin');
    const qty = within(card).getByRole('textbox', { name: 'How many' });
    await user.clear(qty);
    await user.type(qty, '3');
    await user.click(within(card).getByRole('button', { name: 'Confirm 2' }));
    expect(await screen.findAllByText(/Added .*Drill.* and .*Paint tin/)).toHaveLength(2);
    const body = mock.lastCall('POST', assistantPaths.proposalsConfirm)?.body as ConfirmBody;
    expect(body.proposals[0]?.items).toEqual([
      { index: 0 },
      { index: 2, name: 'Paint tin', quantity: 3 },
    ]);
    const proposal = assistantMock(mock.state).proposals.find((p) => p.id === A.proposal.list);
    expect(proposal?.status).toBe('confirmed');
    // A new place ("Shelf C"), then the two things, in write order.
    const ids = (proposal?.result as { eventIds: string[] } | undefined)?.eventIds ?? [];
    expect(ids).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(
        mock.calls.filter((c) => c.path.endsWith('/undo')).map((c) => c.path.split('/')[4]),
      ).toEqual([...ids].reverse()),
    );
  });

  it('an add row always says where (Unplaced in plain words); picking a room sends it', async () => {
    const { user, mock } = await renderApp(GARAGE);
    const list = assistantMock(mock.state).proposals.find((p) => p.id === A.proposal.list);
    if (!list) throw new Error('no list fixture');
    list.args = {
      ...list.args,
      items: [
        { name: 'Drill', place_id: INV_IDS.place.shelves },
        { name: 'Torch', type: 'Lamp' },
      ],
    };
    await assistantButton();
    act(() => showThread(A.thread.list));
    const s = await sheet();
    const card = await within(s).findByRole('group', {
      name: 'Changes for you to confirm, drawn by Kept',
    });
    const torch = within(card).getAllByRole('listitem')[1] as HTMLElement;
    expect(within(torch).getByText('Unplaced')).toBeInTheDocument();
    // A type Kept doesn't know is said, never dropped silently.
    expect(within(torch).getByText(/not set/)).toBeInTheDocument();
    await user.click(within(torch).getByRole('button', { name: 'Edit' }));
    const where = within(torch).getByRole('combobox', { name: 'Where' });
    await waitFor(
      async () => {
        await user.clear(where);
        await user.type(where, 'Tool');
        expect(screen.getByRole('option', { name: /Tool wall/ })).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    await user.click(screen.getByRole('option', { name: /Tool wall/ }));
    const colour = within(torch).getByRole('textbox', { name: 'Colour' });
    await user.type(colour, 'Black');
    await user.click(within(card).getByRole('button', { name: 'Confirm 2' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', assistantPaths.proposalsConfirm)?.body).toBeTruthy(),
    );
    const body = mock.lastCall('POST', assistantPaths.proposalsConfirm)?.body as ConfirmBody;
    expect(body.proposals[0]?.items).toEqual([
      { index: 0 },
      { index: 1, placeId: INV_IDS.place.toolWall, colour: 'Black' },
    ]);
  });

  it('“Put all in…” sets where for every row of the card', async () => {
    const { user, mock } = await renderApp(GARAGE);
    const list = assistantMock(mock.state).proposals.find((p) => p.id === A.proposal.list);
    if (!list) throw new Error('no list fixture');
    list.args = { ...list.args, items: [{ name: 'Drill' }, { name: 'Torch' }] };
    await assistantButton();
    act(() => showThread(A.thread.list));
    const s = await sheet();
    const card = await within(s).findByRole('group', {
      name: 'Changes for you to confirm, drawn by Kept',
    });
    const all = within(card).getByRole('combobox', { name: 'Put all in…' });
    // Typed again until the location's places have loaded.
    await waitFor(
      async () => {
        await user.clear(all);
        await user.type(all, 'Shel');
        expect(screen.getByRole('option', { name: /Shelves/ })).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    await user.click(screen.getByRole('option', { name: /Shelves/ }));
    expect(within(card).getAllByText('Shelves').length).toBeGreaterThanOrEqual(2);
    await user.click(within(card).getByRole('button', { name: 'Confirm 2' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', assistantPaths.proposalsConfirm)?.body).toBeTruthy(),
    );
    const body = mock.lastCall('POST', assistantPaths.proposalsConfirm)?.body as ConfirmBody;
    expect(body.proposals[0]?.items).toEqual([
      { index: 0, placeId: INV_IDS.place.shelves },
      { index: 1, placeId: INV_IDS.place.shelves },
    ]);
  });

  it('says which box a row goes in, however many other things the location has', async () => {
    const state = ownerScenario();
    const box = state.inventory.things.find((x) => x.id === INV_IDS.thing.box3);
    if (!box) throw new Error('no Box 3 in the fixtures');
    const id = (n: number) => `01926f00-0000-7000-8000-0000000d${String(n).padStart(4, '0')}`;
    const inGarage = { locationId: INV_IDS.loc.garage, placeId: INV_IDS.place.shelves };
    state.inventory.things.push(
      ...Array.from({ length: 200 }, (_, i) => ({
        ...box,
        ...inGarage,
        id: id(i),
        shortCode: null,
        name: `Bolt ${i + 1}`,
        isContainer: false,
      })),
      { ...box, ...inGarage, id: id(900), shortCode: null, name: 'Winter tyres crate' },
    );
    const { user, mock } = await renderApp(GARAGE, { state });
    const list = assistantMock(mock.state).proposals.find((p) => p.id === A.proposal.list);
    if (!list) throw new Error('no list fixture');
    list.args = { ...list.args, items: [{ name: 'Drill' }, { name: 'Torch' }] };
    await assistantButton();
    act(() => showThread(A.thread.list));
    const card = await within(await sheet()).findByRole('group', {
      name: 'Changes for you to confirm, drawn by Kept',
    });
    const all = within(card).getByRole('combobox', { name: 'Put all in…' });
    // Typed again until the location's boxes have loaded.
    await waitFor(
      async () => {
        await user.clear(all);
        await user.type(all, 'Winter');
        expect(screen.getByRole('option', { name: /Winter tyres crate/ })).toBeInTheDocument();
      },
      { timeout: 8000 },
    );
    await user.click(screen.getByRole('option', { name: /Winter tyres crate/ }));
    // Both rows say it: the shelf, then the box.
    await waitFor(() =>
      expect(within(card).getAllByText('Winter tyres crate', { selector: 'bdi' })).toHaveLength(2),
    );
    expect(within(card).getAllByText('Shelves', { selector: 'bdi' })).toHaveLength(2);
  }, 20_000);

  it('defaults a 30-row card to all ticked, narrows it, and locks at zero', async () => {
    const { user, mock } = await renderApp(GARAGE);
    const list = assistantMock(mock.state).proposals.find((p) => p.id === A.proposal.list);
    if (!list) throw new Error('no list fixture');
    list.args = {
      ...list.args,
      items: Array.from({ length: 30 }, (_, i) => ({ name: `Jar ${i + 1}` })),
    };
    // Expiry is wall-clock: one 2.5 s away ran out under full-suite load before the test had
    // unticked Jar 2 (#312). It is a minute away, and the clock jumps past it once the card is
    // narrowed. The test keeps the config's 20 s, like the rest of the file.
    const expiry = Date.now() + 60_000;
    list.expiresAt = new Date(expiry).toISOString();
    await assistantButton();
    act(() => showThread(A.thread.list));
    const s = await sheet();
    expect(await within(s).findByRole('button', { name: 'Confirm 30' })).toBeInTheDocument();
    await user.click(within(s).getByRole('checkbox', { name: /Jar 1(?!\d)/ }));
    await user.click(within(s).getByRole('checkbox', { name: /Jar 2(?!\d)/ }));
    expect(within(s).getByRole('button', { name: 'Confirm 28' })).toBeInTheDocument();
    // Only Date: the card's own once-a-second tick, on real timers, reads the new time.
    vi.useFakeTimers({ toFake: ['Date'], now: expiry + 1_000 });
    try {
      expect(
        await within(s).findByText('Expired, ask again', {}, { timeout: 5000 }),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
    expect(within(s).queryByRole('checkbox')).toBeNull();
    expect(within(s).queryByRole('button', { name: /^Confirm/ })).toBeNull();
  });
});
