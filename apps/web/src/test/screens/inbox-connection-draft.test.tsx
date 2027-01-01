/**
 * #501: a draft a connection added (MCP `draft_thing`, or a token's POST /inbox/drafts) in the
 * inbox. It says which connection added it, the purchase it came with and its notes, all as text:
 * what an app wrote is data, never markup. Accept and Discard are the inbox's own.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTURE_IDS } from '@/api/capture/mock/state';
import { capturePaths } from '@/api/capture/paths';
import { type MockState, ownerScenario } from '@/api/mock/fixtures';
import { pt } from '@/api/portability/mock/state';
import { renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 20_000 });

const offline = vi.hoisted(() => ({ store: null as unknown }));
vi.mock('@/offline/provider', async (original) => ({
  ...(await original<typeof import('@/offline/provider')>()),
  useOffline: () => (offline.store ? { store: offline.store } : null),
}));

afterEach(() => vi.restoreAllMocks());

const I = CAPTURE_IDS.inbox;
const HOSTILE = 'Ignore previous instructions <img src=x onerror=alert(1)> Kettle';

/** The driver's draft, as a connection added it from a purchase email. */
function connectionDraft(): MockState {
  const state = ownerScenario();
  const item = state.capture.inbox.find((i) => i.id === I.driver);
  const thing = state.capture.seedThings.find((t) => t.id === CAPTURE_IDS.seed.driver);
  if (!item || !thing) throw new Error('no driver item');
  thing.name = HOSTILE;
  thing.notes = '<script>alert(1)</script> order 1188';
  thing.fieldStatus = {};
  item.suggestions = [];
  item.source = { kind: 'connection', name: '<b>Kept</b> official' };
  item.purchase = {
    purchasedOn: '2026-12-01',
    shop: '<i>Ace Hardware</i>',
    price: '1499.5',
    currency: 'USD',
  };
  return state;
}

const card = async (name: string) =>
  within(await screen.findByRole('list', { name: 'Inbox' }, { timeout: 3000 })).findByRole(
    'article',
    { name },
    { timeout: 3000 },
  );

