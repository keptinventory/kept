import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { KEPT_VERSION } from '@kept/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { PgBoss } from 'pg-boss';
import { accountEnsurer } from './accounts/ensure-account.js';
import { BACKUP_REQUEST_RESTIC_MS, configureBackupRoutes } from './admin/backup-routes.js';
import { aiNoticeHooks } from './ai/notices.js';
import { createAiDeps } from './ai/routes.js';
import { allowPrivateAddresses } from './ai/runtime.js';
import { createAuth } from './auth/auth.js';
import { googleConfigOf, setGoogleStatus } from './auth/google.js';
import { bootOidc, oidcConfigOf, oidcInvites } from './auth/oidc.js';
import { resticOf } from './backup/config.js';
import { pgTools } from './backup/pg-tools.js';
import { readableCopy } from './backup/readable/run.js';
import { openRepo } from './backup/restic/repo.js';
import { recordBackupRunner } from './backup/runner.js';
import { isEntrypoint } from './cli/index.js';
import { applyDatabasePasswordFiles } from './config/db-passwords.js';
import { backupTargetSet, type Env, EnvError, loadEnv } from './config/env.js';
import { secretKeysOf } from './crypto/keyring.js';
import { retryAtBoot } from './db/boot-retry.js';
import { closePools, createPools, type Pools } from './db/pools.js';
import { bootReleaseGuard } from './db/release-guard.js';
import { withSystem } from './db/scope.js';
import { mirrorEmbeddingsSource } from './embeddings/provider.js';
import { HomeAssistantLinks } from './homeassistant/link.js';
import { buildApp, type KeptApp } from './http/app.js';
import type { BuildInfo } from './http/health.js';
import { createLogger } from './http/logger.js';
import { loadWebBundle } from './http/web.js';
import { createBoss, registerJobs, sendInTx, sendTenantJob, stopTakingJobs } from './jobs/boss.js';
import { jobAdmin } from './jobs/failed.js';
import { startWorkerHeartbeat } from './jobs/liveness.js';
import { bossQueue, createRequestQueues } from './jobs/queue.js';
import { nightlyBackupTime, systemJobs } from './jobs/system.js';
import { authMail } from './mail/mailer.js';
import { createMailer, defaultFrom, profileLocaleLookup } from './mail/transport.js';
import { guardedFetch } from './net/ssrf.js';
import { checkConfigNotices, smtpFacts } from './notices/transparency.js';
import { createChannelSenders } from './notify/senders.js';
import { createPushSource } from './notify/vapid.js';
import { packageRoot } from './package-root.js';
import { ensureSetupCode, setupCodeLine } from './setup/setup-code.js';
import { createFileStorage } from './storage/create.js';
import { syncCursorKey } from './sync/cursor.js';
import { revokeTokensOnClaim } from './tokens/service.js';
import { tokenHashKey } from './tokens/verify.js';
import { setWebhookFanout } from './webhooks/fanout.js';

// The server process (D81): one image, `KEPT_ROLE` = web, worker, all.
//
// Migrations are not run here: the one-shot `kept migrate` job does that, as kept_owner, before
// the serving process starts. This process holds the owner login only when a
// backup target is set: the nightly backup dumps as kept_owner, on its own connection per
// run, never in a pool and never for a request.

/** The port when KEPT_PORT doesn't say. */
export const PORT = 8080;

/** Where the built web bundle sits relative to this package, in the repo and in the image
 * (/app/apps/server → /app/apps/web/dist). Absent in dev, where Vite serves the web. */
export const DEFAULT_WEB_ROOT = path.join(packageRoot(import.meta.url), '..', 'web', 'dist');

