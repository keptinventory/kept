/**
 * `extractionPollInterval` (#650): a thing's page looks again while its latest attempt is being
 * named, and once more when a provider wait the server re-sends on its own runs out. A wait with
 * no end (a rejected key, no provider) and every settled state wait for a person, so nothing polls
 * there. The inbox looks again at the soonest of its items. Coming back to a hidden tab looks
 * again at once while something is pending.
 */
import { EXTRACTION_STATUSES } from '@kept/shared';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../queries';
import {
  captureApi,
  type ExtractionLike,
  extractionIsPending,
  extractionPollInterval,
  inboxPollInterval,
  NAMING_POLL_MS,
  resetNamingClock,
  useExtractions,
  useInbox,
} from './queries';
import type { ExtractionAttempt, ExtractionState, InboxItem, InboxPage } from './types';

const NOW = Date.parse('2026-10-03T10:00:00.000Z');

// The page's naming clock (how long each attempt has stood still) is module state: every case
// starts with a page that has seen nothing.
beforeEach(() => {
  resetNamingClock();
});
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

const attempt = (
  status: ExtractionState,
  extra: Partial<ExtractionAttempt> = {},
): ExtractionAttempt => ({
  id: 'attempt',
  attempt: 1,
  mode: 'thing',
  status,
  statusReason: null,
  pausedUntil: null,
  createdAt: at(-60_000),
  model: null,
  applied: [],
  call: null,
  ...extra,
});

const waiting = (statusReason: string | null, pausedUntil: string | null) =>
  attempt('waiting_provider', { statusReason, pausedUntil });

const NAMING: readonly ExtractionState[] = ['queued', 'running'];
/** The server never re-sends these (job.ts `waitingForProvider`, breaker.ts `auth` → FOREVER). */
const ENDLESS = ['auth', 'no_provider'];
/** The breaker's and the provider's finite waits (ai/call.ts), re-sent by `sendLater`. */
const FINITE = ['rate_limited', 'limits', 'tpm', 'concurrency', 'quota', 'provider_down', null];

describe('extractionPollInterval', () => {
  it.each(NAMING)('polls every NAMING_POLL_MS while the attempt is %s', (status) => {
    expect(extractionPollInterval(attempt(status), NOW)).toBe(NAMING_POLL_MS);
  });

  it.each(EXTRACTION_STATUSES.filter((s) => !NAMING.includes(s) && s !== 'waiting_provider'))(
    'does not poll when the attempt is %s',
    (status) => {
      expect(extractionPollInterval(attempt(status), NOW)).toBe(false);
    },
  );

  it('does not poll a thing AI never touched', () => {
    expect(extractionPollInterval(undefined, NOW)).toBe(false);
  });

  describe('waiting for a provider', () => {
    it.each(ENDLESS)('never polls a wait with no end (%s): a person acts', (reason) => {
      expect(extractionPollInterval(waiting(reason, at(20_000)), NOW)).toBe(false);
      expect(extractionPollInterval(waiting(reason, at(-5_000)), NOW)).toBe(false);
      expect(extractionPollInterval(waiting(reason, null), NOW)).toBe(false);
      expect(extractionPollInterval(waiting(reason, 'infinity'), NOW)).toBe(false);
    });

    it.each(FINITE)('looks again when the wait ends (%s): the server re-sends it', (reason) => {
      expect(extractionPollInterval(waiting(reason, at(20_000)), NOW)).toBe(20_000);
      expect(extractionPollInterval(waiting(reason, at(-5_000)), NOW)).toBe(NAMING_POLL_MS);
      expect(extractionPollInterval(waiting(reason, null), NOW)).toBe(NAMING_POLL_MS);
    });

    it('never looks sooner than NAMING_POLL_MS', () => {
      expect(extractionPollInterval(waiting('rate_limited', at(1_000)), NOW)).toBe(NAMING_POLL_MS);
    });

    it('treats an end it cannot read as a short wait', () => {
      expect(extractionPollInterval(waiting('rate_limited', 'soon'), NOW)).toBe(NAMING_POLL_MS);
    });

    it('reads the server\'s "infinity" as no end, whatever the reason', () => {
      // Postgres `infinity` reaches the client as that word (extraction/routes.ts `iso`).
      expect(extractionPollInterval(waiting('quota', 'infinity'), NOW)).toBe(false);
      expect(extractionPollInterval(waiting(null, 'infinity'), NOW)).toBe(false);
    });

    it('treats an end further than a day away as no end', () => {
      // A browser timer longer than 2^31-1 ms overflows and fires at once, which would poll
      // without pause; the server's longest finite wait is an hour (breaker.ts MAX_TRIP_MS).
      const forever = new Date(8.64e15).toISOString();
      expect(extractionPollInterval(waiting('quota', forever), NOW)).toBe(false);
      expect(extractionPollInterval(waiting('quota', at(25 * 3_600_000)), NOW)).toBe(false);
    });
  });

  it('covers every extraction status', () => {
    // A new status added to the shared list lands here first, so its polling is decided on purpose.
    const decided: readonly ExtractionState[] = [
      'queued',
      'running',
      'succeeded',
      'failed',
      'paused_budget',
      'waiting_provider',
      'no_provider',
      'superseded',
    ];
    expect([...EXTRACTION_STATUSES].sort()).toEqual([...decided].sort());
  });
});

