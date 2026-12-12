import { randomUUID } from 'node:crypto';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from '../../test/app.js';
import { type TestDb, testDb } from '../../test/db.js';
import { MAILPIT_SMTP_URL, mailpitSearch, mailpitWait } from '../../test/mailpit.js';
import { call, type Person, peopleApp, person } from '../../test/people.js';
import { asOwner, ownerTx } from '../../test/tenancy.js';
import { createBoss, defineJob, registerJobs } from '../jobs/boss.js';
import { systemJobs } from '../jobs/system.js';
import type { Mail } from '../mail/mailer.js';
import { profileLocaleLookup, smtpMailer } from '../mail/transport.js';
import type { ChannelMessage, ChannelSender } from '../reminders/channel.js';
import { runScan } from '../reminders/scan.js';
import { REMINDER_SCAN_KEY } from '../reminders/status.js';
import {
  type AlertDeps,
  anyAdminReached,
  checkAdminAlerts,
  FAILED_JOBS_PER_HOUR,
  raiseAlert,
  resolveAlert,
} from './alerts.js';

// Admin alerts, deduped, mailed at most once a day, resolved when the
// condition is gone; the alerts list and the status page.

let db: TestDb;
let t: TestApp;
let admin: Person;
let bob: Person;
let sent: Mail[];
let deps: AlertDeps;

const recording = (): AlertDeps['mailer'] => ({
  send: async (m) => {
    sent.push(m);
  },
});

/** The email sender, which the worker's senders have only when mail goes out (KEPT_SMTP_URL).
 * Alerts mail through `deps.mailer`; this one is never called for them. */
const smtpOn: ChannelSender = {
  send: async () => {
    throw new Error('admin alerts mail through deps.mailer');
  },
};

const alertRow = (key: string) =>
  asOwner(db, async (c) => {
    const { rows } = await c.query(
      `SELECT kind, count, first_at, last_at, resolved_at, mailed_at, payload
         FROM public.admin_alerts WHERE dedupe_key = $1`,
      [key],
    );
    return rows[0];
  });

beforeEach(async () => {
  db = await testDb();
  await db.reset();
  t = await peopleApp(db);
  admin = await person(t, db, 'alert-admin');
  bob = await person(t, db, 'alert-bob');
  await ownerTx(db, async (c) => {
    await c.query('INSERT INTO public.instance_admins (user_id) VALUES ($1)', [admin.userId]);
    await c.query(`UPDATE public.user_profiles SET locale = 'ar-EG' WHERE user_id = $1`, [
      admin.userId,
    ]);
  });
  sent = [];
  deps = { pools: db.pools, mailer: recording() };
});

