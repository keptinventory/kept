import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import {
  call,
  type Person,
  peopleApp,
  person,
  type RecordedJob,
  type RecordedSchedule,
} from '../../test/people.js';
import { asOwner, ownerTx } from '../../test/tenancy.js';
import { FakeRestic } from '../backup/restic/fake.js';
import { recordBackupRunner } from '../backup/runner.js';
import { BACKUP_LOCK_KEY } from '../backup/runs.js';
import type { ResolvedBackupSettings } from '../backup/settings.js';
import { fixedSecretKeys, keyringOf } from '../crypto/keyring.js';
import { createLogger } from '../http/logger.js';
import { createBoss } from '../jobs/boss.js';
import { JOB_POLICIES, queueOptions } from '../jobs/policies.js';
import { nightlyBackupTime } from '../jobs/system.js';
import { configureBackupRoutes, TESTS_PER_TEN_MINUTES } from './backup-routes.js';

// Admin → Backups through the front door, as the web calls it
// (apps/web/src/api/ops/{paths,types}.ts, mock/backup.ts). Instance admins only (404 for anyone
// else); the PUT behind the recovery kit and https; the environment's locks; the password never in
// a response, a log line, the audit or the idempotency store.

const HTTPS = 'https://kept.example.org';
const PASSWORD = 'correct horse battery staple';
const S3_SECRET = 'the-bucket-secret-access-key';
const keys = fixedSecretKeys(keyringOf({ version: 1, key: randomBytes(32), retired: new Map() }));

let db: TestDb;
let t: TestApp;
let ibrahim: Person; // instance admin
let louis: Person; // not one
const sent: RecordedJob[] = [];
const schedules: RecordedSchedule[] = [];
const logLines: string[] = [];
const restic = new FakeRestic();

const fakeEngine = {
  restic,
  open: async (s: ResolvedBackupSettings) => ({
    repo: {
      location: `fake:${s.description}`,
      env: { RESTIC_PASSWORD: s.password },
      description: s.description,
    },
    dispose: async () => {},
  }),
};

const DIR = { kind: 'dir', path: '/mnt/nas/kept' };
const body = (over: Record<string, unknown> = {}) => ({
  target: DIR,
  password: PASSWORD,
  time: '03:15',
  keep: { daily: 7, weekly: 4, monthly: 6 },
  ...over,
});

beforeAll(async () => {
  db = await testDb();
  await db.reset();
  const sink = new Writable({
    write(chunk, _enc, done) {
      logLines.push(String(chunk));
      done();
    },
  });
  t = await peopleApp(db, {
    publicUrl: HTTPS,
    sent,
    schedules,
    secretKeys: keys,
    logger: createLogger({ KEPT_LOG_LEVEL: 'trace', KEPT_LOG_FORMAT: 'json' }, sink),
  });
  ibrahim = await person(t, db, 'ibrahim');
  louis = await person(t, db, 'louis');
  await ownerTx(db, (c) =>
    c.query('INSERT INTO public.instance_admins (user_id) VALUES ($1)', [ibrahim.userId]),
  );
});

afterAll(() => configureBackupRoutes({ engine: null, env: process.env }));

beforeEach(async () => {
  sent.length = 0;
  schedules.length = 0;
  configureBackupRoutes({ engine: fakeEngine, env: { KEPT_DATA_DIR: '/data' } });
  await ownerTx(db, async (c) => {
    await c.query(
      `DELETE FROM public.instance_settings
        WHERE key IN ('backup', 'backup_runner', 'recovery_kit_acknowledged_at',
                      'recovery_kit_stale_since')`,
    );
    await c.query('DELETE FROM public.backup_runs');
    // Test's allowance, per admin (TESTS_PER_TEN_MINUTES).
    await c.query('DELETE FROM auth.sign_in_failures');
  });
});

