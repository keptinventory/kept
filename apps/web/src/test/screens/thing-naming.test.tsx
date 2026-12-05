/**
 * A thing's page follows AI naming its photo (#650): "Naming…" looks again on its own, and when
 * the extraction ends the heading shows the name without a reload or a navigation. A read that
 * kept nothing says so (#649).
 */
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { capturePaths } from '@/api/capture/paths';
import { NAMING_POLL_MS } from '@/api/capture/queries';
import type { AiCallSummary, ExtractionAttempt } from '@/api/capture/types';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { inventoryPaths as p } from '@/api/inventory/paths';
import { ownerScenario } from '@/api/mock/fixtures';
import { findHeading, renderApp } from '@/test/app';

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

// #649 (D409): an answer whose every thing was dropped is a failure that says so, beside the call
// it cost; an answer that found nothing says that, not only the AI line.
describe('a read that kept nothing', () => {
  const call: AiCallSummary = {
    id: 'c0ffee00-0000-4000-8000-000000000649',
    model: 'google/gemma-4-26b-a4b',
    providerKind: 'openai_compatible',
    tokens: 1640,
    images: 1,
    costSource: 'unknown',
    paidBy: { scope: 'account', label: 'Home', mine: true },
    outcome: 'ok',
  };
  const ended = (over: Partial<ExtractionAttempt>) => {
    const state = ownerScenario();
    const attempt = state.capture.extractions[T.draft]?.[0];
    if (!attempt) throw new Error('fixture');
    Object.assign(attempt, { statusReason: null, pausedUntil: null, applied: [], call, ...over });
    return state;
  };

  it('every thing in the answer dropped: "Couldn\'t read this photo" says why, beside the call', async () => {
    const state = ended({ status: 'failed', statusReason: 'no_object' });
    await renderApp(`/t/${T.draft}`, { state });
    await findHeading('Untitled');
    expect(
      await screen.findByText("Couldn't read this photo, nothing in the answer could be used"),
    ).toBeInTheDocument();
    expect(screen.getByText(/1\.6K tokens/)).toBeInTheDocument();
  });

  it('nothing in the photo: one plain line says AI found nothing', async () => {
    const state = ended({ status: 'succeeded', found: 0 });
    await renderApp(`/t/${T.draft}`, { state });
    await findHeading('Untitled');
    expect(await screen.findByText('AI found nothing in this photo')).toBeInTheDocument();
    // Not a failure: the fixture's older capped call reads "Couldn't read…" in the history.
    expect(
      screen.queryByText("Couldn't read this photo, nothing in the answer could be used"),
    ).toBeNull();
  });

  it('a read that named the thing says nothing more', async () => {
    const state = ended({ status: 'succeeded', applied: ['name'] });
    await renderApp(`/t/${T.draft}`, { state });
    await findHeading('Untitled');
    await screen.findByText(/1\.6K tokens/);
    expect(screen.queryByText('AI found nothing in this photo')).toBeNull();
  });
});