export type StartOptions = {
  logger?: FastifyBaseLogger;
  /** 0 picks a free port (tests). Default: KEPT_PORT (8080). */
  port?: number;
  host?: string;
  build?: BuildInfo;
  /** The built web bundle to serve; null serves the API only. Defaults to DEFAULT_WEB_ROOT,
   * served only when it holds an index.html. */
  webRoot?: string | null;
  /** Where the setup code line goes. Defaults to stdout, so it is in `docker logs`. */
  print?: (line: string) => void;
  /**
   * KEPT_AI_MOCK only: the mock's answers file (ai/mock.ts `loadMockAnswers`, keyed by the sent
   * image's hash) instead of T11's evaluation fixtures. The e2e run's receipts (apps/web/e2e/
   * serve.mjs). Ignored without the mock.
   */
  aiMockAnswersFile?: string;
  /**
   * The most connections each database pool, and pg-boss's own, may open (default 10 each).
   * The e2e run starts nine servers on one Postgres (apps/web/e2e/serve.mjs) and passes 3: at
   * the defaults, pg-boss alone held 88 of max_connections' 100 with every server idle.
   */
  poolMax?: number;
};

export type RunningKept = {
  app: KeptApp | null;
  boss: PgBoss | null;
  /** The process's database pools (tests reach a connection through them). */
  pools: Pools;
  /** The bound address when serving HTTP. */
  address: string | null;
  stop: () => Promise<void>;
};