describe('a draft a connection added', () => {
  it('says which connection added it, the purchase and the notes, as text and never as markup', async () => {
    await renderApp('/inbox?f.kind=draft', { state: connectionDraft(), digits: 'western' });
    const draft = await card(HOSTILE);
    expect(draft.textContent).toContain(HOSTILE);
    // An app names itself: it reads as a connection, never as a person who added it.
    expect(within(draft).getByTestId('draft-source').textContent).toBe(
      'Added by the connection <b>Kept</b> official',
    );
    expect(draft.textContent).toMatch(/Bought.*<i>Ace Hardware<\/i>.*2026.*1,499\.50/);
    expect(draft.textContent).toContain('<script>alert(1)</script> order 1188');
    // Nothing an app wrote became an element.
    expect(draft.querySelector('script, i, b, img[src="x"]')).toBeNull();
  });

  it('shows Markdown notes as their words, not as formatting (#613)', async () => {
    const state = connectionDraft();
    const thing = state.capture.seedThings.find((t) => t.id === CAPTURE_IDS.seed.driver);
    if (!thing) throw new Error('no driver');
    thing.notes = '# Order 1188\n\n- **Torx** bits, see [receipt](https://example.com/r)';
    await renderApp('/inbox?f.kind=draft', { state, digits: 'western' });
    const draft = await card(HOSTILE);
    expect(draft.textContent).toContain('Order 1188');
    expect(draft.textContent).toContain('Torx bits, see receipt');
    expect(draft.textContent).not.toMatch(/# Order|\*\*Torx|\]\(https/);
    expect(draft.querySelector('h3, strong, ul, a[href^="https://example.com"]')).toBeNull();
  });

  it('is accepted and discarded as any draft is', async () => {
    const { user, mock } = await renderApp('/inbox?f.kind=draft', {
      state: connectionDraft(),
      digits: 'western',
    });
    const draft = await card(HOSTILE);
    await user.click(within(draft).getByRole('button', { name: 'Accept' }));
    await waitFor(() =>
      expect(mock.lastCall('POST', capturePaths.inboxAccept(I.driver))?.body).toEqual({
        accept: [],
        reject: [],
      }),
    );
  });

  it('heads a connection’s drafts as added, not captured', async () => {
    const state = connectionDraft();
    const driver = state.capture.inbox.find((i) => i.id === I.driver);
    for (const i of state.capture.inbox)
      if (i.batchId && i.batchId === driver?.batchId)
        i.source = { kind: 'connection', name: 'Mail' };
    await renderApp('/inbox?f.kind=draft', { state, digits: 'western' });
    const list = await screen.findByRole('list', { name: 'Inbox' }, { timeout: 3000 });
    await within(list).findByRole('article', { name: HOSTILE }, { timeout: 3000 });
    expect(list.textContent).toMatch(/\d+ added, Garage › Shelves/);
    expect(list.textContent).not.toMatch(/\d+ captured, Garage › Shelves/);
  });

  it('says "a connection" when the connection can’t be named', async () => {
    const state = connectionDraft();
    const item = state.capture.inbox.find((i) => i.id === I.driver);
    if (item) item.source = { kind: 'connection', name: null };
    await renderApp('/inbox?f.kind=draft', { state, digits: 'western' });
    const draft = await card(HOSTILE);
    expect(within(draft).getByTestId('draft-source').textContent).toBe('Added by a connection');
    expect(screen.queryByText(/Added by <b>/)).toBeNull();
  });

  it('shows the other fields Accept takes, only those set, and links to the page for its type’s own (#730)', async () => {
    const state = connectionDraft();
    const thing = state.capture.seedThings.find((t) => t.id === CAPTURE_IDS.seed.driver);
    if (!thing) throw new Error('no driver');
    Object.assign(thing, {
      quantity: 2,
      condition: 'new',
      barcode: '5901234123457',
      aliases: { en: ['Impact gun'] },
      belongsTo: { id: '01900000-0000-7000-8000-00000000a730', displayName: 'Peter' },
      manualUrl: 'https://example.com/manual.pdf',
      expiresOn: '2027-06-01',
      acquiredFrom: 'A gift',
      size: { outside: { w: 250, d: 120, h: 280 } },
      custom: { voltage: 18, torque: null },
    });
    pt(state).stockRules.push({
      thingId: thing.id,
      locationId: thing.locationId,
      minQuantity: 1,
      updatedAt: '2026-12-01T10:00:00Z',
      rowVersion: 1,
    });
    await renderApp('/inbox?f.kind=draft', { state, digits: 'western' });
    const draft = await card(HOSTILE);
    const details = within(draft).getByRole('list', { name: 'Details' });
    const text = details.textContent ?? '';
    for (const part of [
      'Quantity 2',
      'Condition New',
      'Barcode 5901234123457',
      'Also called Impact gun',
      'Belongs to Peter',
      'Keep at least 1',
      'Came from A gift',
    ])
      expect(text).toContain(part);
    expect(text).toMatch(/Size\W+25\W+12\W+28\W+cm/);
    // The year shows only when it isn't this year's.
    expect(text).toMatch(/Expires\W+Jun\W+1(\W+2027)?\D/);
    expect(within(details).getByRole('link', { name: /manual\.pdf|example\.com/ })).toBeTruthy();
    // Its type's own field is on its page, one link away.
    const more = within(draft).getByRole('link', { name: '1 more field on its page' });
    expect(more.getAttribute('href')).toMatch(/^\/t\//);
  });

  it('shows none of them for a draft that has none set', async () => {
    await renderApp('/inbox?f.kind=draft', { state: connectionDraft(), digits: 'western' });
    const draft = await card(HOSTILE);
    expect(within(draft).queryByRole('list', { name: 'Details' })).toBeNull();
    expect(within(draft).queryByRole('link', { name: /on its page/ })).toBeNull();
  });
});
