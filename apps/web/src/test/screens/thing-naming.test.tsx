/**
 * A thing's page follows AI naming its photo (#650): "Naming…" looks again on its own, and when
 * the extraction ends the heading shows the name without a reload or a navigation.
 */
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { capturePaths } from '@/api/capture/paths';
import { NAMING_POLL_MS } from '@/api/capture/queries';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';

// Whole-app renders under a parallel run can pass the 5 s default.
vi.setConfig({ testTimeout: 15_000 });

const T = INV_IDS.thing;

describe('a thing being named', () => {
  it('reads "Naming…", looks again on its own, and shows the name when it arrives', async () => {
    // The home office draft's attempt is paused in the fixtures; here AI is reading its photo.
    const state = ownerScenario();
    const attempt = state.capture.extractions[T.draft]?.[0];
    if (!attempt) throw new Error('fixture');
    Object.assign(attempt, { status: 'running', statusReason: null, pausedUntil: null });

    const { mock } = await renderApp(`/t/${T.draft}`, { state });
    await findHeading('Untitled');
    expect(await screen.findByText('Naming…')).toBeInTheDocument();

    const gets = (path: string) =>
      mock.calls.filter((c) => c.method === 'GET' && c.path === path).length;
    const extractions = capturePaths.thingExtractions(T.draft);
    const polled = gets(extractions);
    await waitFor(() => expect(gets(extractions)).toBeGreaterThan(polled), {
      timeout: NAMING_POLL_MS + 2000,
    });

    // The server finishes: the attempt succeeded and the thing has its name.
    const detailBefore = gets(p.thing(T.draft));
    const thing = mock.state.inventory.things.find((x) => x.id === T.draft);
    if (!thing) throw new Error('fixture');
    thing.name = 'Torque wrench';
    Object.assign(attempt, { status: 'succeeded', applied: ['name'] });

    await screen.findByRole(
      'heading',
      { name: 'Torque wrench' },
      { timeout: NAMING_POLL_MS + 3000 },
    );
    expect(gets(p.thing(T.draft))).toBeGreaterThan(detailBefore);
    expect(screen.queryByText('Naming…')).toBeNull();
  });
});
