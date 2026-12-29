/**
 * What's new in Kept for a release with no Highlights (fixes only): every update says something.
 * A short card, "Updated to" the version, "Fixes and small improvements" and the notes link, plus
 * the releases the person missed, if any. The rules hold: once per version per person, never on a
 * brand-new account, and Help shows it again.
 * The build's version comes from `virtual:kept-whats-new`, its words from
 * `virtual:kept-whats-new/card`: here an invented release.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inventoryPaths } from '@/api/inventory/paths';
import { ownerScenario } from '@/api/mock/fixtures';
import { hintSlot } from '@/components/hints/use-hint';
import { whatsNew } from '@/components/whats-new';
import { expectLogicalOnly } from '@/test/render';
import { findHeading, renderApp } from '../app';

vi.mock('virtual:kept-whats-new', () => ({
  default: { version: '9.4.3', listed: true, fixesOnly: true },
}));
vi.mock('virtual:kept-whats-new/card', () => ({
  default: {
    slides: [],
    earlier: [
      {
        version: '9.4.2',
        highlights: [{ title: 'Shelf view', line: 'Every shelf side by side.', icon: 'places' }],
      },
      { version: '9.4.1', highlights: [] },
    ],
    beyond: null,
  },
}));

const KEY = 'whats_new.9.4.3';
const at = new Date().toISOString();

/** A person who last saw `from`'s card. */
function cameFrom(from: string) {
  const state = ownerScenario();
  state.inventory.hints.push({ key: `whats_new.${from}`, seenAt: at, dismissedAt: at });
  return state;
}

afterEach(() => {
  cleanup();
  whatsNew.reset();
  hintSlot.release('whats_new');
});

const card = () => screen.queryByRole('dialog', { name: "What's new in Kept" });

describe("What's new for a release without highlights", () => {
  it('shows a short card: the version, fixes and small improvements, the notes; Got it records it', async () => {
    const { user, mock } = await renderApp('/', { state: cameFrom('9.4.2') });
    const dialog = await screen.findByRole('dialog', { name: "What's new in Kept" });
    expect(dialog).toHaveTextContent('Updated to 9.4.3');
    expect(dialog).toHaveTextContent('from 9.4.2');
    expect(dialog).toHaveTextContent('Fixes and small improvements');
    expect(within(dialog).queryByRole('region', { name: 'Highlights' })).toBeNull();
    expect(within(dialog).getByRole('link', { name: /Full release notes/ })).toHaveAttribute(
      'href',
      'https://github.com/keptinventory/kept/releases/tag/v9.4.3',
    );
    // Came from the release just before: nothing missed.
    expect(within(dialog).queryByRole('button', { name: /^Also since/ })).toBeNull();
    expectLogicalOnly();
    await user.click(within(dialog).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(card()).toBeNull());
    await waitFor(() =>
      expect(mock.lastCall('PUT', inventoryPaths.hint(KEY))?.body).toEqual({ dismissed: true }),
    );
  });

  it('with the releases missed since the person’s last one', async () => {
    const { user } = await renderApp('/', { state: cameFrom('9.4.0') });
    const dialog = await screen.findByRole('dialog', { name: "What's new in Kept" });
    const fold = within(dialog).getByRole('button', { name: 'Also since 9.4.0: 9.4.1, 9.4.2' });
    await user.click(fold);
    const missed = within(dialog).getByRole('region', { name: 'Also since 9.4.0: 9.4.1, 9.4.2' });
    expect(missed).toHaveTextContent('Shelf view');
    expect(missed).toHaveTextContent('Fixes and small improvements');
  });

  it('on a brand-new account records the version and shows nothing', async () => {
    const { mock } = await renderApp('/');
    await waitFor(() =>
      expect(mock.lastCall('PUT', inventoryPaths.hint(KEY))?.body).toEqual({ dismissed: true }),
    );
    expect(card()).toBeNull();
  });

  it('is in Help, and Help opens it', async () => {
    const state = cameFrom('9.4.2');
    state.inventory.hints.push({ key: KEY, seenAt: at, dismissedAt: at });
    const { user } = await renderApp('/help', { state });
    await findHeading('Help');
    expect(card()).toBeNull();
    expect(screen.getByRole('main')).toHaveTextContent(
      'Version 9.4.3: fixes and small improvements.',
    );
    await user.click(screen.getByRole('button', { name: "What's new" }));
    const dialog = await screen.findByRole('dialog', { name: "What's new in Kept" });
    expect(dialog).toHaveTextContent('Updated to 9.4.3');
    expect(dialog).toHaveTextContent('Fixes and small improvements');
  });
});
