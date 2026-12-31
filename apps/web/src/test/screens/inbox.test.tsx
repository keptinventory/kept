/**
 * The inbox (task 27), against the mock server: kind chips with
 * zero counts hidden, the keyboard map driving confirm, reject, accept and next, the currency item
 * with no default, bulk accept with one Undo, receipts linking their lines, duplicates merging
 * into the survivor chosen, the AI states, the offline read-only state with drafts still on the
 * phone, the viewer variant, and RTL.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTURE_IDS } from '@/api/capture/mock/state';
import { capturePaths } from '@/api/capture/paths';
import { captureKeys, NAMING_POLL_MS } from '@/api/capture/queries';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { ownerScenario } from '@/api/mock/fixtures';
import { resetKeyboardSeen } from '@/lib/key-hints';
import { MemoryStore } from '@/offline/store';
import { findHeading, renderApp } from '@/test/app';
import { expectLogicalOnly } from '@/test/render';

// The route reads the phone's store from the offline provider; jsdom has no IndexedDB, so the
// offline test hands it a MemoryStore here.
const offline = vi.hoisted(() => ({ store: null as unknown }));
vi.mock('@/offline/provider', async (original) => ({
  ...(await original<typeof import('@/offline/provider')>()),
  useOffline: () => (offline.store ? { store: offline.store } : null),
}));

afterEach(() => {
  offline.store = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const I = CAPTURE_IDS.inbox;
const S = CAPTURE_IDS.seed;

/** The review pane beside the list (SPLIT); jsdom has no matchMedia, so a test opts in. */
function wide() {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('min-width'),
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

/** The Home drafts with two photos on the first, which has no name yet. */
function withPhotos() {
  const state = ownerScenario();
  const item = state.capture.inbox.find((i) => i.id === I.draft);
  if (!item) throw new Error('no draft item');
  item.photos = [1, 2].map((n) => ({
    fileId: `${n}`,
    thumbUrl: `data:image/png;base64,thumb${n}`,
    displayUrl: `data:image/png;base64,display${n}`,
  }));
  return state;
}
/** The server signs a new link every time it is asked: the next read of the Inbox has them. */
function signer(state: ReturnType<typeof withPhotos>) {
  let signed = 0;
  return () => {
    signed += 1;
    for (const p of state.capture.inbox.find((i) => i.id === I.draft)?.photos ?? []) {
      p.thumbUrl = `data:image/png;base64,thumb${p.fileId}/signed${signed}`;
      p.displayUrl = `data:image/png;base64,display${p.fileId}/signed${signed}`;
    }
  };
}
const settle = () => act(() => new Promise((r) => setTimeout(r, 100)));
const inboxList = () => screen.findByRole('list', { name: 'Inbox' }, { timeout: 3000 });
const card = async (name: string) =>
  within(await inboxList()).findByRole('article', { name }, { timeout: 3000 });

describe('the inbox', () => {
  it('lists Mine by capture batch; a kind chip with no items is hidden', async () => {
    const { user } = await renderApp('/inbox');
    await findHeading('Inbox');
    const list = await inboxList();
    expect(list.textContent).toMatch(/6 captured, Garage › Shelves/);
    const kinds = screen.getByRole('radiogroup', { name: 'Kind' });
    const chips = within(kinds)
      .getAllByRole('radio')
      .map((r) => r.closest('label')?.textContent);
    expect(chips).toContain('Drafts8');
    // The only duplicate is Alfred's: none of mine, so no chip.
    expect(chips.some((c) => c?.startsWith('Duplicates'))).toBe(false);
    await user.click(screen.getByRole('radio', { name: /^Everyone's/ }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('radiogroup', { name: 'Kind' })).getByRole('radio', {
          name: /^Duplicates/,
        }),
      ).toBeInTheDocument(),
    );
  });

  it('the keys confirm and reject suggestions, accept, and move to the next item', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=draft');
    await card('Bosch impact driver, 18 V');
    // The first item is Home's unnamed draft: `j` moves to the impact driver.
    await user.keyboard('j');
    await waitFor(() =>
      expect(screen.getByRole('article', { name: 'Bosch impact driver, 18 V' })).toHaveAttribute(
        'aria-current',
        'true',
      ),
    );
    await user.keyboard('yna');
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxAccept(I.driver))?.body).toEqual({
        accept: ['serial'],
        reject: ['manufactured_on'],
      }),
    );
    expect(mock.lastCall('POST', capturePaths.inboxAccept(I.driver))?.headers['if-match']).toBe(
      '1',
    );
    // The next item is current now: `a` accepts it.
    await waitFor(() =>
      expect(screen.getByRole('article', { name: 'Extension cord, 5 m' })).toHaveAttribute(
        'aria-current',
        'true',
      ),
    );
    await user.keyboard('a');
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxAccept(I.cord))).toBeDefined(),
    );
  });

  it("won't accept a draft with values still waiting, and says why", async () => {
    await renderApp('/inbox?f.kind=draft');
    const driver = await card('Bosch impact driver, 18 V');
    expect(within(driver).getByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(driver.textContent).toMatch(/Confirm or reject each suggested value first/);
    expect(
      within(driver).getByRole('group', { name: 'Suggested serial number' }).textContent,
    ).toMatch(/Suggested, serial number/);
    expect(
      within(driver).getByRole('group', { name: 'Suggested manufacture date' }).textContent,
    ).toMatch(/Nov 14, 2025/);
  });

  it('never offers Confirm on a field accept cannot write (the server answers 400 for it)', async () => {
    const state = ownerScenario();
    const item = state.capture.inbox.find((i) => i.id === I.driver);
    if (!item?.suggestions?.[0]) throw new Error('no driver item');
    item.suggestions = [{ ...item.suggestions[0], field: 'price', value: '4500.00' }];
    const { user, mock } = await renderApp('/inbox?f.kind=draft', { state });
    const driver = await card('Bosch impact driver, 18 V');
    const price = within(driver).getByRole('group', { name: 'Suggested price' });
    expect(within(price).queryByRole('button', { name: 'Confirm' })).toBeNull();
    expect(price.textContent).toMatch(/Set this on the thing's page/);
    await user.keyboard('j');
    await waitFor(() => expect(driver).toHaveAttribute('aria-current', 'true'));
    // `y` does nothing here; `n` leaves it out, and Accept sends only the rejection.
    await user.keyboard('y');
    expect(within(driver).getByRole('button', { name: 'Accept' })).toBeDisabled();
    await user.click(within(price).getByRole('button', { name: 'Reject' }));
    await user.click(within(driver).getByRole('button', { name: 'Accept' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxAccept(I.driver))?.body).toEqual({
        accept: [],
        reject: ['price'],
      }),
    );
  });

  it('offers an Arabic alias AI proposed for confirming, and Accept sends it', async () => {
    const state = ownerScenario();
    const item = state.capture.inbox.find((i) => i.id === I.driver);
    if (!item?.suggestions?.[0]) throw new Error('no driver item');
    item.suggestions = [{ ...item.suggestions[0], field: 'alias_ar', value: 'مفك كهربائي' }];
    const { user, mock } = await renderApp('/inbox?f.kind=draft', { state });
    const driver = await card('Bosch impact driver, 18 V');
    const alias = within(driver).getByRole('group', { name: 'Suggested search word (Arabic)' });
    expect(alias.textContent).toMatch(/مفك كهربائي/);
    await user.click(within(alias).getByRole('button', { name: 'Confirm' }));
    await user.click(within(driver).getByRole('button', { name: 'Accept' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxAccept(I.driver))?.body).toEqual({
        accept: ['alias_ar'],
        reject: [],
      }),
    );
  });

  it('asks which currency "$" was, with no default', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=currency');
    // Named apart from the receipt's own review item (both are "Hardware Depot receipt" on screen).
    const receipt = await card('Hardware Depot receipt, Needs a currency');
    const choices = within(within(receipt).getByRole('group', { name: 'Currency' })).getAllByRole(
      'button',
    );
    expect(choices.map((b) => b.textContent)).toEqual([
      expect.stringMatching(/USD$/),
      expect.stringMatching(/CAD$/),
    ]);
    for (const b of choices) expect(b).not.toHaveAttribute('aria-pressed', 'true');
    await user.click(choices[1] as HTMLElement);
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxCurrency(I.currency))?.body).toEqual({
        currency: 'CAD',
      }),
    );
  });

  it('a receipt waiting for its currency takes the answer given in "Needs a currency"', async () => {
    const state = ownerScenario();
    const ace = state.capture.inbox.find((i) => i.id === I.aceReceipt)?.receipt;
    if (!ace) throw new Error('no Ace Hardware receipt in the fixtures');
    // Before the answer: no currency, so no amounts either.
    const { currency: code, total } = ace;
    delete ace.currency;
    delete ace.total;
    const { queryClient } = await renderApp('/inbox?f.kind=receipt', { state });
    const receipt = await card('Ace Hardware receipt');
    const picker = within(receipt).getByRole('combobox', { name: 'Currency' });
    expect(picker).toHaveValue('');
    expect(within(receipt).getByText('Choose the currency.')).toBeInTheDocument();
    // Answered in its own item: the purchase has them now, and the review shows them.
    Object.assign(ace, { currency: code, total });
    await queryClient.invalidateQueries();
    await waitFor(() => expect(picker).toHaveValue(code));
    expect(within(receipt).getByRole('textbox', { name: 'Total' })).toHaveValue('5800');
    expect(within(receipt).queryByText('Choose the currency.')).toBeNull();
  });

  it('discards a receipt, with D or its button, after asking', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=receipt');
    const receipt = await card('Ace Hardware receipt');
    await user.keyboard('d');
    const asked = await screen.findByRole('alertdialog', { name: 'Discard this receipt?' });
    await user.click(within(asked).getByRole('button', { name: 'Cancel' }));
    await user.click(within(receipt).getByRole('button', { name: 'Discard' }));
    const again = await screen.findByRole('alertdialog', { name: 'Discard this receipt?' });
    await user.click(within(again).getByRole('button', { name: 'Discard' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxDiscard(I.aceReceipt))).toBeDefined(),
    );
  });

  it('discarding the receipt of a draft purchase says its photos go too', async () => {
    const { user } = await renderApp('/inbox?f.kind=receipt');
    const receipt = await card('Ace Hardware receipt');
    await user.click(within(receipt).getByRole('button', { name: 'Discard' }));
    const asked = await screen.findByRole('alertdialog', { name: 'Discard this receipt?' });
    expect(
      within(asked).getByText(
        "Its photos and what was read from them go too. This can't be undone.",
      ),
    ).toBeInTheDocument();
    expect(
      within(asked).queryByText(
        "The purchase stays as it is, with its photos. This can't be undone.",
      ),
    ).toBeNull();
  });

  // #728: the server keeps a confirmed purchase, so the dialog says the photos stay.
  it('discarding the receipt of a confirmed purchase says the purchase stays, with its photos', async () => {
    const state = ownerScenario();
    const ace = state.capture.inbox.find((i) => i.id === I.aceReceipt)?.receipt;
    if (!ace) throw new Error('no Ace Hardware receipt in the fixtures');
    ace.reviewState = 'confirmed';
    const { user, mock } = await renderApp('/inbox?f.kind=receipt', { state });
    const receipt = await card('Ace Hardware receipt');
    await user.click(within(receipt).getByRole('button', { name: 'Discard' }));
    const asked = await screen.findByRole('alertdialog', { name: 'Discard this receipt?' });
    expect(
      within(asked).getByText(
        "The purchase stays as it is, with its photos. This can't be undone.",
      ),
    ).toBeInTheDocument();
    expect(within(asked).queryByText(/Its photos and what was read from them go too/)).toBeNull();
    await user.click(within(asked).getByRole('button', { name: 'Discard' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxDiscard(I.aceReceipt))).toBeDefined(),
    );
  });

  it('restoring a trashed place for a dropped change says which codes stayed elsewhere (#436)', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=sync_drop&f.mine=all');
    mock.on('POST', capturePaths.inboxRestore(':id'), () => ({
      outcome: 'applied',
      codesNotTakenBack: ['HC-1'],
    }));
    const drop = await card("A change couldn't apply");
    await user.click(within(drop).getByRole('button', { name: 'Restore Hallway closet' }));
    expect(await screen.findByText('Restored, and the change applied')).toBeInTheDocument();
    expect(
      await screen.findByText(
        'The code \u2068HC-1\u2069 is on something else now, so it stays there.',
      ),
    ).toBeInTheDocument();
  });

  it('a receipt shown before its read fills the shop and the date when the read arrives', async () => {
    // The inbox polls while a photo is read, so the review can appear before the extraction has
    // filled the purchase (CI, 2026-10-09: Shop and Date stayed empty and Accept stayed off).
    const state = ownerScenario();
    const ace = state.capture.inbox.find((i) => i.id === I.aceReceipt)?.receipt;
    if (!ace) throw new Error('no Ace Hardware receipt in the fixtures');
    const { vendorSeen, purchasedOn } = ace;
    if (!vendorSeen || !purchasedOn) throw new Error('the fixture has no shop or date');
    delete ace.vendorSeen;
    delete ace.purchasedOn;
    const { queryClient } = await renderApp('/inbox?f.kind=receipt', { state });
    const receipt = await card('Receipt');
    const shop = within(receipt).getByRole('textbox', { name: 'Shop (new)' });
    expect(shop).toHaveValue('');
    Object.assign(ace, { vendorSeen, purchasedOn });
    await queryClient.invalidateQueries();
    await waitFor(() => expect(shop).toHaveValue(vendorSeen));
    expect(within(receipt).queryByText('Choose the date on the receipt.')).toBeNull();
    expect(within(receipt).queryByText("Type the shop's name.")).toBeNull();
  });

  it('a shop typed before the read arrives is kept', async () => {
    const state = ownerScenario();
    const ace = state.capture.inbox.find((i) => i.id === I.aceReceipt)?.receipt;
    if (!ace) throw new Error('no Ace Hardware receipt in the fixtures');
    const { vendorSeen } = ace;
    delete ace.vendorSeen;
    const { user, queryClient } = await renderApp('/inbox?f.kind=receipt', { state });
    const receipt = await card('Receipt');
    const shop = within(receipt).getByRole('textbox', { name: 'Shop (new)' });
    await user.type(shop, 'Corner shop');
    Object.assign(ace, { vendorSeen });
    await queryClient.invalidateQueries();
    await card(`${vendorSeen} receipt`);
    expect(shop).toHaveValue('Corner shop');
  });

  it('a recognised shop can be cleared, and Accept then asks for one', async () => {
    const state = ownerScenario();
    const ace = state.capture.inbox.find((i) => i.id === I.aceReceipt)?.receipt;
    if (!ace) throw new Error('no Ace Hardware receipt in the fixtures');
    ace.vendorSeen = 'Amazon.eg';
    const { user } = await renderApp('/inbox?f.kind=receipt', { state });
    const receipt = await card('Amazon.eg receipt');
    const shop = await within(receipt).findByRole('combobox', { name: 'Shop' });
    await waitFor(() => expect(shop).toHaveValue('Amazon.eg'));
    expect(within(receipt).queryByText('Choose the shop.')).toBeNull();
    await user.clear(shop);
    await user.tab();
    expect(shop).toHaveValue('');
    expect(within(receipt).getByText('Choose the shop.')).toBeInTheDocument();
    // A name that is no shop of theirs is not taken for the one read before.
    await user.type(shop, 'Corner shop');
    await user.tab();
    expect(shop).toHaveValue('Corner shop');
    expect(within(receipt).getByText('Choose the shop.')).toBeInTheDocument();
  });

  it('accepts the names of a selection, and one Undo reverts them all', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=draft');
    await card('Extension cord, 5 m');
    await user.click(screen.getByRole('checkbox', { name: 'Select Extension cord, 5 m' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Fire extinguisher, 2 kg' }));
    const bar = screen.getByRole('toolbar', { name: 'Selected drafts' });
    expect(bar.textContent).toMatch(/2 selected/);
    await user.click(within(bar).getByRole('button', { name: 'Accept names' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxBulk)?.body).toEqual({
        ids: [I.cord, I.extinguisher],
        action: 'accept_names',
      }),
    );
    expect(await screen.findByText('Accepted 2 names')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: 'Extension cord, 5 m' })).toBeNull(),
    );
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(mock.calls.some((c) => /\/audit\/[^/]+\/undo$/.test(c.path))).toBe(true),
    );
    expect(await card('Extension cord, 5 m')).toBeInTheDocument();
  });

  it('links a receipt’s lines to the things captured before it', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=receipt');
    const receipt = await card('Ace Hardware receipt');
    await waitFor(() =>
      expect(
        within(receipt).getByRole('button', { name: 'Accept the receipt and 3 links' }),
      ).toBeEnabled(),
    );
    await user.click(
      within(receipt).getByRole('button', { name: 'Accept the receipt and 3 links' }),
    );
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxReceipt(I.aceReceipt))).toBeDefined(),
    );
    const body = mock.lastCall('POST', capturePaths.inboxReceipt(I.aceReceipt))?.body as {
      vendor: unknown;
      currency: string;
      purchasedOn: string;
      lines: { index: number; action: string; thingId?: string }[];
    };
    expect(body.vendor).toEqual({ name: 'Ace Hardware' });
    expect(body.currency).toBe('EGP');
    expect(body.purchasedOn).toBe('2026-10-03');
    expect(body.lines.map((l) => [l.action, l.thingId])).toEqual([
      ['link', S.driver],
      ['link', S.cord],
      ['link', S.extinguisher],
    ]);
  });

  it('merges a duplicate into the one chosen to stay', async () => {
    const { user, mock } = await renderApp('/inbox?f.mine=everyone&f.kind=duplicate');
    const dup = await card('Cable box');
    expect(dup.textContent).toMatch(/Merging keeps both histories/);
    await user.click(within(dup).getByRole('button', { name: 'Merge' }));
    await user.click(within(dup).getByRole('radio', { name: /This draft/ }));
    await user.click(within(dup).getByRole('button', { name: 'Merge into Cable box' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxMerge(I.duplicate))?.body).toEqual({
        into: INV_IDS.thing.cableBox,
      }),
    );
  });

  it('shows where naming is: paused, waiting, naming, failed with Retry, and the AI line', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=draft');
    await card('Bosch impact driver, 18 V');
    const banner = screen.getByText(/^AI paused until .*, Home's monthly cap reached$/);
    expect(banner).toBeInTheDocument();
    const list = await inboxList();
    expect(list.textContent).toMatch(/Waiting: AI paused until/);
    expect(list.textContent).toMatch(/Naming…/);
    expect(list.textContent).toMatch(/Waiting for Groq/);
    // Short (an iPhone): the model id is in the call's detail, and Garage's
    // account is the viewer's own.
    expect(list.textContent).toMatch(/AI, Groq, 2\.5K tokens, ≈ \$0\.004, paid by you/);
    const failed = within(list)
      .getAllByRole('article', { name: 'Unnamed thing' })
      .find((a) => /provider error/.test(a.textContent ?? ''));
    expect(failed).toBeDefined();
    await user.click(within(failed as HTMLElement).getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.thingExtract(S.failed))).toBeDefined(),
    );
  });

  it('looks again while a photo is being named, so its name arrives without leaving the page', async () => {
    const { mock } = await renderApp('/inbox?f.kind=draft');
    const list = await inboxList();
    expect(list.textContent).toMatch(/Naming…/);
    const gets = () =>
      mock.calls.filter((c) => c.method === 'GET' && c.path === capturePaths.inbox).length;
    const first = gets();
    await waitFor(() => expect(gets()).toBeGreaterThan(first), {
      timeout: NAMING_POLL_MS + 2000,
    });
  });

  it('on a phone: Accept, Edit and More in one row; More holds Move, Set type and Discard', async () => {
    const { user } = await renderApp('/inbox?f.kind=draft');
    const cord = await card('Extension cord, 5 m');
    const buttons = within(cord)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(buttons).toEqual(expect.arrayContaining(['Accept', 'Edit', 'More']));
    for (const gone of ['Move', 'Set type', 'Discard'])
      expect(within(cord).queryByRole('button', { name: gone })).toBeNull();
    await user.click(within(cord).getByRole('button', { name: 'More' }));
    const sheet = await screen.findByRole('dialog', { name: 'Extension cord, 5 m' });
    const menu = within(sheet).getByRole('menu', { name: 'More actions' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((m) => m.textContent),
    ).toEqual(['Move', 'Set type', 'Discard']);
    await user.click(within(menu).getByRole('menuitem', { name: 'Move' }));
    expect(
      await screen.findByRole('dialog', { name: 'Move Extension cord, 5 m' }),
    ).toBeInTheDocument();
  });

  it('the keys still reach what More holds: `m` opens Move, with no button for it', async () => {
    const { user } = await renderApp('/inbox?f.kind=draft');
    await card('Bosch impact driver, 18 V');
    await user.keyboard('j');
    await waitFor(() =>
      expect(screen.getByRole('article', { name: 'Bosch impact driver, 18 V' })).toHaveAttribute(
        'aria-current',
        'true',
      ),
    );
    await user.keyboard('m');
    expect(
      await screen.findByRole('dialog', { name: 'Move Bosch impact driver, 18 V' }),
    ).toBeInTheDocument();
  });

  it('on a desktop every action is a button', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(min-width: 768px)',
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    await renderApp('/inbox?f.kind=draft');
    const cord = await card('Extension cord, 5 m');
    for (const name of ['Accept', 'Edit', 'Move', 'Set type', 'Discard'])
      expect(within(cord).getByRole('button', { name })).toBeInTheDocument();
    expect(within(cord).queryByRole('button', { name: 'More' })).toBeNull();
    vi.unstubAllGlobals();
  });

  it('names no key on a touch screen: "tap Edit"; with a mouse, "press E"', async () => {
    resetKeyboardSeen();
    await renderApp('/inbox?f.kind=draft');
    const list = await inboxList();
    await waitFor(() => expect(list.textContent).toMatch(/Needs a name: tap Edit to type one\./));
    expect(list.textContent).not.toMatch(/press E/);
    const driver = await card('Bosch impact driver, 18 V');
    expect(driver.textContent).toMatch(/Confirm or reject each suggested value first\.(?! \()/);
    expect(driver.textContent).not.toMatch(/\(Y or N\)/);
  });

  it('names the keys where there is a mouse and a keyboard', async () => {
    resetKeyboardSeen();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(hover: hover) and (pointer: fine)',
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    await renderApp('/inbox?f.kind=draft');
    const list = await inboxList();
    await waitFor(() =>
      expect(list.textContent).toMatch(/Needs a name: press E, or Edit, to type one\./),
    );
    expect((await card('Bosch impact driver, 18 V')).textContent).toMatch(/\(Y or N\)/);
    vi.unstubAllGlobals();
  });

  it('a photo captured before AI was connected: one action names the unnamed drafts', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=draft');
    await card('Bosch impact driver, 18 V');
    const notice = await screen.findByText(
      '1 photo was captured before AI was connected, so it has no name yet.',
    );
    const action = screen.getByRole('button', { name: 'Name 1 unnamed photo' });
    expect(notice).toBeInTheDocument();
    await user.click(action);
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.thingExtract(S.early))).toBeDefined(),
    );
    // Only the draft with no reading of its photo: the others have one under way or done.
    expect(mock.calls.filter((c) => c.method === 'POST' && /\/extract$/.test(c.path))).toHaveLength(
      1,
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Name 1 unnamed photo' })).toBeNull(),
    );
  });

  it.each([
    ['barcode', 'Barcode', '9780306406157'],
    ['serial', 'Serial number', 'AT-00417'],
  ] as const)(
    'a draft from a scanned %s shows it, and is no unnamed photo (#883)',
    async (field, label, code) => {
      const state = ownerScenario();
      const early = state.capture.inbox.find((i) => i.thingId === S.early);
      const seed = state.capture.seedThings.find((s) => s.id === S.early);
      if (!early || !seed) throw new Error('no early draft');
      early.photos = [];
      seed[field] = code;
      await renderApp('/inbox?f.kind=draft', { state });
      const list = await inboxList();
      await waitFor(() => expect(list.textContent).toContain(`${label} ${code}`));
      expect(screen.queryByRole('button', { name: /unnamed photo/ })).toBeNull();
    },
  );

  it('a draft that waits for a provider says so, and where to connect one', async () => {
    const state = ownerScenario();
    const waiting = state.capture.inbox.find((i) => i.id === I.waiting);
    if (!waiting?.extraction) throw new Error('no waiting draft');
    waiting.extraction = { ...waiting.extraction, statusReason: 'no_provider' };
    await renderApp('/inbox?f.kind=draft', { state });
    const list = await inboxList();
    await waitFor(() =>
      expect(list.textContent).toMatch(/Waiting for an AI provider\. Connect one in Settings → AI/),
    );
    expect(
      within(list).getByRole('link', { name: 'Connect one in Settings → AI' }),
    ).toHaveAttribute('href', '/settings/ai');
  });

  it('a draft whose photo AI found nothing in says so, as the thing page does', async () => {
    const found = (locale?: 'ar') => {
      const state = ownerScenario();
      const naming = state.capture.inbox.find((i) => i.id === I.naming);
      if (!naming?.extraction) throw new Error('no naming draft');
      naming.extraction = { ...naming.extraction, status: 'succeeded', found: 0 };
      return renderApp('/inbox?f.kind=draft', { state, ...(locale ? { locale } : {}) });
    };
    const { unmount } = await found();
    const list = await inboxList();
    await waitFor(() => expect(list.textContent).toMatch(/AI found nothing in this photo/));
    // Only that one draft: the others named their thing, or are still naming.
    expect(within(list).getAllByText('AI found nothing in this photo')).toHaveLength(1);
    unmount();
    await found('ar');
    expect(
      await screen.findByText('لم يجد الذكاء الاصطناعي شيئًا في هذه الصورة', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('offline: read-only with the reason, and drafts on this phone waiting to sync', async () => {
    const store = new MemoryStore();
    await store.enqueue(
      {
        clientId: '01926f00-0000-7000-8000-0000009e0001',
        idempotencyKey: 'cap:tape',
        op: 'create_thing',
        takenAt: new Date().toISOString(),
        locationId: INV_IDS.loc.home,
        payload: { name: 'Tape measure' },
      },
      [],
    );
    offline.store = store;
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderApp('/inbox?f.kind=draft');
    const cord = await card('Extension cord, 5 m');
    expect(screen.getByText(/Reviewing needs a connection/)).toBeInTheDocument();
    expect(within(cord).getByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(within(cord).getByRole('button', { name: 'Edit' })).toBeDisabled();
    expect(cord.textContent).toMatch(/Needs a connection/);
    const local = await screen.findByRole('region', { name: 'On this phone, waiting to sync' });
    expect(local.textContent).toMatch(/Tape measure/);
  });

  it('the review pane shows a draft photo large, still there while naming, and opens it full screen', async () => {
    wide();
    const { user } = await renderApp('/inbox?f.kind=draft', { state: withPhotos() });
    const pane = await screen.findByRole('region', { name: 'The current item' }, { timeout: 3000 });
    const photo = await within(pane).findByRole('button', { name: 'Photo 1 of 2' });
    // Seen as well as read out: there is another one (#874).
    expect(photo).toHaveTextContent('1 / 2');
    // The display size, not the 400 px thumbnail, and one picture only.
    expect([...pane.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual([
      'data:image/png;base64,display1',
    ]);
    await user.keyboard('e');
    expect(within(pane).getByRole('textbox', { name: /^Name/ })).toHaveFocus();
    expect(photo).toBeInTheDocument();
    await user.click(photo);
    const viewer = await screen.findByRole('dialog', { name: 'Photos' });
    await user.click(within(viewer).getByRole('button', { name: 'Next photo' }));
    expect(within(viewer).getByRole('img', { name: 'Photo 2 of 2' })).toHaveAttribute(
      'src',
      'data:image/png;base64,display2',
    );
    await user.click(within(viewer).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Photos' })).toBeNull());
    // What was being typed is still there.
    expect(within(pane).getByRole('textbox', { name: /^Name/ })).toBeInTheDocument();
  });

  it('goes on typing the name after a look at the photo full screen', async () => {
    wide();
    const { user } = await renderApp('/inbox?f.kind=draft', { state: withPhotos() });
    const pane = await screen.findByRole('region', { name: 'The current item' }, { timeout: 3000 });
    const photo = await within(pane).findByRole('button', { name: 'Photo 1 of 2' });
    await user.keyboard('e');
    const name = within(pane).getByRole('textbox', { name: /^Name/ });
    await user.clear(name);
    await user.type(name, 'Cor');
    await user.click(photo);
    await screen.findByRole('dialog', { name: 'Photos' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Photos' })).toBeNull());
    // "d" and "e" are the Inbox's own keys outside a field: Discard, and start the name again.
    await waitFor(() => expect(name).toHaveFocus());
    await user.keyboard('ded');
    expect(name).toHaveValue('Corded');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it("keeps a photo's link while it works, and asks for a new one when it doesn't", async () => {
    wide();
    const state = withPhotos();
    const { queryClient } = await renderApp('/inbox?f.kind=draft', { state });
    const pane = await screen.findByRole('region', { name: 'The current item' }, { timeout: 3000 });
    await within(pane).findByRole('button', { name: 'Photo 1 of 2' });
    const img = () => pane.querySelector('img') as HTMLImageElement;
    const sign = signer(state);
    sign();
    await act(() => queryClient.invalidateQueries({ queryKey: captureKeys.inbox.all }));
    await settle();
    expect(img()).toHaveAttribute('src', 'data:image/png;base64,display1');
    // Five minutes later the link has expired.
    fireEvent.error(img());
    await waitFor(() =>
      expect(img()).toHaveAttribute('src', 'data:image/png;base64,display1/signed1'),
    );
    // A file that is gone isn't asked for again and again.
    sign();
    fireEvent.error(img());
    await settle();
    expect(img()).toHaveAttribute('src', 'data:image/png;base64,display1/signed1');
    // The next read of the Inbox has another link, and it may be back.
    await act(() => queryClient.invalidateQueries({ queryKey: captureKeys.inbox.all }));
    await waitFor(() =>
      expect(img()).toHaveAttribute('src', 'data:image/png;base64,display1/signed2'),
    );
  });

  it('full screen, renews the links of all the photos at once, and again when those expire', async () => {
    const state = withPhotos();
    const { user } = await renderApp('/inbox?f.kind=draft', { state });
    await user.click(
      await within(await inboxList()).findByRole('button', { name: 'Photo 1 of 2' }),
    );
    const viewer = await screen.findByRole('dialog', { name: 'Photos' });
    const img = (n: number) => within(viewer).getByRole('img', { name: `Photo ${n} of 2` });
    const sign = signer(state);
    sign();
    fireEvent.error(img(1));
    await waitFor(() =>
      expect(img(1)).toHaveAttribute('src', 'data:image/png;base64,display1/signed1'),
    );
    fireEvent.load(img(1));
    // Signed together, so expired together: the second is on its new link before it is shown.
    await user.click(within(viewer).getByRole('button', { name: 'Next photo' }));
    expect(img(2)).toHaveAttribute('src', 'data:image/png;base64,display2/signed1');
    fireEvent.load(img(2));
    await user.click(within(viewer).getByRole('button', { name: 'Previous photo' }));
    sign();
    fireEvent.error(img(1));
    await waitFor(() =>
      expect(img(1)).toHaveAttribute('src', 'data:image/png;base64,display1/signed2'),
    );
  });

  it("the Inbox's keys work after a look at the photo from the search box", async () => {
    wide();
    const { user } = await renderApp('/inbox?f.kind=draft', { state: withPhotos() });
    const pane = await screen.findByRole('region', { name: 'The current item' }, { timeout: 3000 });
    const photo = await within(pane).findByRole('button', { name: 'Photo 1 of 2' });
    const search = screen.getByRole('searchbox');
    await user.click(search);
    await user.click(photo);
    await screen.findByRole('dialog', { name: 'Photos' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Photos' })).toBeNull());
    await waitFor(() => expect(photo).toHaveFocus());
    await user.keyboard('e');
    expect(await within(pane).findByRole('textbox', { name: /^Name/ })).toBeInTheDocument();
    expect(search).toHaveValue('');
  });

  it('shows a photo that is left when the one open full screen is removed elsewhere', async () => {
    wide();
    const state = withPhotos();
    const { user, queryClient } = await renderApp('/inbox?f.kind=draft', { state });
    const pane = await screen.findByRole('region', { name: 'The current item' }, { timeout: 3000 });
    await user.click(await within(pane).findByRole('button', { name: 'Photo 1 of 2' }));
    const viewer = await screen.findByRole('dialog', { name: 'Photos' });
    await user.click(within(viewer).getByRole('button', { name: 'Next photo' }));
    state.capture.inbox.find((i) => i.id === I.draft)?.photos?.pop();
    await act(() => queryClient.invalidateQueries({ queryKey: captureKeys.inbox.all }));
    expect(await within(viewer).findByRole('img', { name: 'Photo 1 of 1' })).toBeInTheDocument();
  });

  it('a card in the list keeps the thumbnail, and tapping it opens the photo full screen', async () => {
    const { user } = await renderApp('/inbox?f.kind=draft', { state: withPhotos() });
    const photo = await within(await inboxList()).findByRole(
      'button',
      { name: 'Photo 1 of 2' },
      { timeout: 3000 },
    );
    expect(photo.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,thumb1');
    await user.click(photo);
    const viewer = await screen.findByRole('dialog', { name: 'Photos' });
    expect(within(viewer).getByRole('img', { name: 'Photo 1 of 2' })).toHaveAttribute(
      'src',
      'data:image/png;base64,display1',
    );
  });

  it('a card in the list takes each new link, and opens the photo on the newest', async () => {
    const state = withPhotos();
    const { user, queryClient } = await renderApp('/inbox?f.kind=draft', { state });
    const photo = await within(await inboxList()).findByRole('button', { name: 'Photo 1 of 2' });
    // A thumbnail has nothing to ask again with, so it can't stay on a link that has expired.
    signer(state)();
    await act(() => queryClient.invalidateQueries({ queryKey: captureKeys.inbox.all }));
    await waitFor(() =>
      expect(photo.querySelector('img')).toHaveAttribute(
        'src',
        'data:image/png;base64,thumb1/signed1',
      ),
    );
    await user.click(photo);
    const viewer = await screen.findByRole('dialog', { name: 'Photos' });
    expect(within(viewer).getByRole('img', { name: 'Photo 1 of 2' })).toHaveAttribute(
      'src',
      'data:image/png;base64,display1/signed1',
    );
  });

  it('a viewer everywhere has no inbox entry, and the page says why', async () => {
    const state = ownerScenario();
    state.locations = state.locations.map((l) => ({ ...l, role: 'viewer' as const }));
    await renderApp('/inbox', { state });
    expect(await screen.findByText('The inbox is for members')).toBeInTheDocument();
    // Neither the sidebar nor the phone's tab bar offers it.
    for (const nav of screen.getAllByRole('navigation', { name: 'Main' }))
      expect(within(nav).queryByRole('link', { name: /^Inbox/ })).toBeNull();
  });

  it('mirrors in Arabic', async () => {
    await renderApp('/inbox', { locale: 'ar' });
    await screen.findByRole('list', { name: 'الوارد' }, { timeout: 3000 });
    expect(document.documentElement.dir).toBe('rtl');
    expectLogicalOnly();
  });
});