/** Holds the backup's advisory lock on its own session while `fn` runs, as a live run does. */
async function withBackupLock<T>(fn: () => Promise<T>): Promise<T> {
  const holder = new pg.Client({ connectionString: db.urls.owner });
  await holder.connect();
  try {
    await holder.query('SELECT pg_advisory_lock($1)', [BACKUP_LOCK_KEY]);
    return await fn();
  } finally {
    await holder.end();
  }
}

const acknowledgeKit = () =>
  ownerTx(db, (c) =>
    c.query(
      `INSERT INTO public.instance_settings (key, value)
       VALUES ('recovery_kit_acknowledged_at', to_jsonb(now())) ON CONFLICT DO NOTHING`,
    ),
  );

const put = (b: unknown, version: number | string = 0, as: Person = ibrahim) =>
  call(t, '/api/v1/admin/backup', {
    method: 'PUT',
    as,
    body: b,
    headers: { 'if-match': String(version) },
  });

const auditOf = (action: string) =>
  asOwner(db, async (c) => {
    const { rows } = await c.query<{ action: string; actor_id: string; diff: unknown }>(
      `SELECT action, actor_id, diff FROM public.audit_events
        WHERE action = $1 AND location_id IS NULL ORDER BY at, id`,
      [action],
    );
    return rows;
  });

describe('who may', () => {
  it('404 on every route for anyone but an instance admin', async () => {
    const routes: [string, 'GET' | 'PUT' | 'POST', unknown?][] = [
      ['/api/v1/admin/backup', 'GET'],
      ['/api/v1/admin/backup', 'PUT', body()],
      ['/api/v1/admin/backup/test', 'POST', {}],
      ['/api/v1/admin/backup/run', 'POST', {}],
      ['/api/v1/admin/backup/runs', 'GET'],
      ['/api/v1/admin/backup/snapshots', 'GET'],
    ];
    for (const [url, method, b] of routes) {
      const res = await call(t, url, {
        as: louis,
        method,
        ...(b !== undefined ? { body: b } : {}),
        headers: { 'if-match': '0' },
      });
      expect([url, method, res.statusCode]).toEqual([url, method, 404]);
    }
  });
});

