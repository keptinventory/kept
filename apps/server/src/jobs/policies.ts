// Every job type's policy (D166): how many attempts, how long one may
// run, and how long to wait between them. The policy table names the later steps' jobs
// (extraction, reminders, import/export, webhooks, backup); step 1's are set here in the same
// spirit: maintenance retries a couple of times with backoff, mail a few more because an SMTP
// server is often briefly away, and nothing runs for long. A job that exhausts its retries lands
// in pg-boss's `failed` state, which the admin's failed-jobs list shows (jobs/failed.ts).

import { AI_WAIT_SECONDS, EMBED_WAIT_SECONDS, TURN_LIMITS } from '@kept/shared';
import { MAX_INLINE_SLEEPS, MAX_INLINE_WAIT_MS } from '../ai/pacing.js';

export type JobPolicy = {
  /** Retries after the first attempt (pg-boss `retryLimit`). */
  retryLimit: number;
  /** Seconds before the first retry; with `retryBackoff` it roughly doubles each time. */
  retryDelay: number;
  retryBackoff: boolean;
  /** How long one attempt may run before pg-boss fails it (and retries, if any are left). */
  expireInSeconds: number;
};

const MAINTENANCE: JobPolicy = {
  retryLimit: 2,
  retryDelay: 60,
  retryBackoff: true,
  expireInSeconds: 300,
};
const MAIL: JobPolicy = { retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 60 };

/** The longest one call may take inside a job: up to `MAX_INLINE_SLEEPS` sleeps for the pacer
 * (ai/call.ts admitCall), then its wait for the answer. A job that makes calls outlasts its
 * longest run of them, or pg-boss would expire a job whose call is still waiting and run it
 * again beside it. */
const callSeconds = (waitSeconds: number) =>
  (MAX_INLINE_SLEEPS * MAX_INLINE_WAIT_MS) / 1000 + waitSeconds;
/** A model call at the longest wait a provider may set (#610; 80 s unless set): 30 + 240 s. */
const MODEL_CALL = callSeconds(AI_WAIT_SECONDS.max);
/** A query's embedding (search by meaning): 30 + 80 s. */
const EMBED_CALL = callSeconds(EMBED_WAIT_SECONDS);
/** A room photo's read and, for the last photo, the merge after it: two calls in one job. A floor
 * plan's PDF page (up to 45 s to draw) and its one call fit inside the same. */
const EXTRACT_EXPIRY = 2 * MODEL_CALL + 30;
/** An assistant turn starts no step after its 180 s (TURN_LIMITS); the last step's model call
 * may then take its whole time, and the step's tool calls after it (at most
 * `maxToolCallsPerStep`) may each embed a query for search by meaning. */
const TURN_EXPIRY =
  TURN_LIMITS.turnTimeoutMs / 1000 + MODEL_CALL + TURN_LIMITS.maxToolCallsPerStep * EMBED_CALL + 20;
/** A thing's embedding: one request, then the store. */
const EMBED_THING_EXPIRY = EMBED_CALL + 30;

