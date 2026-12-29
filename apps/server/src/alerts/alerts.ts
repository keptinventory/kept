import {
  ADMIN_ALERT_CHANNELS,
  adminAlertDefault,
  type ChannelKindBuilt,
  type PreferenceChannel,
  profileRegion,
  tagWithRegion,
} from '@kept/shared';
import type { Pools } from '../db/pools.js';
import type { AdminAlertKind } from '../db/schema/alerts.js';
import { withSystem } from '../db/scope.js';
import { PGBOSS_SCHEMA } from '../jobs/install.js';
import type { Mailer } from '../mail/mailer.js';
import type { ChannelSenders } from '../reminders/channel.js';
import { readScanStatus, scanOverdue } from '../reminders/status.js';

// Admin alerts (D166, D185): conditions an instance admin must hear about without
// looking. One row per condition (`dedupe_key`), raised again and again while it lasts (the
// count goes up), resolved when a check finds it gone. Each raise may reach every instance admin,
// at most once per 24 hours per alert, in their own language; the status page and
// GET /api/v1/admin/alerts show them too, whatever anyone chose. Raised and resolved only by
// kept_system (migration 0011).
//
// Where each admin hears (1.14.15, #612): the channels they chose for "Admin alerts" in their own
// notification table (notification_preferences, kind `admin_alert`, no location). Email and push
// are on until they choose (adminAlertDefault(), so an install that never chose behaves as
// before); ntfy, Telegram, Apprise, Discord and Slack once turned on, through the same senders as
// reminders (notify/senders.ts), whose failures mark the channel "Failing since". Only instance
// admins are ever asked: someone who isn't one, or stopped being one, gets nothing, whatever rows
// they kept. An admin who turns every channel off hears nothing (the settings row warns them);
// the alert is still listed in Admin → Alerts.

/** Reach an alert's admins at most this often. */
export const ALERT_MAIL_HOURS = 24;

/** failed_jobs_rising: more than this many jobs failed in the last hour. */
export const FAILED_JOBS_PER_HOUR = 5;

export type AlertDeps = {
  pools: Pick<Pools, 'system'>;
  mailer: Mailer;
  log?: { error: (obj: object, msg: string) => void };
  /** The channel senders (the worker's SystemJobDeps.channels): push, and the channels each admin
   * turned on for admin alerts. Absent: mail only. */
  channels?: ChannelSenders | null;
};

export type Raised = {
  id: string;
  count: number;
  /** Whether this raise opened the alert (new, or raised again after it was resolved). */
  opened: boolean;
  /** How many admins were mailed now (0 inside the 24-hour quiet period). */
  mailed: number;
  /** How many admins' devices were pushed to now. */
  pushed: number;
  /** How many other channels (ntfy, Telegram, Apprise, Discord, Slack) took it now (#612). */
  relayed: number;
};

type Recipient = { user_id: string; email: string; locale: string | null };

type Profile = {
  userId: string;
  name: string;
  locale: string;
  region: string | null;
  timezone: string;
};

/** One channel an admin chose for admin alerts, that this instance can send on. */
type Route = { channelId: string; kind: ChannelKindBuilt; userId: string };

/** The channels besides email an admin alert can go by (#612). */
const OTHER_CHANNELS = ADMIN_ALERT_CHANNELS.filter((c) => c !== 'email');

/**
 * Raises (or counts again) the alert `dedupeKey`, with its latest figures in `payload`, and sends
 * it to each instance admin's chosen channels if nobody heard about it in the last 24 hours. The
 * claim is taken in the same transaction as the raise; if every send fails it is given back, so
 * the next raise tries again.
 */