describe('GET and PUT /api/v1/admin/backup', () => {
  it('starts unconfigured, with the defaults and nothing locked', async () => {
    const res = await call(t, '/api/v1/admin/backup', { as: ibrahim });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      configured: false,
      // No worker of this version has said yet whether it can back up.
      runner: null,
      target: { value: null, locked: false },
      passwordSet: { value: false, locked: false },
      time: { value: '02:30', locked: false },
      keep: {
        daily: { value: 7, locked: false },
        weekly: { value: 4, locked: false },
        monthly: { value: 6, locked: false },
      },
      version: 0,
    });
  });

  it('409 recovery_kit_required until the kit is acknowledged', async () => {
    const res = await put(body());
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('recovery_kit_required');
  });

  // catalogue: PUT /api/v1/admin/backup
  it('saves, seals the secrets, audits without a value, and needs If-Match', async () => {
    await acknowledgeKit();
    expect(
      (await call(t, '/api/v1/admin/backup', { as: ibrahim, method: 'PUT', body: body() }))
        .statusCode,
    ).toBe(428);
    const res = await put(
      body({
        target: {
          kind: 's3',
          endpoint: 'https://s3.example.org',
          region: 'eu-central-1',
          bucket: 'kept-backups',
          prefix: 'kept/',
          forcePathStyle: true,
          accessKeyId: 'AKIDEXAMPLE',
          secretAccessKey: S3_SECRET,
        },
      }),
    );
    expect(res.statusCode).toBe(200);
    const view = res.json();
    expect(view).toMatchObject({
      configured: true,
      target: { value: { kind: 's3', secretAccessKeySet: true }, locked: false },
      passwordSet: { value: true },
      time: { value: '03:15' },
    });
    // The nightly schedule moves to the saved time at once, not at the worker's next start.
    expect(schedules).toEqual([{ name: 'backup', cron: '15 3 * * *' }]);
    expect(res.body).not.toContain(PASSWORD);
    expect(res.body).not.toContain(S3_SECRET);

    // A stale version is refused.
    expect((await put(body(), view.version - 1)).statusCode).toBe(412);

    const audit = await auditOf('instance.backup_settings');
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actor_id).toBe(ibrahim.userId);
    const stored = await asOwner(db, async (c) => {
      const { rows } = await c.query(
        `SELECT (SELECT value::text FROM public.instance_settings WHERE key = 'backup') AS setting,
                (SELECT coalesce(string_agg(diff::text, ''), '') FROM public.audit_events) AS audit,
                (SELECT coalesce(string_agg(row_to_json(k)::text, ''), '')
                   FROM public.idempotency_keys k) AS idem`,
      );
      return rows[0] as { setting: string; audit: string; idem: string };
    });
    for (const secret of [PASSWORD, S3_SECRET]) {
      expect(stored.setting).not.toContain(secret);
      expect(stored.audit).not.toContain(secret);
      expect(stored.idem).not.toContain(secret);
      expect(logLines.join('')).not.toContain(secret);
    }
    expect(JSON.stringify(audit[0]?.diff)).toContain('s3SecretAccessKey');
    // A kit downloaded before this change no longer holds the backup's credentials.
    const staleSince = await asOwner(
      db,
      async (c) =>
        (
          await c.query(
            `SELECT 1 FROM public.instance_settings WHERE key = 'recovery_kit_stale_since'`,
          )
        ).rowCount,
    );
    expect(staleSince).toBe(1);
  });

  it('a worker starts the nightly backup at the saved time, unless KEPT_BACKUP_TIME is set', async () => {
    expect(await nightlyBackupTime(db.urls.owner, {})).toBe('02:30');
    await acknowledgeKit();
    expect((await put(body({ target: DIR, time: '04:45' }))).statusCode).toBe(200);
    expect(await nightlyBackupTime(db.urls.owner, {})).toBe('04:45');
    expect(await nightlyBackupTime(db.urls.owner, { KEPT_BACKUP_TIME: '01:10' })).toBe('01:10');
    // Without the owner login it can't read the saved one: the default.
    expect(await nightlyBackupTime(null, {})).toBe('02:30');
  });

  it('400 backup_password_weak under 12 characters', async () => {
    await acknowledgeKit();
    const res = await put(body({ password: 'too short' }));
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('backup_password_weak');
  });

  it('400 setting_locked for a field the environment sets; unchanged it passes', async () => {
    await acknowledgeKit();
    configureBackupRoutes({
      env: { KEPT_DATA_DIR: '/data', KEPT_BACKUP_DIR: '/mnt/nas/kept', KEPT_BACKUP_TIME: '04:00' },
    });
    const view = (await call(t, '/api/v1/admin/backup', { as: ibrahim })).json();
    expect(view).toMatchObject({
      configured: false,
      target: { value: { kind: 'dir', path: '/mnt/nas/kept' }, locked: true },
      time: { value: '04:00', locked: true },
    });
    const moved = await put(
      body({ target: { kind: 'dir', path: '/mnt/elsewhere' }, time: '04:00' }),
    );
    expect([moved.statusCode, moved.json().code]).toEqual([400, 'setting_locked']);
    const ok = await put(body({ time: '04:00' }));
    expect(ok.statusCode).toBe(200);
    expect(ok.json().configured).toBe(true);
  });

  it('403 https_required over plain http', async () => {
    const plain = await peopleApp(db, { secretKeys: keys });
    const admin = await person(plain, db, 'bruce');
    await ownerTx(db, (c) =>
      c.query('INSERT INTO public.instance_admins (user_id) VALUES ($1)', [admin.userId]),
    );
    await acknowledgeKit();
    const res = await call(plain, '/api/v1/admin/backup', {
      method: 'PUT',
      as: admin,
      body: body(),
      headers: { 'if-match': '0' },
    });
    expect([res.statusCode, res.json().code]).toEqual([403, 'https_required']);
    await plain.app.close();
  });
});

