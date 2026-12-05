/**
 * `extractionPollInterval` (#650): a thing's page looks again only while its latest attempt is
 * queued or running. Every other state waits for a person or a provider to come back, and the
 * paused banner and the waiting line have their own handling, so nothing polls there.
 */
import { EXTRACTION_STATUSES } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { extractionPollInterval, NAMING_POLL_MS } from './queries';
import type { ExtractionAttempt, ExtractionState } from './types';

const attempt = (status: ExtractionState): ExtractionAttempt => ({
  id: 'attempt',
  attempt: 1,
  mode: 'thing',
  status,
  statusReason: null,
  pausedUntil: null,
  createdAt: '2026-10-03T10:00:00.000Z',
  model: null,
  applied: [],
  call: null,
});

const NAMING: readonly ExtractionState[] = ['queued', 'running'];

describe('extractionPollInterval', () => {
  it.each(NAMING)('polls every NAMING_POLL_MS while the attempt is %s', (status) => {
    expect(extractionPollInterval(attempt(status))).toBe(NAMING_POLL_MS);
  });

  it.each(EXTRACTION_STATUSES.filter((s) => !NAMING.includes(s)))(
    'does not poll when the attempt is %s',
    (status) => {
      expect(extractionPollInterval(attempt(status))).toBe(false);
    },
  );

  it('does not poll a thing AI never touched', () => {
    expect(extractionPollInterval(undefined)).toBe(false);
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