export async function raiseAlert(
  deps: AlertDeps,
  kind: AdminAlertKind,
  dedupeKey: string,
  payload: Record<string, unknown>,
): Promise<Raised> {
  const senders = deps.channels ?? {};
  // Mail reaches someone only when this server sends mail. The worker's senders have email only
  // then (createChannelSenders, KEPT_SMTP_URL); without it its mailer just logs and never throws,
  // so counting those as mailed would keep the claim with nobody told. No senders given: as before.
  const mailOn = deps.channels ? Boolean(deps.channels.email) : true;
  const raised = await withSystem(deps.pools.system, async (_tx, client) => {
    const { rows } = await client.query<{
      id: string;
      count: number;
      opened: boolean;
    }>(
      `INSERT INTO public.admin_alerts AS a (kind, dedupe_key, payload)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (dedupe_key) DO UPDATE SET
         kind = excluded.kind,
         payload = excluded.payload,
         first_at = CASE WHEN a.resolved_at IS NULL THEN a.first_at ELSE now() END,
         count = CASE WHEN a.resolved_at IS NULL THEN a.count + 1 ELSE 1 END,
         last_at = now(),
         resolved_at = NULL
       RETURNING a.id, a.count, (old.id IS NULL OR old.resolved_at IS NOT NULL) AS opened`,
      [kind, dedupeKey, JSON.stringify(payload)],
    );
    const alert = rows[0];
    if (!alert) throw new Error('admin alert upsert returned nothing');
    const claim = await client.query<{ previous: Date | null }>(
      `UPDATE public.admin_alerts SET mailed_at = now()
        WHERE id = $1
          AND (mailed_at IS NULL OR mailed_at <= now() - make_interval(hours => $2))
        RETURNING old.mailed_at AS previous`,
      [alert.id, ALERT_MAIL_HOURS],
    );
    const admins = claim.rows[0]
      ? (
          await client.query<Recipient>(
            'SELECT user_id, email, locale FROM kept.instance_admin_recipients()',
          )
        ).rows
      : [];
    const ids = admins.map((r) => r.user_id);
    if (ids.length === 0) {
      return { alert, claimed: claim.rows[0] ?? null, mailTo: [], routes: [], profiles: [] };
    }
    // Their choices for admin alerts (account-level: no location), else adminAlertDefault().
    const chosen = new Map(
      (
        await client.query<{ user_id: string; channel: PreferenceChannel; enabled: boolean }>(
          `SELECT user_id, channel, enabled FROM public.notification_preferences
            WHERE kind = 'admin_alert' AND location_id IS NULL AND user_id = ANY($1::uuid[])`,
          [ids],
        )
      ).rows.map((r) => [`${r.user_id}|${r.channel}`, r.enabled]),
    );
    const wants = (userId: string, channel: PreferenceChannel) =>
      chosen.get(`${userId}|${channel}`) ?? adminAlertDefault(channel);
    const sendable = OTHER_CHANNELS.filter((c) => senders[c]);
    // Their channels on, that this instance sends on: push only with a device subscribed.
    const channelRows =
      sendable.length > 0
        ? (
            await client.query<{ id: string; user_id: string; kind: ChannelKindBuilt }>(
              `SELECT c.id, c.user_id, c.kind FROM public.notification_channels c
                WHERE c.user_id = ANY($1::uuid[]) AND c.kind = ANY($2::text[])
                  -- A Discord or Slack webhook its service said is deleted (#611): not a route.
                  AND c.gone_at IS NULL
                  AND (c.kind <> 'webpush' OR EXISTS (
                        SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = c.user_id))
                ORDER BY c.created_at, c.id`,
              [ids, sendable],
            )
          ).rows
        : [];
    const routes: Route[] = channelRows
      .filter((c) => wants(c.user_id, c.kind))
      .map((c) => ({ channelId: c.id, kind: c.kind, userId: c.user_id }));
    const profiles =
      routes.length > 0
        ? (
            await client.query<Profile>(
              `SELECT user_id AS "userId", display_name AS name, locale, region, timezone
                 FROM public.user_profiles WHERE user_id = ANY($1::uuid[])`,
              [[...new Set(routes.map((r) => r.userId))]],
            )
          ).rows
        : [];
    return {
      alert,
      claimed: claim.rows[0] ?? null,
      mailTo: mailOn ? admins.filter((r) => wants(r.user_id, 'email')) : [],
      routes,
      profiles,
    };
  });

  // The mails, one after another, alongside the other routes (below). Counted as each goes, so a
  // loop that stops early (a logger that throws) still counts the mails that went.
  let mailed = 0;
  const mailing = (async () => {
    for (const r of raised.mailTo) {
      try {
        await deps.mailer.send({
          kind: 'admin-alert',
          to: r.email,
          locale: r.locale,
          alert: kind,
          details: payload,
        });
        mailed += 1;
      } catch (err) {
        deps.log?.error({ err, alert: kind }, 'admin alert mail failed');
      }
    }
  })();
  let pushed = 0;
  let relayed = 0;
  // Routes whose webhook was deleted at Discord or Slack (a 404): nothing can reach them, so
  // they aren't a try. Counted as one, an admin whose only route is gone would give the claim
  // back and call the dead URL every 15 minutes.
  let gone = 0;
  const profiles = new Map(raised.profiles.map((p) => [p.userId, p]));
  // All of one alert's routes at once: one after another, a few unreachable channels (10 s each)
  // could outlast the job's expiry (check-admin-alerts: 120 s, jobs/policies.ts).
  // The mails settle with the routes: awaited only after them, a failure meanwhile would be an
  // unhandled rejection.
  const [mailSettled, ...outcomes] = await Promise.allSettled([
    mailing,
    ...raised.routes.map(async (route) => {
      const p = profiles.get(route.userId);
      const sender = senders[route.kind];
      if (!p || !sender) return null;
      return sender.send(
        { id: route.channelId, kind: route.kind, userId: route.userId },
        {
          userId: p.userId,
          name: p.name,
          // The language with the region its dates are written for (#500), as reminders send.
          locale: tagWithRegion(p.locale, profileRegion(p.region, p.locale)),
          timezone: p.timezone,
          email: null,
        },
        { mode: 'alert', alert: kind, details: payload },
      );
    }),
  ]);
  if (mailSettled?.status === 'rejected') {
    deps.log?.error({ err: mailSettled.reason, alert: kind }, 'admin alert mail stopped');
  }
  outcomes.forEach((settled, i) => {
    const route = raised.routes[i] as Route;
    if (settled.status === 'rejected') {
      deps.log?.error(
        { err: settled.reason, alert: kind, channel: route.kind },
        'admin alert send failed',
      );
      return;
    }
    const outcome = settled.value;
    if (outcome?.status === 'skipped' && outcome.error === 'webhook_gone') gone += 1;
    if (outcome?.status !== 'sent') return;
    if (route.kind === 'webpush') pushed += 1;
    else relayed += 1;
  });
  const tried = raised.mailTo.length + raised.routes.length - gone;
  if (raised.claimed && tried > 0 && mailed + pushed + relayed === 0) {
    // Nobody got it: give the claim back, so the next check tries again.
    await withSystem(deps.pools.system, (_tx, client) =>
      client.query('UPDATE public.admin_alerts SET mailed_at = $2 WHERE id = $1', [
        raised.alert.id,
        raised.claimed?.previous ?? null,
      ]),
    );
  }
  return {
    id: raised.alert.id,
    count: raised.alert.count,
    opened: raised.alert.opened,
    mailed,
    pushed,
    relayed,
  };
}