describe('test, run, runs and snapshots', () => {
  async function configure() {
    await acknowledgeKit();
    expect((await put(body())).statusCode).toBe(200);
  }

  it('409 backup_not_configured before a target and a password are set', async () => {
    for (const [url, method] of [
      ['/api/v1/admin/backup/test', 'POST'],
      ['/api/v1/admin/backup/run', 'POST'],
      ['/api/v1/admin/backup/snapshots', 'GET'],
    ] as const) {
      const res = await call(t, url, {
        as: ibrahim,
        method,
        ...(method === 'POST' ? { body: {} } : {}),
      });
      expect([url, res.statusCode, res.json().code]).toEqual([url, 409, 'backup_not_configured']);
    }
  });

  // catalogue: POST /api/v1/admin/backup/test
  it('tests the repository, makes it on request, and audits the test', async () => {
    await configure();
    const missing = await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: {} });
    expect(missing.json()).toEqual({ ok: false, initialised: false, error: 'no_repository' });
    const made = await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: { init: true } });
    expect(made.json()).toEqual({ ok: true, initialised: true });
    const again = await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: {} });
    expect(again.json()).toEqual({ ok: true, initialised: true });
    // The password went to restic in its environment only.
    expect(restic.calls.every((c) => !JSON.stringify(c).includes(PASSWORD))).toBe(true);
    const audit = await auditOf('instance.backup_test');
    expect(audit).toHaveLength(3);
    expect(JSON.stringify(audit)).not.toContain(PASSWORD);
  });

  it('lists snapshots from restic, cached', async () => {
    await configure();
    const empty = await call(t, '/api/v1/admin/backup/snapshots', { as: ibrahim });
    expect(empty.json()).toMatchObject({ items: [] });
    const before = restic.calls.length;
    await call(t, '/api/v1/admin/backup/snapshots', { as: ibrahim });
    expect(restic.calls.length).toBe(before);
  });

  // catalogue: POST /api/v1/admin/backup/run
  it('Run now sends a manual backup, audited; 409 backup_running while one runs', async () => {
    await configure();
    const res = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
    expect(res.statusCode).toBe(202);
    const run = res.json();
    expect(run).toMatchObject({
      kind: 'manual',
      status: 'running',
      target: 'directory /mnt/nas/kept',
    });
    expect(sent).toEqual([{ name: 'backup', data: { kind: 'manual', runId: run.id } }]);
    expect(await auditOf('instance.backup_run')).toHaveLength(1);

    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.backup_runs (id, kind, storage_mode, target)
         VALUES ($1, 'manual', 'local', 'directory /mnt/nas/kept')`,
        [run.id],
      ),
    );
    // The run holds the backup lock while it works (backup/nightly.ts runSnapshot).
    await withBackupLock(async () => {
      const busy = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
      expect([busy.statusCode, busy.json().code]).toEqual([409, 'backup_running']);
    });
  });

  it("a `running` row whose process died (no backup lock held) doesn't block Run now", async () => {
    await configure();
    // What an OOM-killed backup leaves: the row says running, nothing holds the lock.
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.backup_runs (kind, storage_mode, target, started_at)
         VALUES ('nightly', 'local', 'directory /mnt/nas/kept', now() - interval '10 minutes')`,
      ),
    );
    const res = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
    expect(res.statusCode).toBe(202);
  });

  it('refuses a second Run now while the first waits in the queue, before its run row exists', async () => {
    await configure();
    const boss = createBoss({
      connectionString: db.urls.system,
      supervise: false,
      schedule: false,
      max: 1,
    });
    await boss.start();
    try {
      await boss.createQueue('backup', queueOptions(JOB_POLICIES.backup));
      // The first press's job, sent and not yet picked up: no backup_runs row.
      const jobId = await boss.send('backup', { kind: 'manual' });
      const second = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
      expect([second.statusCode, second.json().code]).toEqual([409, 'backup_running']);
      expect(sent).toEqual([]);
      // Failed once and waiting out its retry delay: still the same run, still refused.
      await asOwner(db, (c) =>
        c.query(
          `UPDATE pgboss.job SET state = 'retry', start_after = now() + interval '15 minutes'
            WHERE id = $1`,
          [jobId],
        ),
      );
      const retrying = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
      expect([retrying.statusCode, retrying.json().code]).toEqual([409, 'backup_running']);
      // Being worked, fresh: refused. Worked for more than two minutes with nobody holding the
      // backup lock: its process died (an OOM kill), so it no longer blocks.
      await asOwner(db, (c) =>
        c.query(
          `UPDATE pgboss.job SET state = 'active', start_after = now(), started_on = now()
            WHERE id = $1`,
          [jobId],
        ),
      );
      const active = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
      expect([active.statusCode, active.json().code]).toEqual([409, 'backup_running']);
      await asOwner(db, (c) =>
        c.query(`UPDATE pgboss.job SET started_on = now() - interval '10 minutes' WHERE id = $1`, [
          jobId,
        ]),
      );
      await withBackupLock(async () => {
        const working = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
        expect([working.statusCode, working.json().code]).toEqual([409, 'backup_running']);
      });
      const stale = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
      expect(stale.statusCode).toBe(202);
      await asOwner(db, (c) => c.query(`DELETE FROM public.backup_runs`));
      sent.length = 0;
      // Once it's done, Run now works again.
      await asOwner(db, (c) =>
        c.query(`UPDATE pgboss.job SET state = 'completed' WHERE id = $1`, [jobId]),
      );
      const again = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
      expect(again.statusCode).toBe(202);
    } finally {
      await asOwner(db, (c) => c.query(`DELETE FROM pgboss.job WHERE name = 'backup'`));
      await boss.stop({ graceful: false });
    }
  });

  it('lists runs newest first, filtered and paged', async () => {
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.backup_runs (kind, status, started_at, finished_at, storage_mode, target, error)
         SELECT CASE WHEN n % 3 = 0 THEN 'manual' ELSE 'nightly' END,
                CASE WHEN n = 2 THEN 'failed' ELSE 'ok' END,
                now() - make_interval(days => n), now() - make_interval(days => n) + interval '5 minutes',
                'local', 'directory /mnt/nas/kept',
                CASE WHEN n = 2 THEN 'unreachable' END
           FROM generate_series(1, 5) AS n`,
      ),
    );
    const all = (await call(t, '/api/v1/admin/backup/runs?limit=2', { as: ibrahim })).json();
    expect(all.items).toHaveLength(2);
    expect(all.next_cursor).toEqual(expect.any(String));
    const next = (
      await call(t, `/api/v1/admin/backup/runs?limit=2&cursor=${all.next_cursor}`, { as: ibrahim })
    ).json();
    expect(new Date(next.items[0].startedAt) < new Date(all.items[1].startedAt)).toBe(true);
    const failed = (
      await call(t, '/api/v1/admin/backup/runs?status=failed', { as: ibrahim })
    ).json();
    expect(failed.items.map((r: { error: string }) => r.error)).toEqual(['unreachable']);
    const manual = (await call(t, '/api/v1/admin/backup/runs?kind=manual', { as: ibrahim })).json();
    expect(manual.items).toHaveLength(1);
    const q = (await call(t, '/api/v1/admin/backup/runs?q=unreach', { as: ibrahim })).json();
    expect(q.items).toHaveLength(1);
  });
});

// #377: set up entirely from Admin → Backups. The settings were already the database's; what
// was missing is knowing, on the page, whether the worker can run what was set up, and a Test
// that can't be used to hammer a target or hang a request.
describe('set up from the page alone', () => {
  async function configure() {
    await acknowledgeKit();
    expect((await put(body())).statusCode).toBe(200);
  }

  it('says whether the worker holds the owner login, as the worker recorded it at its start', async () => {
    await recordBackupRunner(db.pools.system, false);
    const without = (await call(t, '/api/v1/admin/backup', { as: ibrahim })).json();
    expect(without.runner).toBe('no_owner_login');
    // The PUT's answer says it too, so the form's save shows it at once.
    await acknowledgeKit();
    const saved = await put(body());
    expect(saved.json().runner).toBe('no_owner_login');
    await recordBackupRunner(db.pools.system, true);
    const withIt = (await call(t, '/api/v1/admin/backup', { as: ibrahim })).json();
    expect(withIt.runner).toBe('ready');
    // A boolean and a time, never a login.
    const stored = await asOwner(db, async (c) => {
      const { rows } = await c.query<{ value: Record<string, unknown> }>(
        `SELECT value FROM public.instance_settings WHERE key = 'backup_runner'`,
      );
      return rows[0]?.value;
    });
    expect(Object.keys(stored ?? {}).sort()).toEqual(['at', 'ownerLogin']);
    // Nobody but an instance admin reads it.
    expect((await call(t, '/api/v1/admin/backup', { as: louis })).statusCode).toBe(404);
  });

  it('Run now: 409 backup_no_owner_login when the worker has no owner login; nothing is queued', async () => {
    await configure();
    await recordBackupRunner(db.pools.system, false);
    const res = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
    expect([res.statusCode, res.json().code]).toEqual([409, 'backup_no_owner_login']);
    expect(sent).toEqual([]);
    await recordBackupRunner(db.pools.system, true);
    const ok = await call(t, '/api/v1/admin/backup/run', { as: ibrahim, body: {} });
    expect(ok.statusCode).toBe(202);
  });

  it('Test is limited per admin, with Retry-After; a refused Test (not set up) does not count', async () => {
    // Refused before restic: these use none of the allowance.
    for (let i = 0; i < 3; i++) {
      const refused = await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: {} });
      expect([refused.statusCode, refused.json().code]).toEqual([409, 'backup_not_configured']);
    }
    await configure();
    for (let i = 0; i < TESTS_PER_TEN_MINUTES; i++) {
      const res = await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: {} });
      expect(res.statusCode).toBe(200);
    }
    const over = await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: {} });
    expect([over.statusCode, over.json().code]).toEqual([429, 'rate_limited']);
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
    // Refused before restic: the calls stop at the limit.
    const tests = restic.calls.filter((c) => c.command === 'snapshots').length;
    await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: {} });
    expect(restic.calls.filter((c) => c.command === 'snapshots').length).toBe(tests);
  });

  it("Test answers with a reason only: restic's words, which may carry a secret, stay out", async () => {
    await configure();
    restic.failNext('unreachable', `Fatal: dial tcp: ${PASSWORD} ${S3_SECRET} timed out`);
    const res = await call(t, '/api/v1/admin/backup/test', { as: ibrahim, body: {} });
    expect(res.json()).toEqual({ ok: false, initialised: false, error: 'unreachable' });
    for (const secret of [PASSWORD, S3_SECRET]) {
      expect(res.body).not.toContain(secret);
      expect(logLines.join('')).not.toContain(secret);
      expect(JSON.stringify(await auditOf('instance.backup_test'))).not.toContain(secret);
    }
  });
});

describe('GET /api/v1/admin/status', () => {
  it('reports the backup, the watch and the upgrade note from rows alone', async () => {
    configureBackupRoutes({
      env: {
        KEPT_DATA_DIR: '/data',
        KEPT_BACKUP_DIR: '/mnt/nas/kept',
        KEPT_BACKUP_PASSWORD: PASSWORD,
      },
    });
    await ownerTx(db, async (c) => {
      await c.query(
        `INSERT INTO public.backup_runs (kind, status, started_at, finished_at, storage_mode, target, same_volume)
         VALUES ('nightly', 'ok', now() - interval '40 hours', now() - interval '40 hours', 'local',
                 'directory /mnt/nas/kept', false)`,
      );
      await c.query(
        `INSERT INTO public.instance_settings (key, value) VALUES
           ('disk_status', '{"data": {"usedRatio": 0.5, "freeBytes": 1000}, "backup": null}'),
           ('upgrade_without_snapshot', jsonb_build_object('fromVersion', '1.0.0', 'toVersion', '1.1.0', 'at', now()))
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      );
    });
    // The status route reads the process environment for the locks; this one has none set, so
    // it reports what the rows say.
    const s = (await call(t, '/api/v1/admin/status', { as: ibrahim })).json();
    expect(s.https).toBe(true);
    expect(s.connectors).toEqual({ mcpUrl: `${HTTPS}/mcp`, oauth: 'available' });
    expect(s.backup).toMatchObject({
      lastOk: { kind: 'nightly', status: 'ok', sameVolume: false },
      upgradeWithoutSnapshot: { fromVersion: '1.0.0', toVersion: '1.1.0' },
    });
    expect(s.disk).toEqual({ data: { usedRatio: 0.5, freeBytes: 1000 }, backup: null });
    expect(s.jobs).toEqual({ failedLastDay: 0 });
    expect((await call(t, '/api/v1/admin/status', { as: louis })).statusCode).toBe(403);
    await ownerTx(db, (c) =>
      c.query(
        `DELETE FROM public.instance_settings WHERE key IN ('disk_status', 'upgrade_without_snapshot')`,
      ),
    );
  });
});