describe('raiseAlert', () => {
  it("also pushes to the instance admins' devices, under the same daily claim", async () => {
    const pushes: { userId: string; message: ChannelMessage }[] = [];
    const webpush: ChannelSender = {
      send: async (target, _to, message) => {
        pushes.push({ userId: target.userId, message });
        return { status: 'sent' };
      },
    };
    await ownerTx(db, async (c) => {
      await c.query(
        `INSERT INTO public.notification_channels (user_id, kind) VALUES ($1, 'webpush')`,
        [admin.userId],
      );
      await c.query(
        `INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
         VALUES ($1, 'https://push.example.test/admin', 'k', 'a')`,
        [admin.userId],
      );
    });
    const withPush = { ...deps, channels: { email: smtpOn, webpush } };
    const first = await raiseAlert(withPush, 'failed_jobs_rising', 'push-1', { failedLastHour: 6 });
    const second = await raiseAlert(withPush, 'failed_jobs_rising', 'push-1', {
      failedLastHour: 7,
    });
    expect(first).toMatchObject({ mailed: 1, pushed: 1 });
    expect(second).toMatchObject({ mailed: 0, pushed: 0 });
    expect(pushes).toEqual([
      {
        userId: admin.userId,
        message: { mode: 'alert', alert: 'failed_jobs_rising', details: { failedLastHour: 6 } },
      },
    ]);
  });

  it('pushes in the admin’s language for their region (#500)', async () => {
    const tos: string[] = [];
    const webpush: ChannelSender = {
      send: async (_target, to) => {
        tos.push(to.locale);
        return { status: 'sent' };
      },
    };
    await ownerTx(db, async (c) => {
      await c.query(`UPDATE public.user_profiles SET region = 'DE' WHERE user_id = $1`, [
        admin.userId,
      ]);
      await c.query(
        `INSERT INTO public.notification_channels (user_id, kind) VALUES ($1, 'webpush')`,
        [admin.userId],
      );
      await c.query(
        `INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
         VALUES ($1, 'https://push.example.test/admin-region', 'k', 'a')`,
        [admin.userId],
      );
    });
    await raiseAlert({ ...deps, channels: { webpush } }, 'failed_jobs_rising', 'push-region', {
      failedLastHour: 6,
    });
    expect(tos).toEqual(['ar-DE']);
  });

  it('dedupes by key: one row, counted, mailed to the instance admins once', async () => {
    const first = await raiseAlert(deps, 'failed_jobs_rising', 'k1', { failedLastHour: 6 });
    const second = await raiseAlert(deps, 'failed_jobs_rising', 'k1', { failedLastHour: 9 });
    expect(first).toMatchObject({ count: 1, opened: true, mailed: 1 });
    expect(second).toMatchObject({ id: first.id, count: 2, opened: false, mailed: 0 });
    expect(sent).toEqual([
      {
        kind: 'admin-alert',
        to: admin.email,
        locale: 'ar-EG',
        alert: 'failed_jobs_rising',
        details: { failedLastHour: 6 },
      },
    ]);
    const row = await alertRow('k1');
    expect(row).toMatchObject({ kind: 'failed_jobs_rising', count: 2, resolved_at: null });
    // The latest figures win.
    expect(row.payload).toEqual({ failedLastHour: 9 });
    const { rows } = await asOwner(db, (c) =>
      c.query('SELECT count(*)::int AS n FROM public.admin_alerts'),
    );
    expect(rows[0].n).toBe(1);
  });

  it('resolves, and a later raise reopens it without mailing again inside 24 hours', async () => {
    await raiseAlert(deps, 'failed_jobs_rising', 'k2', {});
    expect(await resolveAlert(db.pools, 'k2')).toBe(true);
    expect(await resolveAlert(db.pools, 'k2')).toBe(false);
    expect((await alertRow('k2')).resolved_at).toBeInstanceOf(Date);

    const again = await raiseAlert(deps, 'failed_jobs_rising', 'k2', {});
    expect(again).toMatchObject({ count: 1, opened: true, mailed: 0 });
    const row = await alertRow('k2');
    expect(row.resolved_at).toBeNull();
    expect(row.first_at.getTime()).toBe(row.last_at.getTime());
    expect(sent).toHaveLength(1);
  });

  it('mails again once 24 hours have passed since the last mail', async () => {
    await raiseAlert(deps, 'audit_default_partition', 'k3', { rows: 1 });
    await ownerTx(db, (c) =>
      c.query(
        `UPDATE public.admin_alerts SET mailed_at = now() - interval '25 hours'
          WHERE dedupe_key = 'k3'`,
      ),
    );
    expect((await raiseAlert(deps, 'audit_default_partition', 'k3', { rows: 1 })).mailed).toBe(1);
    expect(sent).toHaveLength(2);
  });

  it('gives the mail claim back when every send fails, so the next raise tries again', async () => {
    const failing: AlertDeps = {
      pools: db.pools,
      mailer: {
        send: async () => {
          throw new Error('smtp down');
        },
      },
      log: { error: () => {} },
    };
    expect((await raiseAlert(failing, 'failed_jobs_rising', 'k4', {})).mailed).toBe(0);
    expect((await alertRow('k4')).mailed_at).toBeNull();
    expect((await raiseAlert(deps, 'failed_jobs_rising', 'k4', {})).mailed).toBe(1);
  });

  it('does not mail a disabled instance admin', async () => {
    await ownerTx(db, (c) =>
      c.query('UPDATE auth."user" SET banned = true WHERE id = $1', [admin.userId]),
    );
    expect((await raiseAlert(deps, 'failed_jobs_rising', 'k5', {})).mailed).toBe(0);
    expect(sent).toEqual([]);
  });

  it('reaches the admin through Mailpit once, in their language', async () => {
    const smtp = smtpMailer({
      url: MAILPIT_SMTP_URL,
      from: 'Kept <kept@kept.test>',
      publicUrl: 'http://kept.test',
      localeOf: profileLocaleLookup(db.pools.system),
    });
    try {
      const viaSmtp: AlertDeps = { pools: db.pools, mailer: smtp };
      const key = `mailpit-${randomUUID()}`;
      await raiseAlert(viaSmtp, 'failed_jobs_rising', key, { failedLastHour: 8 });
      await raiseAlert(viaSmtp, 'failed_jobs_rising', key, { failedLastHour: 11 });
      const [msg] = await mailpitWait(admin.email);
      expect(msg?.Subject).toBe('Kept: تتعثّر مهام في الخلفية');
      expect(msg?.Text).toContain('http://kept.test/admin/jobs');
      await new Promise((r) => setTimeout(r, 300));
      expect(await mailpitSearch(admin.email)).toHaveLength(1);
    } finally {
      smtp.close();
    }
  });
});