/**
 * Whether any instance admin would hear an alert raised now (#612): one with email on while this
 * server sends mail, or with a channel on that isn't marked Failing since (push: with a device
 * subscribed and push set up here; Apprise: with KEPT_APPRISE_URL set). The same test as the
 * settings row's warning (kinds.tsx reachesYou). Admin → Alerts says so when nobody would. Cheap
 * and close, not a send: a relay that is down right now still counts.
 */
export async function anyAdminReached(
  pools: Pick<Pools, 'system'>,
  opts: { mailConfigured: boolean; pushAvailable: boolean; appriseConfigured: boolean },
): Promise<boolean> {
  const defaults = ADMIN_ALERT_CHANNELS.filter((c) => adminAlertDefault(c));
  return withSystem(pools.system, async (_tx, client) => {
    const { rows } = await client.query<{ reached: boolean }>(
      `WITH admins AS (SELECT user_id, email FROM kept.instance_admin_recipients()),
            wants AS (
              SELECT a.user_id, ch.channel,
                     COALESCE(p.enabled, ch.channel = ANY($3::text[])) AS enabled
                FROM admins a
                CROSS JOIN unnest($2::text[]) AS ch(channel)
                LEFT JOIN public.notification_preferences p
                  ON p.user_id = a.user_id AND p.kind = 'admin_alert'
                 AND p.location_id IS NULL AND p.channel = ch.channel)
       SELECT EXISTS (
                SELECT 1 FROM admins a JOIN wants w USING (user_id)
                 WHERE $1 AND a.email IS NOT NULL AND w.channel = 'email' AND w.enabled)
           OR EXISTS (
                SELECT 1 FROM public.notification_channels c
                  JOIN wants w ON w.user_id = c.user_id AND w.channel = c.kind
                 WHERE w.enabled AND c.failing_since IS NULL
                   -- Everyone's email channel row: email is the first EXISTS's, on $1.
                   AND c.kind <> 'email'
                   AND (c.kind <> 'webpush' OR ($4 AND EXISTS (
                         SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = c.user_id)))
                   AND (c.kind <> 'apprise' OR $5))
              AS reached`,
      [
        opts.mailConfigured,
        [...ADMIN_ALERT_CHANNELS],
        defaults,
        opts.pushAvailable,
        opts.appriseConfigured,
      ],
    );
    return rows[0]?.reached ?? false;
  });
}