describe('backing off when nothing moves', () => {
  // A row nothing moves any more (its job found it gone and stopped, extraction/job.ts claim)
  // would be polled every NAMING_POLL_MS for as long as the page is open. The longer an attempt
  // stands still, the less often the page looks: a tenth of the time, never under NAMING_POLL_MS,
  // never over a minute.
  const MINUTE = 60_000;
  /** A visible page polling: one look a minute (the slowest it is ever asked for) in between. */
  const watch = (look: (t: number) => unknown, fromMinute: number, toMinute: number) => {
    for (let m = fromMinute; m < toMinute; m++) look(NOW + m * MINUTE);
  };

  it.each(NAMING)('a fresh attempt, %s, is looked at every NAMING_POLL_MS', (status) => {
    expect(extractionPollInterval({ id: `fresh-${status}`, status }, NOW)).toBe(NAMING_POLL_MS);
  });

  it.each(NAMING)('one the page has watched %s for 20 minutes, once a minute', (status) => {
    const stuck: ExtractionLike = { id: `stuck-${status}`, status };
    const look = (t: number) => extractionPollInterval(stuck, t);
    expect(look(NOW)).toBe(NAMING_POLL_MS);
    expect(look(NOW + 20_000)).toBe(NAMING_POLL_MS);
    expect(look(NOW + MINUTE)).toBe(6_000);
    watch(look, 2, 20);
    expect(look(NOW + 20 * MINUTE)).toBe(MINUTE);
  });

  it('the first naming after a 20-minute wait is looked at every NAMING_POLL_MS', () => {
    // Running, then a breaker trip; the server claims the re-sent attempt straight back to
    // running (extraction/job.ts claim). The wait is not the naming standing still.
    const id = 'after-trip';
    expect(extractionPollInterval({ id, status: 'running' }, NOW)).toBe(NAMING_POLL_MS);
    const end = NOW + 3_000 + 20 * MINUTE;
    const trip: ExtractionLike = {
      id,
      status: 'waiting_provider',
      statusReason: 'provider_down',
      pausedUntil: new Date(end).toISOString(),
    };
    expect(extractionPollInterval(trip, NOW + 3_000)).toBe(20 * MINUTE);
    expect(extractionPollInterval({ id, status: 'running' }, end + 1_000)).toBe(NAMING_POLL_MS);
  });

  it('the first naming after a 60 s rate limit is looked at every NAMING_POLL_MS', () => {
    const id = 'after-rate-limit';
    expect(extractionPollInterval({ id, status: 'running' }, NOW)).toBe(NAMING_POLL_MS);
    const end = NOW + 3_000 + MINUTE;
    const limited: ExtractionLike = {
      id,
      status: 'waiting_provider',
      statusReason: 'rate_limited',
      pausedUntil: new Date(end).toISOString(),
    };
    expect(extractionPollInterval(limited, NOW + 3_000)).toBe(MINUTE);
    expect(extractionPollInterval({ id, status: 'running' }, end + 1_000)).toBe(NAMING_POLL_MS);
  });

  it('a page that was not watching starts the clock again when it looks again', () => {
    // Seen running, the page left (no poll), opened 30 minutes later with the attempt running
    // again after a whole wait it never saw: that is no reason to look only once a minute.
    const running: ExtractionLike = { id: 'away-and-back', status: 'running' };
    const look = (t: number) => extractionPollInterval(running, t);
    expect(look(NOW)).toBe(NAMING_POLL_MS);
    expect(look(NOW + 30 * MINUTE)).toBe(NAMING_POLL_MS);
    expect(look(NOW + 30 * MINUTE + NAMING_POLL_MS)).toBe(NAMING_POLL_MS);
  });

  it('an old attempt the server re-sends after its wait is looked at every NAMING_POLL_MS again', () => {
    // A waiting attempt is claimed straight to running and keeps its createdAt (extraction/job.ts
    // claim): its age is not how long it has been running, so the clock starts at the change.
    const resent = attempt('waiting_provider', {
      id: 'resent',
      statusReason: 'provider_down',
      pausedUntil: at(-1_000),
      createdAt: at(-3 * 3_600_000),
    });
    expect(extractionPollInterval(resent, NOW)).toBe(NAMING_POLL_MS);
    const running = { ...resent, status: 'running' as const, pausedUntil: null };
    expect(extractionPollInterval(running, NOW + 5_000)).toBe(NAMING_POLL_MS);
  });

  it('a wait that ended 20 minutes ago is looked at once a minute', () => {
    expect(extractionPollInterval(waiting('rate_limited', at(-20 * MINUTE)), NOW)).toBe(MINUTE);
    expect(extractionPollInterval(waiting('rate_limited', at(-MINUTE)), NOW)).toBe(6_000);
  });

  it('a wait ending in 20 s is looked at when it ends, as before', () => {
    expect(extractionPollInterval(waiting('rate_limited', at(20_000)), NOW)).toBe(20_000);
  });

  it('a wait whose end it cannot read backs off from when the page first saw it', () => {
    const unread: ExtractionLike = { id: 'unread', status: 'waiting_provider', pausedUntil: null };
    const look = (t: number) => extractionPollInterval(unread, t);
    expect(look(NOW)).toBe(NAMING_POLL_MS);
    watch(look, 1, 20);
    expect(look(NOW + 20 * MINUTE)).toBe(MINUTE);
  });

  it('the inbox backs off the same way, by attempt', () => {
    const pages = (status: ExtractionState) => [
      { items: [{ extraction: { id: 'inbox-stuck', status } }] },
    ];
    const look = (t: number) => inboxPollInterval(pages('queued'), t);
    expect(look(NOW)).toBe(NAMING_POLL_MS);
    watch(look, 1, 20);
    expect(look(NOW + 20 * MINUTE)).toBe(MINUTE);
    // It moved: the clock starts again.
    expect(inboxPollInterval(pages('running'), NOW + 21 * MINUTE)).toBe(NAMING_POLL_MS);
  });
});