describe("an admin alert reaches each admin's own channels (#612)", () => {
  type Sent = { kind: string; userId: string; channelId: string; message: ChannelMessage };
  let relayed: Sent[];
  let fail: Set<string>;
  let gone: Set<string>;
  const recordingSender = (kind: string): ChannelSender => ({
    send: async (target, _to, message) => {
      relayed.push({ kind, userId: target.userId, channelId: target.id, message });
      if (gone.has(kind)) return { status: 'skipped', error: 'webhook_gone' };
      return fail.has(kind) ? { status: 'failed', error: 'http_500' } : { status: 'sent' };
    },
  });
  const channels = () => ({
    email: smtpOn,
    webpush: recordingSender('webpush'),
    ntfy: recordingSender('ntfy'),
    telegram: recordingSender('telegram'),
    discord: recordingSender('discord'),
    slack: recordingSender('slack'),
  });
  const routed = () => ({ ...deps, channels: channels() });

  /** A relay channel row (its sealed config isn't read: the senders here are recordings). */
  const addChannel = async (userId: string, kind: string) => {
    const id = randomUUID();
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.notification_channels
           (id, user_id, kind, display_host, config_ciphertext, key_version)
         VALUES ($1, $2, $3, 'x', '{}'::jsonb, 1)`,
        [id, userId, kind],
      ),
    );
    return id;
  };
  const addDevice = (userId: string) =>
    ownerTx(db, async (c) => {
      await c.query(
        `INSERT INTO public.notification_channels (user_id, kind) VALUES ($1, 'webpush')`,
        [userId],
      );
      await c.query(
        `INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
         VALUES ($1, $2, 'k', 'a')`,
        [userId, `https://push.example.test/${randomUUID()}`],
      );
    });
  /** The person's all-locations choice for admin alerts on `channel`. */
  const choose = (userId: string, channel: string, enabled: boolean) =>
    ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.notification_preferences (user_id, location_id, kind, channel, enabled)
         VALUES ($1, NULL, 'admin_alert', $2, $3)`,
        [userId, channel, enabled],
      ),
    );

  beforeEach(() => {
    relayed = [];
    fail = new Set();
    gone = new Set();
  });

  it('goes to the channels the admin turned on, and not by email once email is off', async () => {
    const ntfy = await addChannel(admin.userId, 'ntfy');
    const discord = await addChannel(admin.userId, 'discord');
    await addChannel(admin.userId, 'telegram');
    await choose(admin.userId, 'email', false);
    await choose(admin.userId, 'ntfy', true);
    await choose(admin.userId, 'discord', true);

    const r = await raiseAlert(routed(), 'backup_failed', 'route-1', { error: 'restic_failed' });
    expect(r).toMatchObject({ mailed: 0, relayed: 2 });
    expect(sent).toEqual([]);
    const message = { mode: 'alert', alert: 'backup_failed', details: { error: 'restic_failed' } };
    expect(relayed).toEqual([
      { kind: 'ntfy', userId: admin.userId, channelId: ntfy, message },
      { kind: 'discord', userId: admin.userId, channelId: discord, message },
    ]);
  });

  it('keeps today’s behaviour by default: email and push, and none of the channels the admin added', async () => {
    await addDevice(admin.userId);
    await addChannel(admin.userId, 'ntfy');
    await addChannel(admin.userId, 'slack');

    const r = await raiseAlert(routed(), 'failed_jobs_rising', 'route-2', { failedLastHour: 6 });
    expect(r).toMatchObject({ mailed: 1, pushed: 1, relayed: 0 });
    expect(sent.map((m) => m.to)).toEqual([admin.email]);
    expect(relayed.map((x) => x.kind)).toEqual(['webpush']);
  });

  it('never reaches someone who isn’t an instance admin, and stops when the role goes', async () => {
    await addChannel(bob.userId, 'ntfy');
    await choose(bob.userId, 'ntfy', true);
    await raiseAlert(routed(), 'failed_jobs_rising', 'route-3', {});
    expect(sent.map((m) => m.to)).toEqual([admin.email]);
    expect(relayed).toEqual([]);

    await ownerTx(db, (c) =>
      c.query('INSERT INTO public.instance_admins (user_id) VALUES ($1)', [bob.userId]),
    );
    await raiseAlert(routed(), 'failed_jobs_rising', 'route-4', {});
    expect(relayed.map((x) => [x.kind, x.userId])).toEqual([['ntfy', bob.userId]]);
    expect(sent.map((m) => m.to).sort()).toEqual([admin.email, admin.email, bob.email].sort());

    await ownerTx(db, (c) =>
      c.query('DELETE FROM public.instance_admins WHERE user_id = $1', [bob.userId]),
    );
    relayed = [];
    sent = [];
    await raiseAlert(routed(), 'failed_jobs_rising', 'route-5', {});
    expect(relayed).toEqual([]);
    expect(sent.map((m) => m.to)).toEqual([admin.email]);
  });

  it('all off: that admin gets nothing, the alert is still listed, the others still hear', async () => {
    await addDevice(admin.userId);
    await choose(admin.userId, 'email', false);
    await choose(admin.userId, 'webpush', false);
    await ownerTx(db, (c) =>
      c.query('INSERT INTO public.instance_admins (user_id) VALUES ($1)', [bob.userId]),
    );

    const r = await raiseAlert(routed(), 'failed_jobs_rising', 'route-6', { failedLastHour: 7 });
    expect(r).toMatchObject({ mailed: 1, pushed: 0, relayed: 0 });
    expect(sent.map((m) => m.to)).toEqual([bob.email]);
    expect(relayed).toEqual([]);
    expect(await alertRow('route-6')).toMatchObject({ kind: 'failed_jobs_rising', count: 1 });

    // Every admin silenced: nothing goes anywhere, and the alert is still on the status page.
    await choose(bob.userId, 'email', false);
    sent = [];
    const quiet = await raiseAlert(routed(), 'failed_jobs_rising', 'route-7', {});
    expect(quiet).toMatchObject({ mailed: 0, pushed: 0, relayed: 0 });
    expect(sent).toEqual([]);
    expect(await alertRow('route-7')).toMatchObject({ resolved_at: null });
  });

  it('a failing channel counts for nothing, so the claim goes back and the next raise tries again', async () => {
    await addChannel(admin.userId, 'telegram');
    await choose(admin.userId, 'email', false);
    await choose(admin.userId, 'telegram', true);
    fail.add('telegram');
    expect((await raiseAlert(routed(), 'backup_failed', 'route-8', {})).relayed).toBe(0);
    expect((await alertRow('route-8')).mailed_at).toBeNull();
    fail.clear();
    expect((await raiseAlert(routed(), 'backup_failed', 'route-8', {})).relayed).toBe(1);
  });

  it('a deleted Discord webhook isn’t a try: the claim stays, so it isn’t called every 15 minutes', async () => {
    await addChannel(admin.userId, 'discord');
    await choose(admin.userId, 'email', false);
    await choose(admin.userId, 'discord', true);
    gone.add('discord');
    expect((await raiseAlert(routed(), 'backup_failed', 'route-10', {})).relayed).toBe(0);
    expect((await alertRow('route-10')).mailed_at).not.toBeNull();
    await raiseAlert(routed(), 'backup_failed', 'route-10', {});
    expect(relayed.map((x) => x.kind)).toEqual(['discord']);

    // Marked gone (gone_at, #611), it isn't a route at all.
    await ownerTx(db, (c) =>
      c.query(
        `UPDATE public.notification_channels SET gone_at = now()
          WHERE user_id = $1 AND kind = 'discord'`,
        [admin.userId],
      ),
    );
    relayed = [];
    await raiseAlert(routed(), 'backup_failed', 'route-14', {});
    expect(relayed).toEqual([]);

    // A real failure beside it still gives the claim back.
    await addChannel(admin.userId, 'telegram');
    await choose(admin.userId, 'telegram', true);
    fail.add('telegram');
    await raiseAlert(routed(), 'backup_failed', 'route-11', {});
    expect((await alertRow('route-11')).mailed_at).toBeNull();
  });

  it('without mail going out, email reaches nobody: a failing channel beside it gives the claim back', async () => {
    // The worker's mailer without KEPT_SMTP_URL only logs and never throws; its senders then have
    // no email sender.
    await addChannel(admin.userId, 'ntfy');
    await choose(admin.userId, 'ntfy', true);
    fail.add('ntfy');
    const { email: _off, ...noMail } = channels();
    const r = await raiseAlert({ ...deps, channels: noMail }, 'backup_failed', 'route-12', {});
    expect(r).toMatchObject({ mailed: 0, relayed: 0 });
    expect(sent).toEqual([]);
    expect((await alertRow('route-12')).mailed_at).toBeNull();
  });

  it('sends one alert’s routes at once, and counts each as it went', async () => {
    for (const kind of ['ntfy', 'telegram', 'discord', 'slack']) {
      await addChannel(admin.userId, kind);
      await choose(admin.userId, kind, true);
    }
    await choose(admin.userId, 'email', false);
    // Each send waits until all four have started: one after another, the first would time out.
    let started = 0;
    let allStarted: () => void = () => {};
    const all = new Promise<void>((done) => {
      allStarted = done;
    });
    const together =
      (outcome: Awaited<ReturnType<ChannelSender['send']>>): ChannelSender['send'] =>
      async () => {
        started += 1;
        if (started === 4) allStarted();
        const waited = await Promise.race([
          all.then(() => true),
          new Promise<boolean>((done) => setTimeout(() => done(false), 2_000)),
        ]);
        return waited ? outcome : { status: 'failed', error: 'timeout' };
      };
    const r = await raiseAlert(
      {
        ...deps,
        channels: {
          email: smtpOn,
          ntfy: { send: together({ status: 'sent' }) },
          telegram: { send: together({ status: 'failed', error: 'http_500' }) },
          discord: { send: together({ status: 'skipped', error: 'webhook_gone' }) },
          slack: { send: together({ status: 'sent' }) },
        },
      },
      'backup_failed',
      'route-13',
      {},
    );
    expect(r).toMatchObject({ mailed: 0, pushed: 0, relayed: 2 });
    expect((await alertRow('route-13')).mailed_at).not.toBeNull();
  });

  it('a sender that throws is logged and counts for nothing; the other routes still send', async () => {
    for (const kind of ['ntfy', 'telegram']) {
      await addChannel(admin.userId, kind);
      await choose(admin.userId, kind, true);
    }
    await choose(admin.userId, 'email', false);
    const logged: string[] = [];
    const log = { error: (_obj: object, msg: string) => void logged.push(msg) };
    const throwing: ChannelSender = {
      send: async () => {
        throw new Error('relay exploded');
      },
    };
    const withNtfy = (ntfy: ChannelSender) => ({
      ...deps,
      log,
      channels: { ...channels(), ntfy, telegram: throwing },
    });

    // One route throws, the other sends: the alert reached someone, so the claim stays.
    const r = await raiseAlert(withNtfy(recordingSender('ntfy')), 'backup_failed', 'route-15', {});
    expect(r).toMatchObject({ mailed: 0, pushed: 0, relayed: 1 });
    expect(relayed.map((x) => x.kind)).toEqual(['ntfy']);
    expect(logged).toEqual(['admin alert send failed']);
    expect((await alertRow('route-15')).mailed_at).not.toBeNull();

    // It throws and the other fails: nobody got it, so the claim goes back.
    fail.add('ntfy');
    const again = await raiseAlert(
      withNtfy(recordingSender('ntfy')),
      'backup_failed',
      'route-16',
      {},
    );
    expect(again).toMatchObject({ mailed: 0, pushed: 0, relayed: 0 });
    expect((await alertRow('route-16')).mailed_at).toBeNull();
  });

  it('mail that fails while the routes are still sending never rejects unhandled', async () => {
    await addChannel(admin.userId, 'ntfy');
    await choose(admin.userId, 'ntfy', true);
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => void unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      // The mail fails at once, and its logger throws (the only way the mail loop can reject);
      // the ntfy send is still going for a while after.
      const r = await raiseAlert(
        {
          ...deps,
          mailer: {
            send: async () => {
              throw new Error('smtp down');
            },
          },
          log: {
            error: (_obj, msg) => {
              if (msg === 'admin alert mail failed') throw new Error('logger down');
            },
          },
          channels: {
            ...channels(),
            ntfy: {
              send: async () => {
                await new Promise((done) => setTimeout(done, 50));
                return { status: 'sent' };
              },
            },
          },
        },
        'backup_failed',
        'route-17',
        {},
      );
      expect(r).toMatchObject({ mailed: 0, relayed: 1 });
      expect((await alertRow('route-17')).mailed_at).not.toBeNull();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });

  it('says whether any admin would hear an alert now, for Admin → Alerts', async () => {
    const server = { mailConfigured: false, pushAvailable: true, appriseConfigured: true };
    const reached = (over: Partial<typeof server> = {}) =>
      anyAdminReached(db.pools, { ...server, ...over });
    // The email channel row everyone gets on opening their settings is not a way through: only
    // the server's mail is.
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.notification_channels (user_id, kind, verified_at)
         VALUES ($1, 'email', now())`,
        [admin.userId],
      ),
    );
    expect(await reached()).toBe(false);
    expect(await reached({ mailConfigured: true })).toBe(true);
    // Push: a device, and push set up on this server.
    await addDevice(admin.userId);
    expect(await reached()).toBe(true);
    expect(await reached({ pushAvailable: false })).toBe(false);
    // All off: nobody, mail or not.
    await choose(admin.userId, 'email', false);
    await choose(admin.userId, 'webpush', false);
    expect(await reached({ mailConfigured: true })).toBe(false);
    // Apprise counts only with KEPT_APPRISE_URL set.
    const apprise = await addChannel(admin.userId, 'apprise');
    await choose(admin.userId, 'apprise', true);
    expect(await reached()).toBe(true);
    expect(await reached({ appriseConfigured: false })).toBe(false);
    await ownerTx(db, (c) =>
      c.query('DELETE FROM public.notification_channels WHERE id = $1', [apprise]),
    );
    // A channel on gets through, until it is marked failing.
    const ntfy = await addChannel(admin.userId, 'ntfy');
    await choose(admin.userId, 'ntfy', true);
    expect(await reached()).toBe(true);
    await ownerTx(db, (c) =>
      c.query('UPDATE public.notification_channels SET failing_since = now() WHERE id = $1', [
        ntfy,
      ]),
    );
    expect(await reached()).toBe(false);
    // Someone who isn't an instance admin doesn't count.
    await addChannel(bob.userId, 'slack');
    await choose(bob.userId, 'slack', true);
    expect(await reached({ mailConfigured: true })).toBe(false);
  });

  it('only the channels this server can send: no Apprise sender, no Apprise message', async () => {
    await addChannel(admin.userId, 'apprise');
    await choose(admin.userId, 'apprise', true);
    const r = await raiseAlert(routed(), 'backup_failed', 'route-9', {});
    expect(r).toMatchObject({ mailed: 1, relayed: 0 });
  });
});