/** Resolves the alert `dedupeKey` if it is open. Returns whether it was. */
export async function resolveAlert(
  pools: Pick<Pools, 'system'>,
  dedupeKey: string,
): Promise<boolean> {
  return withSystem(pools.system, async (_tx, client) => {
    const { rowCount } = await client.query(
      `UPDATE public.admin_alerts SET resolved_at = now()
        WHERE dedupe_key = $1 AND resolved_at IS NULL`,
      [dedupeKey],
    );
    return (rowCount ?? 0) > 0;
  });
}

export type CheckResult = { raised: AdminAlertKind[]; resolved: AdminAlertKind[] };

/**
 * `check-admin-alerts` (every 15 minutes): each step-1 condition, raised while it holds and
 * resolved once it doesn't.
 * - failed_jobs_rising: more than 5 jobs failed for good in the last hour (D166).
 * - audit_default_partition: audit_events_default holds rows, which blocks that month's
 *   partition and fails the nightly audit-partitions job until an operator moves them (0005).
 * - llm_default_partition: the same for the AI call ledger's llm_calls_default (0040).
 * - reminders_not_scanned: no reminder scan has finished for 2 hours. The
 *   scan resolves it too, after its next good pass.
 */
export async function checkAdminAlerts(
  deps: AlertDeps,
  now: Date = new Date(),
): Promise<CheckResult> {
  const result: CheckResult = { raised: [], resolved: [] };
  const { failed, byQueue, audit, llm, scan } = await withSystem(
    deps.pools.system,
    async (_tx, client) => {
      const jobs = await client.query<{ name: string; n: number }>(
        `SELECT name, count(*)::int AS n FROM ${PGBOSS_SCHEMA}.job
        WHERE state = 'failed' AND completed_on > now() - interval '1 hour'
        GROUP BY name ORDER BY n DESC, name`,
      );
      const def = await client.query<{ n: string; oldest: Date | null; newest: Date | null }>(
        'SELECT n, oldest, newest FROM kept.audit_default_partition_rows()',
      );
      const llmDef = await client.query<{ n: string; oldest: Date | null; newest: Date | null }>(
        'SELECT n, oldest, newest FROM kept.llm_default_partition_rows()',
      );
      return {
        failed: jobs.rows.reduce((sum, r) => sum + r.n, 0),
        byQueue: Object.fromEntries(jobs.rows.map((r) => [r.name, r.n])),
        audit: def.rows[0] ?? { n: '0', oldest: null, newest: null },
        llm: llmDef.rows[0] ?? { n: '0', oldest: null, newest: null },
        scan: await readScanStatus(client),
      };
    },
  );

  const step = async (
    kind: AdminAlertKind,
    holds: boolean,
    payload: () => Record<string, unknown>,
  ) => {
    if (holds) {
      await raiseAlert(deps, kind, kind, payload());
      result.raised.push(kind);
    } else if (await resolveAlert(deps.pools, kind)) {
      result.resolved.push(kind);
    }
  };

  await step('failed_jobs_rising', failed > FAILED_JOBS_PER_HOUR, () => ({
    failedLastHour: failed,
    byQueue,
  }));
  const rows = Number(audit.n);
  await step('audit_default_partition', rows > 0, () => ({
    rows,
    oldest: audit.oldest?.toISOString() ?? null,
    newest: audit.newest?.toISOString() ?? null,
  }));
  const llmRows = Number(llm.n);
  await step('llm_default_partition', llmRows > 0, () => ({
    rows: llmRows,
    oldest: llm.oldest?.toISOString() ?? null,
    newest: llm.newest?.toISOString() ?? null,
  }));
  await step('reminders_not_scanned', scanOverdue(scan, now), () => ({
    lastOkAt: scan?.lastOkAt ?? null,
    lastRunAt: scan?.lastRunAt ?? null,
  }));
  return result;
}