describe('extractionIsPending', () => {
  it('is true exactly when the page would look again', () => {
    expect(extractionIsPending(attempt('queued'), NOW)).toBe(true);
    expect(extractionIsPending(attempt('running'), NOW)).toBe(true);
    expect(extractionIsPending(waiting('rate_limited', at(20_000)), NOW)).toBe(true);
    expect(extractionIsPending(waiting('rate_limited', at(-5_000)), NOW)).toBe(true);
    expect(extractionIsPending(waiting('auth', null), NOW)).toBe(false);
    expect(extractionIsPending(waiting('no_provider', null), NOW)).toBe(false);
    expect(extractionIsPending(attempt('succeeded'), NOW)).toBe(false);
    expect(extractionIsPending(attempt('paused_budget'), NOW)).toBe(false);
    expect(extractionIsPending(undefined, NOW)).toBe(false);
  });
});

describe('inboxPollInterval', () => {
  const item = (extraction?: ExtractionLike) => ({ extraction });
  const page = (...items: ReturnType<typeof item>[]) => ({ items });
  const wait = (ms: number): ExtractionLike => ({
    status: 'waiting_provider',
    statusReason: 'rate_limited',
    pausedUntil: at(ms),
  });

  it('is the soonest of its items, across pages', () => {
    const pages = [
      page(item(wait(20_000)), item(undefined)),
      page(item({ status: 'running' }), item({ status: 'succeeded' })),
    ];
    expect(inboxPollInterval(pages, NOW)).toBe(NAMING_POLL_MS);
    expect(inboxPollInterval([page(item(wait(20_000)), item(wait(8_000)))], NOW)).toBe(8_000);
  });

  it('is the wait when only a provider wait is pending', () => {
    expect(inboxPollInterval([page(item(wait(20_000)), item({ status: 'succeeded' }))], NOW)).toBe(
      20_000,
    );
  });

  it('is false with nothing pending', () => {
    const settled = page(
      item({ status: 'succeeded' }),
      item({ status: 'paused_budget' }),
      item({ status: 'waiting_provider', statusReason: 'auth' }),
      item({ status: 'waiting_provider', pausedUntil: 'infinity' }),
      item(undefined),
    );
    expect(inboxPollInterval([settled], NOW)).toBe(false);
    expect(inboxPollInterval([], NOW)).toBe(false);
    expect(inboxPollInterval(undefined, NOW)).toBe(false);
  });
});