// The Home Assistant app (KEPT_HA, D272): the serving process never holds the database owner's
// login, so Kept's own backups can't run there; Home Assistant's backups are the backup. The
// target, the test and Run now refuse up front with one code the page puts in words, instead of
// failing deep inside restic or the worker.
describe('in the Home Assistant app', () => {
  let ha: TestApp;
  let admin: Person;

  beforeAll(async () => {
    ha = await peopleApp(db, { publicUrl: HTTPS, sent, secretKeys: keys, appMode: true });
    admin = await person(ha, db, 'ha-admin');
    await ownerTx(db, (c) =>
      c.query('INSERT INTO public.instance_admins (user_id) VALUES ($1)', [admin.userId]),
    );
  });

  it('409 home_assistant_backups for the target, the test and Run now', async () => {
    await acknowledgeKit();
    for (const [url, method] of [
      ['/api/v1/admin/backup', 'PUT'],
      ['/api/v1/admin/backup/test', 'POST'],
      ['/api/v1/admin/backup/run', 'POST'],
    ] as const) {
      const res = await call(ha, url, {
        as: admin,
        method,
        body: method === 'PUT' ? body() : {},
        headers: { 'if-match': '0' },
      });
      expect([url, res.statusCode, res.json().code]).toEqual([url, 409, 'home_assistant_backups']);
    }
    expect(sent.filter((j) => j.name === 'backup')).toEqual([]);
    const saved = await ownerTx(db, (c) =>
      c.query(`SELECT 1 FROM public.instance_settings WHERE key = 'backup'`),
    );
    expect(saved.rowCount).toBe(0);
  });

  it('still answers 404 to anyone who is not an instance admin', async () => {
    const other = await person(ha, db, 'ha-member');
    const res = await call(ha, '/api/v1/admin/backup/run', { as: other, body: {} });
    expect(res.statusCode).toBe(404);
  });

  it('still reads the settings and the runs, for the page', async () => {
    expect((await call(ha, '/api/v1/admin/backup', { as: admin })).statusCode).toBe(200);
    expect((await call(ha, '/api/v1/admin/backup/runs', { as: admin })).statusCode).toBe(200);
  });
});