describe('checkAdminAlerts', () => {
  let boss: PgBoss;

  beforeAll(async () => {
    const d = await testDb();
    boss = createBoss({ connectionString: d.urls.system, supervise: false, schedule: false });
    boss.on('error', () => {});
    await boss.start();
  });

  afterAll(async () => {
    await boss.stop({ graceful: false });
  });

  it('raises failed_jobs_rising above 5 failures in an hour, and resolves it once they age out', async () => {
    const name = `always-fails-${randomUUID()}`;
    await registerJobs(
      boss,
      [
        defineJob({
          name,
          kind: 'system',
          policy: { retryLimit: 0, retryDelay: 0, retryBackoff: false, expireInSeconds: 30 },
          handler: async () => {
            throw new Error('nope');
          },
        }),
      ],
      { pools: db.pools, pollingIntervalSeconds: 0.5 },
    );
    const count = async () =>
      (
        await db.pools.system.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pgboss.job WHERE name = $1 AND state = 'failed'`,
          [name],
        )
      ).rows[0]?.n ?? 0;
    for (let i = 0; i < FAILED_JOBS_PER_HOUR; i += 1) await boss.send(name, {});
    const deadline = Date.now() + 20_000;
    while ((await count()) < FAILED_JOBS_PER_HOUR && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    // Exactly 5 is not "more than 5".
    expect(await checkAdminAlerts(deps)).toEqual({ raised: [], resolved: [] });

    await boss.send(name, {});
    while ((await count()) < FAILED_JOBS_PER_HOUR + 1 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    await boss.offWork(name);
    expect(await checkAdminAlerts(deps)).toEqual({ raised: ['failed_jobs_rising'], resolved: [] });
    expect((await alertRow('failed_jobs_rising')).payload).toEqual({
      failedLastHour: FAILED_JOBS_PER_HOUR + 1,
      byQueue: { [name]: FAILED_JOBS_PER_HOUR + 1 },
    });

    await ownerTx(db, (c) =>
      c.query(
        `UPDATE pgboss.job SET completed_on = now() - interval '2 hours'
          WHERE name = $1 AND state = 'failed'`,
        [name],
      ),
    );
    expect(await checkAdminAlerts(deps)).toEqual({ raised: [], resolved: ['failed_jobs_rising'] });
  });

  it('raises audit_default_partition while the default partition holds rows', async () => {
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.audit_events (at, actor_type, action, entity_type)
         VALUES ('2099-01-02T03:00:00Z', 'system', 'probe', 'instance')`,
      ),
    );
    expect(await checkAdminAlerts(deps)).toEqual({
      raised: ['audit_default_partition'],
      resolved: [],
    });
    expect((await alertRow('audit_default_partition')).payload).toEqual({
      rows: 1,
      oldest: '2099-01-02T03:00:00.000Z',
      newest: '2099-01-02T03:00:00.000Z',
    });
    expect(sent.map((m) => m.kind === 'admin-alert' && m.alert)).toEqual([
      'audit_default_partition',
    ]);
    await ownerTx(db, (c) => c.query('DELETE FROM public.audit_events_default'));
    expect(await checkAdminAlerts(deps)).toEqual({
      raised: [],
      resolved: ['audit_default_partition'],
    });
  });

  it('raises llm_default_partition while the ledger’s default partition holds rows', async () => {
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.llm_calls (at, request_id, task, paying_scope, provider_kind, model,
                                       sent, outcome, cost_source)
         VALUES ('2099-01-02T03:00:00Z', 'probe', 'connection_test', 'instance', 'groq', 'm',
                 false, 'over_budget', 'not_sent')`,
      ),
    );
    expect(await checkAdminAlerts(deps)).toEqual({
      raised: ['llm_default_partition'],
      resolved: [],
    });
    expect((await alertRow('llm_default_partition')).payload).toEqual({
      rows: 1,
      oldest: '2099-01-02T03:00:00.000Z',
      newest: '2099-01-02T03:00:00.000Z',
    });
    await ownerTx(db, (c) => c.query('DELETE FROM public.llm_calls_default'));
    expect(await checkAdminAlerts(deps)).toEqual({
      raised: [],
      resolved: ['llm_default_partition'],
    });
  });

  it('raises reminders_not_scanned after 2 hours without a finished scan, and a good pass ends it', async () => {
    const hour = 3_600_000;
    const lastOk = new Date('2026-10-01T09:00:00Z');
    await ownerTx(db, (c) =>
      c.query(`INSERT INTO public.instance_settings (key, value) VALUES ($1, $2::jsonb)`, [
        REMINDER_SCAN_KEY,
        JSON.stringify({
          lastRunAt: '2026-10-01T11:45:00.000Z',
          lastOkAt: lastOk.toISOString(),
          occurrences: 0,
          durationMs: 40,
        }),
      ]),
    );
    // Exactly 2 hours is not "more than 2" (the faked clock).
    expect(await checkAdminAlerts(deps, new Date(lastOk.getTime() + 2 * hour))).toEqual({
      raised: [],
      resolved: [],
    });
    const late = new Date(lastOk.getTime() + 2 * hour + 60_000);
    expect(await checkAdminAlerts(deps, late)).toEqual({
      raised: ['reminders_not_scanned'],
      resolved: [],
    });
    expect((await alertRow('reminders_not_scanned')).payload).toEqual({
      lastOkAt: lastOk.toISOString(),
      lastRunAt: '2026-10-01T11:45:00.000Z',
    });
    expect(sent.map((m) => m.kind === 'admin-alert' && m.alert)).toEqual(['reminders_not_scanned']);

    // The next good pass resolves it at once; the check agrees.
    await runScan({ pools: db.pools });
    expect((await alertRow('reminders_not_scanned')).resolved_at).not.toBeNull();
    expect(await checkAdminAlerts(deps)).toEqual({ raised: [], resolved: [] });
  });

  it('never raises reminders_not_scanned before a first pass', async () => {
    expect(await checkAdminAlerts(deps, new Date('2099-01-01T00:00:00Z'))).toEqual({
      raised: [],
      resolved: [],
    });
  });

  it('is scheduled every 15 minutes as a system job', () => {
    const job = systemJobs({
      pools: db.pools,
      log: { info() {}, error() {} },
      mailer: recording(),
      publicUrl: 'http://kept.test',
    }).find((j) => j.name === 'check-admin-alerts');
    expect(job).toMatchObject({ kind: 'system', schedule: '*/15 * * * *' });
  });
});

describe('GET /api/v1/admin/alerts and /status', () => {
  it('lists open alerts to instance admins only, and all of them on request', async () => {
    await raiseAlert(deps, 'failed_jobs_rising', 'open-one', { failedLastHour: 7 });
    await raiseAlert(deps, 'audit_default_partition', 'closed-one', { rows: 2 });
    await resolveAlert(db.pools, 'closed-one');

    expect((await call(t, '/api/v1/admin/alerts', { as: bob })).statusCode).toBe(403);
    // The admin has opened their notification settings (an email channel row), but this test app
    // sends no mail: still nobody is told (#612).
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.notification_channels (user_id, kind, verified_at)
         VALUES ($1, 'email', now()) ON CONFLICT DO NOTHING`,
        [admin.userId],
      ),
    );
    const open = await call(t, '/api/v1/admin/alerts', { as: admin });
    expect(open.statusCode).toBe(200);
    expect(open.json()).toEqual({
      alerts: [
        {
          id: expect.any(String),
          kind: 'failed_jobs_rising',
          firstAt: expect.any(String),
          lastAt: expect.any(String),
          count: 1,
          resolvedAt: null,
          payload: { failedLastHour: 7 },
        },
      ],
      nextCursor: null,
      // This test app sends no mail and the admin has no other channel (#612).
      nobodyTold: true,
    });
    const all = await call(t, '/api/v1/admin/alerts?state=all&limit=1', { as: admin });
    const page = all.json() as { alerts: { kind: string }[]; nextCursor: string };
    expect(page.alerts.map((a) => a.kind)).toEqual(['audit_default_partition']);
    const rest = await call(
      t,
      `/api/v1/admin/alerts?state=all&limit=1&cursor=${encodeURIComponent(page.nextCursor)}`,
      { as: admin },
    );
    expect((rest.json() as { alerts: { kind: string }[] }).alerts.map((a) => a.kind)).toEqual([
      'failed_jobs_rising',
    ]);
  });

  it('summarises the instance, and says when mail is not configured', async () => {
    await raiseAlert(deps, 'failed_jobs_rising', 'status-one', {});
    expect((await call(t, '/api/v1/admin/status', { as: bob })).statusCode).toBe(403);
    const res = await call(t, '/api/v1/admin/status', { as: admin });
    expect(res.statusCode).toBe(200);
    // toMatchObject: oidc and embeddings have their own tests.
    expect(res.json()).toMatchObject({
      version: expect.any(String),
      dbOk: true,
      alerts: 1,
      recoveryKitAcknowledged: false,
      mail: { configured: false },
      reminders: null,
      // Connectors need https; the test app serves http.
      connectors: { mcpUrl: expect.stringMatching(/\/mcp$/), oauth: 'needs_https' },
      // An unconfigured instance, from rows alone.
      release: {
        version: expect.any(String),
        revision: null,
        sourceUrl: null,
        lastMigration: expect.any(String),
        rolledBackFrom: null,
      },
      backup: {
        configured: false,
        locked: expect.any(Boolean),
        target: expect.toBeOneOf([null, expect.any(String)]),
        storageMode: expect.any(String),
        last: null,
        lastOk: null,
        stale: false,
        snapshots: null,
        repositoryBytes: null,
        readableBytes: null,
        sameVolume: null,
        bucketVersioning: expect.any(String),
        lastDrillAt: null,
        drillDue: false,
        lastVerifyAt: null,
        upgradeWithoutSnapshot: null,
      },
      recoveryKit: { acknowledgedAt: null, downloadedAt: null, stale: false },
      disk: { data: null, backup: null },
      updates: expect.objectContaining({ enabled: false, latest: null }),
      jobs: { failedLastDay: 0 },
      https: false,
    });

    // The reminder scan's last pass.
    await runScan({ pools: db.pools });
    const scanned = await call(t, '/api/v1/admin/status', { as: admin });
    expect((scanned.json() as { reminders: unknown }).reminders).toEqual({
      lastRunAt: expect.any(String),
      lastOkAt: expect.any(String),
      occurrences: 0,
      durationMs: expect.any(Number),
    });

    const configured = await peopleApp(db, { mailConfigured: true });
    const again = await call(configured, '/api/v1/admin/status', { as: admin });
    expect(again.json()).toMatchObject({ mail: { configured: true } });
  });
});