describe('coming back to the page', () => {
  // A tab in the background skips its poll ticks (query-core's refetch interval), and the app
  // turns refetch-on-focus off (createQueryClient): a wait that ends while the tab is hidden is
  // looked at when the person comes back, not a whole interval later.
  const fresh = () => {
    const client = createQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    return { client, wrapper };
  };
  const comeBack = () =>
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  /** A breaker trip: the server re-sends it in twenty minutes, so no tick falls in this test. */
  const tripped = () =>
    attempt('waiting_provider', {
      statusReason: 'provider_down',
      pausedUntil: new Date(Date.now() + 20 * 60_000).toISOString(),
    });

  afterEach(() => {
    focusManager.setFocused(undefined);
    vi.restoreAllMocks();
  });

  it.each([
    ['a pending attempt', tripped, 2],
    ['a settled attempt', () => attempt('succeeded'), 1],
  ])('the thing page, %s: looks again on focus only while pending', async (_, latest, calls) => {
    const get = vi.spyOn(captureApi, 'extractions').mockResolvedValue({ items: [latest()] });
    const { client, wrapper } = fresh();
    const { result } = renderHook(() => useExtractions('thing'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);
    comeBack();
    await settle();
    await waitFor(() => expect(get).toHaveBeenCalledTimes(calls));
    client.clear();
  });

  it.each([
    ['a pending item', tripped, 2],
    ['a settled item', () => attempt('succeeded'), 1],
  ])('the inbox, %s: looks again on focus only while pending', async (_, latest, calls) => {
    const item = (extraction: ExtractionAttempt) =>
      ({ id: 'item', kind: 'draft', extraction }) as unknown as InboxItem;
    const get = vi
      .spyOn(captureApi, 'inbox')
      .mockResolvedValue({ items: [item(latest())], next_cursor: null } as unknown as InboxPage);
    const { client, wrapper } = fresh();
    const { result } = renderHook(() => useInbox(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);
    comeBack();
    await settle();
    await waitFor(() => expect(get).toHaveBeenCalledTimes(calls));
    client.clear();
  });
});