export async function startKept(env: Env, opts: StartOptions = {}): Promise<RunningKept> {
  const logger = opts.logger ?? createLogger(env);
  const pools = createPools(env, {
    ...(opts.poolMax !== undefined ? { max: opts.poolMax } : {}),
    onError: (err, pool, inUse) =>
      logger.warn(
        { err, pool },
        inUse ? 'database connection lost while in use' : 'idle database connection failed',
      ),
  });
  const serves = env.KEPT_ROLE === 'web' || env.KEPT_ROLE === 'all';
  const works = env.KEPT_ROLE === 'worker' || env.KEPT_ROLE === 'all';

  let app: KeptApp | null = null;
  let boss: PgBoss | null = null;
  let address: string | null = null;
  // SMTP when KEPT_SMTP_URL is set (mail/transport.ts), each mail in its recipient's language;
  // otherwise mail is logged as due and the admin status page says mail isn't configured.
  const mail = createMailer(env, { localeOf: profileLocaleLookup(pools.system), logger });

  let stopHeartbeat: (() => void) | null = null;
  // Aborted first thing in a stop (#688): the jobs waiting on a model hand their work back.
  const stopping = new AbortController();
  let queues: string[] = [];
  const stop = async () => {
    // Take no more jobs, and have the running ones that wait on a model end the call and hand
    // their work back to the next process (#688), in milliseconds rather than the call's minutes.
    // Then stop taking requests and let in-flight ones finish, then let running jobs finish, then
    // close the pools both were using. pg-boss's 30 s is the bound for the rest (a tool read, a
    // floor plan's page, a room's merge): past it, it fails what is still running, for a retry.
    stopHeartbeat?.();
    if (boss && queues.length > 0) await stopTakingJobs(boss, queues);
    stopping.abort();
    await app?.close();
    setWebhookFanout(null);
    await boss?.stop({ graceful: true, timeout: 30_000 });
    mail.close();
    await closePools(pools);
  };

  try {
    // The downgrade guard, before anything runs on the database. A database
    // more than one recorded release ahead stops the start (downgrade_refused) unless
    // KEPT_ALLOW_DOWNGRADE=1; one release ahead logs the rollback; this release's last_booted_at
    // is stamped.
    // The first contact with the database waits for it (db/boot-retry.ts): a Postgres that
    // is still starting or too loaded to connect in time is retried for about two minutes.
    await retryAtBoot(
      'release guard',
      () =>
        withSystem(pools.system, (_tx, client) =>
          bootReleaseGuard(client, {
            imageVersion: opts.build?.version ?? KEPT_VERSION,
            allowDowngrade: env.KEPT_ALLOW_DOWNGRADE,
            log: logger,
          }),
        ),
      { log: logger },
    );
    // A worker runs the jobs; a web-only process still needs an instance to send from (requests
    // enqueue inside their own transaction, jobs/queue.ts), without maintenance or cron. Task 24
    // completes the registry.
    // pg-boss gives up on a connection after 10 s; under load that ended the start. A
    // failed start is stopped and a fresh instance tried again, as the release guard is.
    boss = await retryAtBoot(
      'job queue',
      async () => {
        const started = createBoss({
          connectionString: env.KEPT_SYSTEM_DATABASE_URL,
          supervise: works,
          schedule: works,
          ...(opts.poolMax !== undefined ? { max: opts.poolMax } : {}),
        });
        started.on('error', (err) => logger.error({ err }, 'pg-boss error'));
        try {
          await started.start();
          await createRequestQueues(started);
          return started;
        } catch (err) {
          await started.stop({ graceful: false }).catch(() => {});
          throw err;
        }
      },
      { log: logger },
    );
    // Step 6 (D207): KEPT_EMBEDDINGS becomes the stored source; the admin's switch changes it
    // until the next boot.
    await mirrorEmbeddingsSource(pools, env.KEPT_EMBEDDINGS);
    // audited() sends a write's webhook fan-out on the write's transaction.
    setWebhookFanout(bossQueue(boss).send);
    const mailer = mail.mailer;
    // File storage: the blob store KEPT_STORAGE names (the S3 bucket is created when
    // missing, so a bad store fails the start), the /f/<token> signer, and the upload limits. The
    // web serves files with it; the worker's purge deletes blobs with it, and without it
    // would skip purging deleted locations and unattached files.
    const files = await createFileStorage(env);
    // The AI provider layer on the database (ai/runtime.ts): the extraction job's and the
    // AI routes'. KEPT_AI_MOCK answers every model call from the mock (refused in production).
    const secretKeys = secretKeysOf(env);
    // Its hooks queue the cap and rejected-key notices (ai/notices.ts).
    const ai = createAiDeps({
      pools,
      keyring: () => secretKeys.get().keyring,
      log: logger,
      mock: env.KEPT_AI_MOCK,
      ...(opts.aiMockAnswersFile ? { mockAnswersFile: opts.aiMockAnswersFile } : {}),
      ...aiNoticeHooks(pools, bossQueue(boss), logger),
    });
    // Web push's VAPID keys: the environment's, else the stored pair, else a
    // new one made under an advisory lock. The web makes it at boot; a worker on first send.
    const push = createPushSource(pools.system, env, () => secretKeys.get(), logger);
    if (works) {
      queues = await registerJobs(
        boss,
        systemJobs({
          pools,
          log: logger,
          stopping: stopping.signal,
          mailer,
          publicUrl: env.KEPT_PUBLIC_URL,
          files,
          ai,
          sendTenant: async (client, name, data, options) => {
            await sendTenantJob(boss as PgBoss, client, name, data, options);
          },
          // The reminder scan's deliveries, sent in the transaction that writes them.
          send: async (client, name, data, options) => {
            await sendInTx(boss as PgBoss, client, name, data, options ?? {});
          },
          // The email, web-push and webhook senders; email only when mail goes out.
          channels: createChannelSenders({
            pools,
            mailer: mail.configured ? mailer : null,
            push,
            keyring: () => secretKeys.get().keyring,
            publicUrl: env.KEPT_PUBLIC_URL,
            appriseUrl: env.KEPT_APPRISE_URL ?? null,
            enqueue: async (name, data) => {
              await (boss as PgBoss).send(name, data);
            },
          }),
          secretKeys,
          // Step 8 (D65): the opt-in update check asks about KEPT_SOURCE_URL's repository.
          updates: { sourceUrl: env.KEPT_SOURCE_URL ?? null, updateCheck: env.KEPT_UPDATE_CHECK },
          // Restic snapshots; the settings are read at each run, over process.env.
          backup: {
            // KEPT_BACKUP_TIME if set, else the time saved in Admin → Backups (a save later
            // reschedules at once, admin/backup-routes.ts).
            time: await nightlyBackupTime(env.KEPT_OWNER_DATABASE_URL ?? null, process.env, (err) =>
              logger.warn({ err }, 'backup: the saved nightly time was not read'),
            ),
            ownerUrl: env.KEPT_OWNER_DATABASE_URL ?? null,
            storage: env.KEPT_STORAGE,
            dataDir: env.KEPT_DATA_DIR,
            pgTools: pgTools(),
            restic: resticOf(env, (line, command) =>
              logger.warn({ restic: command }, `restic: ${line.slice(0, 300)}`),
            ),
            rawEnv: process.env,
            // T6 (D159): every location's readable copy, as its owner sees it, in each snapshot.
            readable: env.KEPT_OWNER_DATABASE_URL
              ? readableCopy({
                  ownerUrl: env.KEPT_OWNER_DATABASE_URL,
                  pools,
                  files,
                  storage: env.KEPT_STORAGE,
                  publicUrl: env.KEPT_PUBLIC_URL,
                  log: logger,
                })
              : null,
          },
        }),
        { pools },
      );
      // Whether this worker can back up, for Admin → Backups (#377, backup/runner.ts).
      await recordBackupRunner(pools.system, Boolean(env.KEPT_OWNER_DATABASE_URL)).catch(
        (err: unknown) =>
          logger.warn({ err }, 'backup: whether this worker can back up was not recorded'),
      );
      // A worker-only process serves no /readyz; its liveness is a heartbeat file
      // the image's healthcheck reads (jobs/liveness.ts, docker/healthcheck.mjs).
      if (env.KEPT_ROLE === 'worker') {
        stopHeartbeat = startWorkerHeartbeat(boss, {
          onError: (err) => logger.warn({ err }, 'worker heartbeat not written'),
        });
      }
    }
    if (serves) {
      // The first-run setup code: made as kept_system under an advisory lock,
      // before listening, and printed only by the process that stored it.
      const code = await ensureSetupCode(pools.system, { preset: env.KEPT_SETUP_CODE });
      if (code) (opts.print ?? ((line) => process.stdout.write(`${line}\n`)))(setupCodeLine(code));
      // The VAPID pair exists before anyone subscribes. Push trouble never stops the web.
      await push().catch((err: unknown) => logger.error({ err }, 'web push keys unavailable'));
      const webRoot = opts.webRoot === undefined ? DEFAULT_WEB_ROOT : opts.webRoot;
      const web = webRoot ? await loadWebBundle(webRoot) : null;
      // ensureAccount() from the sign-up hook and, cached, on every signed-in request.
      const accounts = accountEnsurer(pools);
      // Generic OIDC, discovered once at boot through the SSRF guard. A failed
      // discovery leaves it off until a restart; Admin → Status says why (auth/oidc.ts).
      const oidc = await bootOidc({
        env,
        app: pools.app,
        fetch: guardedFetch({ allowPrivate: await allowPrivateAddresses(pools) }),
        log: logger,
      });
      // 1.2 (D226): Google sign-in, from the environment; nothing to discover.
      const google = googleConfigOf(env);
      setGoogleStatus(google, env.KEPT_PUBLIC_URL);
      // D180: a changed OIDC or SMTP configuration is told to every active user,
      // once, whichever replica boots first (notices/transparency.ts).
      await checkConfigNotices({
        pools,
        send: async (client, name, data) => {
          await sendInTx(boss as PgBoss, client, name, data);
        },
        oidc: oidcConfigOf(env),
        google,
        smtp: smtpFacts(env.KEPT_SMTP_URL, env.KEPT_SMTP_FROM ?? defaultFrom(env.KEPT_PUBLIC_URL)),
      }).catch((err: unknown) => logger.error({ err }, 'configuration notices failed'));
      const auth = createAuth({
        oidc,
        google: google ? { ...google, invites: oidcInvites(pools.app) } : null,
        pool: pools.auth,
        env,
        mail: authMail(mailer),
        onUserCreated: accounts.onUserCreated,
        enrolmentNeedsVerifiedEmail: mail.configured,
        ingress: env.KEPT_HA,
        revokeTokensOnClaim: (userId) => revokeTokensOnClaim(pools.system, userId),
        // The backup-code mail gives the time in the person's own zone (#419).
        timeZoneOf: async (userId) => {
          const { rows } = await pools.system.query<{ timezone: string }>(
            'SELECT timezone FROM public.user_profiles WHERE user_id = $1',
            [userId],
          );
          return rows[0]?.timezone ?? null;
        },
        onBackgroundError: (err, what) =>
          logger.error({ err, what }, 'auth background task failed'),
      });
      // Admin → Backups' Test and snapshot list reach restic through this engine;
      // the settings' locks are read from process.env (backup/settings.ts).
      configureBackupRoutes({
        engine: {
          restic: resticOf(env, undefined, {
            quick: BACKUP_REQUEST_RESTIC_MS,
            long: BACKUP_REQUEST_RESTIC_MS,
          }),
          open: (settings) =>
            openRepo(settings.target, settings.password, {
              tmpDir: path.join(env.KEPT_DATA_DIR, 'tmp'),
            }),
        },
      });
      // https served by Kept itself (the Home Assistant app's `ssl` option): read once at start,
      // so a renewed certificate needs a restart.
      const tls =
        env.KEPT_TLS_CERT_FILE && env.KEPT_TLS_KEY_FILE
          ? {
              cert: await readFile(env.KEPT_TLS_CERT_FILE),
              key: await readFile(env.KEPT_TLS_KEY_FILE),
            }
          : null;
      // #376: the app's link secret, from its start script (homeassistant/link.ts); app mode only.
      const linkSecret =
        env.KEPT_HA && env.KEPT_HA_LINK_SECRET_FILE
          ? (await readFile(env.KEPT_HA_LINK_SECRET_FILE, 'utf8')).trim()
          : null;
      app = await buildApp({
        env,
        pools,
        logger,
        tls,
        homeAssistantLinks: linkSecret ? new HomeAssistantLinks(linkSecret) : null,
        build: opts.build ?? { version: KEPT_VERSION, revision: process.env.KEPT_REVISION ?? null },
        web,
        auth,
        mailer,
        onScope: accounts.onScope,
        jobs: bossQueue(boss),
        jobAdmin: jobAdmin(boss, pools.system),
        mailConfigured: mail.configured,
        backupConfigured: backupTargetSet(env),
        files,
        secretKeys,
        ai,
        syncKey: syncCursorKey(env.authSecret),
        tokenKey: tokenHashKey(env.authSecret),
        notify: { push, appriseUrl: env.KEPT_APPRISE_URL ?? null },
      });
      address = await app.listen({
        port: opts.port ?? env.KEPT_PORT ?? PORT,
        host: opts.host ?? '0.0.0.0',
      });
    }
  } catch (err) {
    await stop().catch(() => {});
    throw err;
  }
  logger.info({ role: env.KEPT_ROLE, address }, 'kept started');
  return { app, boss, pools, address, stop };
}

// Only when this file is the process entrypoint (`node dist/main.js`, `tsx src/main.ts`).
if (isEntrypoint(import.meta.url)) {
  try {
    // Password-less database URLs take their password from the bootstrap's files, before
    // anything reads the environment.
    applyDatabasePasswordFiles();
    const env = await loadEnv(process.env, { logger: (line) => console.log(line) });
    const running = await startKept(env);
    let stopping = false;
    const shutdown = (signal: string) => {
      if (stopping) return;
      stopping = true;
      running.app?.log.info({ signal }, 'shutting down');
      running.stop().then(
        () => process.exit(0),
        (err: unknown) => {
          console.error(err);
          process.exit(1);
        },
      );
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    console.error(err instanceof EnvError ? `kept: ${err.message}` : err);
    process.exit(1);
  }
}