export const JOB_POLICIES = {
  'repair-orphans': MAINTENANCE,
  'expire-memberships': { ...MAINTENANCE, retryDelay: 30, expireInSeconds: 120 },
  'audit-partitions': { ...MAINTENANCE, retryLimit: 3, expireInSeconds: 60 },
  'prune-stale-rows': MAINTENANCE,
  // Runs every 15 minutes anyway: one retry, then the next run.
  'check-admin-alerts': {
    retryLimit: 1,
    retryDelay: 30,
    retryBackoff: false,
    expireInSeconds: 120,
  },
  // Rebuilds search and path caches for a location, sent by requests (a type
  // rename, a registry merge) and by `kept admin`; large locations take a while.
  reindex: { ...MAINTENANCE, expireInSeconds: 900 },
  // Empties the trash and purges deleted locations and unattached files, daily;
  // a big backlog takes a while, and the next day's run carries on where it stopped.
  purge: { ...MAINTENANCE, expireInSeconds: 1800 },
  'notify-owner-new-member': MAIL,
  'send-invite-mail': MAIL,
  // Step 3. Extraction: two retries for a provider's brief outage, and long enough for the
  // longest honest attempt (EXTRACT_EXPIRY); a hung provider is still cut off by callModel's own
  // wait. The stale-run check in extraction/job.ts reads the same expiry.
  extract: {
    retryLimit: 2,
    retryDelay: 20,
    retryBackoff: true,
    expireInSeconds: EXTRACT_EXPIRY,
  },
  // A CSV import is resumable: a failure is shown and resumed by the person, never retried
  // behind their back; 10,000 rows take a while.
  'import-csv': { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 7200 },
  // PDF text runs in a limited child process with a 20 s limit; one retry.
  'pdf-text': { retryLimit: 1, retryDelay: 30, retryBackoff: true, expireInSeconds: 60 },
  // Daily: llm_calls partitions ahead, old partitions rolled up and dropped, counters pruned.
  'ai-maintenance': MAINTENANCE,
  // Step 3 (D206): a cap crossed 80% or 100%, or the instance key was rejected; mail, so
  // retried like mail (5 attempts).
  'ai-notice': MAIL,
  // Daily at 00:05 UTC: ended day and month pauses are cleared (3 attempts).
  'ai-rollover': MAINTENANCE,
  // Step 2 (D201): one inventory report, rendered in a child process limited to 60 s
  // (reports/render/render.ts); gathering and thumbnails come first. Never retried behind the
  // person's back: the run shows `failed` with its reason and they ask again.
  report: { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 180 },
  // Hourly: reports past their 24 hours, and their files.
  'purge-reports': { ...MAINTENANCE, expireInSeconds: 600 },
  // 1.3 (D228): hourly, the scheduled reports due; each run is its own `report` job.
  'report-schedules': { ...MAINTENANCE, expireInSeconds: 600 },
  // Step 3, alpha safety: the nightly backup. One retry
  // after 15 minutes (a target briefly away); each attempt is audited and recorded.
  backup: { retryLimit: 1, retryDelay: 900, retryBackoff: false, expireInSeconds: 14_400 },
  // Every 15 minutes, writing each
  // occurrence exactly once, so a retry or the next run simply carries on.
  'reminder-scan': { retryLimit: 4, retryDelay: 30, retryBackoff: true, expireInSeconds: 60 },
  // One delivery per job (an email or a push): retried like mail.
  'reminder-deliver': MAIL,
  // Every 15 minutes: the digests whose local time has come.
  'reminder-digest': { retryLimit: 2, retryDelay: 60, retryBackoff: true, expireInSeconds: 120 },
  // A webhook is tried 10 times over about 24 hours. pg-boss 12.34.0 (dist/plans.js,
  // failJobsBody) schedules the retry after a failure at retry_count c (0 for the first attempt)
  // `retryDelay × (2^(c+1)/2) × (1 + random())` seconds later, i.e. d·2^c·(1+U), U in [0, 1).
  // Nine retries (c = 0…8) wait d·(2^9 − 1)·(1+U) = 511·d·(1+U) in all: 511·d to 1022·d, on
  // average 766.5·d. d = 113 puts the tenth attempt about 24.1 h after the first on average
  // (16.0 h at the soonest, 32.1 h at the latest). One send is a single HTTP request.
  'channel-webhook': { retryLimit: 9, retryDelay: 113, retryBackoff: true, expireInSeconds: 60 },
  // D158, D201: a claim pack, like a report: never retried behind the person's back (the run
  // shows `failed`); zipping the report and every file takes a while.
  'claim-pack': { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 1800 },
  // Hourly: export runs past their expiry, and their blobs.
  'purge-exports': MAINTENANCE,
  // A location export and
  // the two archive imports. Never retried behind the person's back: a failed run shows `failed`,
  // and an import is resumed by the person (its source ids make a re-run safe).
  export: { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 7200 },
  'import-homebox': { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 7200 },
  'import-kept': { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 7200 },
  // Alias enrichment after an import: model calls like extraction's, so its policy.
  'enrich-aliases': {
    retryLimit: 2,
    retryDelay: 20,
    retryBackoff: true,
    expireInSeconds: EXTRACT_EXPIRY,
  },
  // Daily: abandoned import runs and their archives, after 7 days.
  'prune-imports': MAINTENANCE,
  // Step 6. An assistant turn: one retry, resuming after the last stored step so a
  // paid call is never repeated. Long enough for the last step a turn may start (TURN_EXPIRY);
  // the stale-turn check in assistant/loop.ts reads the same expiry.
  'assistant-turn': {
    retryLimit: 1,
    retryDelay: 5,
    retryBackoff: false,
    expireInSeconds: TURN_EXPIRY,
  },
  // A thing's embedding: one provider request, its pacing included (EMBED_THING_EXPIRY).
  'embed-thing': {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: EMBED_THING_EXPIRY,
  },
  // Hourly and on demand: the backlog of things without a current vector, in batches. The run
  // starts no batch after its 30-minute budget (embeddings/backfill.ts), so the last batch's
  // request, pacing included, ends well inside the hour.
  'embed-backfill': { retryLimit: 3, retryDelay: 60, retryBackoff: true, expireInSeconds: 3600 },
  // A write's fan-out to the location's webhooks: rows and jobs only, no HTTP.
  'webhook-fanout': { retryLimit: 2, retryDelay: 10, retryBackoff: true, expireInSeconds: 60 },
  // One delivery, 10 attempts over about 24 hours, as step 4's channel webhook.
  'webhook-deliver': { retryLimit: 9, retryDelay: 113, retryBackoff: true, expireInSeconds: 60 },
  // Daily: expired threads and proposals (D23, D22; kept.prune_assistant).
  'assistant-maintenance': MAINTENANCE,
  // D180: mails every active user about one configuration change. Never retried: a retry
  // would mail everyone already told a second time (one failed address is logged, not thrown).
  'transparency-notice': {
    retryLimit: 0,
    retryDelay: 0,
    retryBackoff: false,
    expireInSeconds: 900,
  },
  // Step 8. Hourly: disk space, a stale backup, bucket versioning and the drill's nudge
  // (backup/watch.ts). Runs again within the hour, so maintenance's few retries.
  'ops-watch': MAINTENANCE,
  // Hourly, opt-in (D65): about once a day, at this instance's hour, one request to GitHub's
  // latest-release endpoint (updates/check.ts); off, it reads one row and stops. Never
  // retried: a failure (a rate limit included) waits for the next day.
  'update-check': { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 60 },
  // Weekly: `restic check` and, with S3 file storage, the manifest against the bucket. Long
  // like the backup itself.
  'backup-verify': { retryLimit: 1, retryDelay: 900, retryBackoff: false, expireInSeconds: 14_400 },
  // 1.4 (D231): every 10 minutes, each mailbox's new mail (mailin/poll.ts). Never retried: the
  // next run is 10 minutes away, and a mailbox's mark keeps what it already read.
  'mail-in': { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 540 },
} as const satisfies Record<string, JobPolicy>;

export type JobName = keyof typeof JOB_POLICIES;

/**
 * How long a job that waits on a model call lets the scoped transaction runJob() holds open sit
 * idle (`idle_in_transaction_session_timeout`, 30 s for kept_app otherwise): each step commits on
 * its own connection meanwhile, and the held one must outlast the job.
 */
export function heldTransactionSeconds(name: JobName): number {
  return JOB_POLICIES[name].expireInSeconds + 30;
}

/** The queue options pg-boss takes for a policy. */
export function queueOptions(policy: JobPolicy) {
  return {
    retryLimit: policy.retryLimit,
    retryDelay: policy.retryDelay,
    retryBackoff: policy.retryBackoff,
    expireInSeconds: policy.expireInSeconds,
  };
}
