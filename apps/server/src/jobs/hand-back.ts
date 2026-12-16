import type { JobMeta } from './boss.js';

// What a job that waits on a model carries when Kept stops and it hands its work back (#688):
// the work is sent again as a new job, whose pg-boss retries start from zero, so the count of
// hand-backs and the attempts the earlier jobs spent travel in its data.
//
// - `handBacks` bounds the hand-backs: past MAX_HAND_BACKS a stop takes the ordinary path (the
//   cut call is a retryable failure: pg-boss's retry, or the end after the last attempt), so
//   work stopped again and again can't run for ever.
// - `spent` keeps the attempts: a photo handed back on its last retry has no more retries in the
//   next process than it had here. A hand-back spends none itself.

/** Hand-backs one piece of work may make; the next stop takes the ordinary path. */
export const MAX_HAND_BACKS = 3;

/** What a job's data says about earlier hand-backs (the fields a hand-back writes). */
export type HandBackData = { handBacks?: number; spent?: number };

const count = (v: unknown): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, 100) : 0;

/** The run's facts with what the job's data carries from earlier hand-backs. */
export function withHandBacks(job: JobMeta | undefined, data: unknown): JobMeta | undefined {
  if (!job) return job;
  const d = (data ?? {}) as HandBackData;
  return { ...job, handBacks: count(d.handBacks), spent: count(d.spent) };
}

/** Attempts spent before this run: by earlier jobs of the same work, then by pg-boss here. */
export const attemptsSpent = (job: JobMeta | undefined): number =>
  (job?.spent ?? 0) + (job?.retryCount ?? 0);

/** Whether pg-boss runs the work again after a throw, counting the attempts carried over. */
export const retriesLeft = (job: JobMeta | undefined): boolean =>
  job !== undefined && attemptsSpent(job) < job.retryLimit;

/** The ledger's attempt number (1-based, at most 20). */
export const attemptOf = (job: JobMeta | undefined): number => Math.min(20, attemptsSpent(job) + 1);

/** Whether this run may still hand its work back. */
export const mayHandBack = (job: JobMeta | undefined): boolean =>
  (job?.handBacks ?? 0) < MAX_HAND_BACKS;

/** The data fields of the job a hand-back sends. */
export const nextHandBack = (job: JobMeta | undefined): Required<HandBackData> => ({
  handBacks: (job?.handBacks ?? 0) + 1,
  spent: attemptsSpent(job),
});
