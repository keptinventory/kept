/**
 * `extractionPollInterval` (#650): a thing's page looks again while its latest attempt is being
 * named, and once more when a provider wait the server re-sends on its own runs out. A wait with
 * no end (a rejected key, no provider) and every settled state wait for a person, so nothing polls
 * there. The inbox looks again at the soonest of its items.
 */
import { EXTRACTION_STATUSES } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import {
  type ExtractionLike,
  extractionIsPending,
  extractionPollInterval,
  inboxPollInterval,
  NAMING_POLL_MS,
} from './queries';
import type { ExtractionAttempt, ExtractionState } from './types';

const NOW = Date.parse('2026-10-03T10:00:00.000Z');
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
