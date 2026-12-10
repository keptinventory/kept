import { regionOfTag } from '@kept/shared';
import type { Keyring } from '../crypto/envelope.js';
import type { Pools } from '../db/pools.js';
import { withSystem } from '../db/scope.js';
import type { Mailer } from '../mail/mailer.js';
import type { Message } from '../mail/message-kit.js';
import { mailLocale, messageFor } from '../mail/messages.js';
import type {
  ChannelMessage,
  ChannelSender,
  ChannelSenders,
  ChannelTarget,
  ReminderItem,
  ReminderRecipient,
  SendOutcome,
} from '../reminders/channel.js';
import { markRelay } from './channels.js';
import type { WebhookJobData } from './jobs.js';
import {
  digestPush,
  type PushPayload,
  type PushTransport,
  pushTopic,
  pushToUser,
  reminderPush,
  testPush,
} from './push.js';
import { fromPush, openRelayConfig, type RelayFetch, relayChannel, sendRelay } from './relay.js';
import type { PushSource } from './vapid.js';
import {
  openWebhookConfig,
  postWebhook,
  testEnvelope,
  type WebhookFetch,
  webhookAllowsPrivate,
  webhookChannel,
} from './webhook.js';
import type { ReminderFacts } from './words.js';

// The channel senders the reminder engine delivers through (reminders/channel.ts, T14's
// contract). Each turns one message into one email, push or webhook in the recipient's
// language and says how it went; none writes the ledger.
//
// - email: the reminder, digest and test mails (mail/messages-notify.ts). Present only when mail
//   goes out (KEPT_SMTP_URL). Admin alerts are mailed by alerts/alerts.ts, not here.
// - webpush: every device the person has (push.ts pushToUser), overdue at `high` urgency; admin
//   alerts reach the instance admins' devices too (D166).
// - webhook: queues one `channel-webhook` job per reminder (jobs.ts), whose own ten attempts over
//   a day are the channel's; a test is sent at once.
// - ntfy, telegram (1.3, D227): a push's words, sent at once (relay.ts). A failure fails the
//   delivery, which `reminder-deliver` retries; the channel is marked failing until one gets
//   through.
// - discord, slack (1.14.15, #611): the same, with the reminder email's words (chatMail) instead
//   of a push's. A webhook its service says is gone (404) is skipped, not retried, and marked so
//   it isn't routed to or sent to again (relay.ts CHANNEL_GONE_SQL) until the person's test gets
//   through: Discord asks that a deleted webhook isn't called again.
// - admin alerts (1.14.15, #612) go to an instance admin's ntfy, Telegram, Apprise, Discord and
//   Slack channels too, when they turn them on: an alert's push (its mail's subject and first
//   line, urgent) or, on Discord and Slack, its mail without the footnote. Never more than the
//   mail says. Never to a webhook.

export type SenderDeps = {
  pools: Pick<Pools, 'system'>;
  /** The mailer, when mail goes out; null: no email sender (the channel is off here). */
  mailer: Mailer | null;
  push: PushSource | null;
  keyring: () => Keyring;
  publicUrl: string;
  /** Queues a `channel-webhook` job (the worker's pg-boss). */
  enqueue: (name: 'channel-webhook', data: WebhookJobData) => Promise<void>;
  /** Tests: how a push, a webhook or an ntfy or Telegram message leaves the process. */
  /** KEPT_APPRISE_URL (D232): the Apprise API server; absent, Apprise channels aren't sent to. */
  appriseUrl?: string | null;
  transport?: { push?: PushTransport; webhookFetch?: WebhookFetch; relayFetch?: RelayFetch };
};

/** The words a template needs, from the engine's item. */
export function factsOf(item: ReminderItem): ReminderFacts {
  return {
    sourceType: item.sourceType,
    kind: item.kind,
    title: item.title,
    documentKind: item.documentKind,
    subject: {
      type: item.subject.type,
      name: item.subject.name,
      path: item.subject.path.length > 0 ? item.subject.path.join(' › ') : null,
    },
    locationName: item.location.name,
    dueOn: item.dueOn,
    dueValue: item.dueValue,
    unit: item.unit,
    link: item.link,
    meter: item.meter ?? null,
  };
}

function emailSender(mailer: Mailer): ChannelSender {
  return {
    async send(_target, to, message): Promise<SendOutcome> {
      if (!to.email) return { status: 'skipped', error: 'no_address' };
      const base = { to: to.email, locale: to.locale };
      try {
        if (message.mode === 'immediate') {
          await mailer.send({ ...base, kind: 'reminder', item: factsOf(message.item) });
        } else if (message.mode === 'digest') {
          await mailer.send({
            ...base,
            kind: 'reminder-digest',
            day: message.digestOn,
            items: message.items.map(factsOf),
          });
        } else if (message.mode === 'test') {
          await mailer.send({ ...base, kind: 'channel-test' });
        } else {
          return { status: 'skipped', error: 'alerts_mail_themselves' };
        }
      } catch {
        return { status: 'failed', error: 'smtp_error' };
      }
      return { status: 'sent' };
    },
  };
}

/** What a reminder, digest, test or admin alert email says, for a Discord or Slack message (#611,
 * #612): the same builder as the mail, so the words never fork. */
export function chatMail(
  locale: ReturnType<typeof mailLocale>,
  publicUrl: string,
  message: ChannelMessage,
  region?: string | null,
): Message | null {
  const ctx = { publicUrl, region: region ?? null };
  if (message.mode === 'immediate') {
    return messageFor({ kind: 'reminder', to: '', item: factsOf(message.item) }, locale, ctx);
  }
  if (message.mode === 'digest') {
    return messageFor(
      {
        kind: 'reminder-digest',
        to: '',
        day: message.digestOn,
        items: message.items.map(factsOf),
      },
      locale,
      ctx,
    );
  }
  if (message.mode === 'test') return messageFor({ kind: 'channel-test', to: '' }, locale, ctx);
  if (message.mode === 'alert') return roomAlert(locale, publicUrl, message, region);
  return null;
}

/**
 * An admin alert as a push or a chat message may say it (#612, D413): the mail's words, less
 * what a shared room must not see. A Discord channel or an ntfy topic can be read by people who
 * aren't admins, so tenant data (an account's name and its AI spend) and raw error text (which
 * can carry a file's name or path) stay in the email and Admin → Alerts. The other kinds carry
 * none: counts, dates, disk figures and the provider's name are the server's, and
 * `webhook_failing` never names its hook or location (webhooks/deliver.ts).
 */
function roomAlert(
  locale: ReturnType<typeof mailLocale>,
  publicUrl: string,
  message: Extract<ChannelMessage, { mode: 'alert' }>,
  region?: string | null,
): Message {
  const details = { ...message.details };
  // How many of the mail's first paragraphs carry it: each language writes them in this order.
  let withheld = 0;
  if (
    (message.alert === 'ai_instance_cap_warning' || message.alert === 'ai_instance_cap_reached') &&
    details.scope === 'instance_account'
  ) {
    details.target = ''; // "the allowance on this server's AI key"
    withheld = 1; // its spend
  }
  if (message.alert === 'backup_failed' || message.alert === 'backup_verify_failed') withheld = 1;
  const m = messageFor({ kind: 'admin-alert', to: '', alert: message.alert, details }, locale, {
    publicUrl,
    region: region ?? null,
  });
  return { ...m, paragraphs: m.paragraphs.slice(withheld) };
}

/** An admin alert as a push: its room-safe words' subject and first line (roomAlert), linking
 * where the mail does, its dates written for the reader's `region` (#500). */
export function alertPush(
  locale: ReturnType<typeof mailLocale>,
  publicUrl: string,
  message: Extract<ChannelMessage, { mode: 'alert' }>,
  region?: string | null,
): PushPayload {
  const m = roomAlert(locale, publicUrl, message, region);
  const url = m.action ? new URL(m.action.url).pathname : '/admin/status';
  return { title: m.subject, body: m.paragraphs[0] ?? '', url, tag: `alert-${message.alert}` };
}

function pushSender(deps: SenderDeps): ChannelSender {
  return {
    async send(target, to, message): Promise<SendOutcome> {
      const setup = deps.push ? await deps.push() : null;
      if (!setup?.available) return { status: 'skipped', error: 'push_unavailable' };
      const locale = mailLocale(to.locale);
      const region = regionOfTag(to.locale);
      let payload: PushPayload;
      let urgency: 'high' | 'normal' = 'normal';
      let topic: string | undefined;
      if (message.mode === 'immediate') {
        topic = pushTopic(message.item.key);
        payload = reminderPush(locale, factsOf(message.item), topic, region);
        urgency = message.item.kind === 'overdue' ? 'high' : 'normal';
      } else if (message.mode === 'digest') {
        topic = pushTopic(`digest:${message.digestOn}`);
        payload = digestPush(locale, message.items.map(factsOf), message.digestOn, region);
      } else if (message.mode === 'alert') {
        payload = alertPush(locale, deps.publicUrl, message, region);
        urgency = 'high';
      } else {
        payload = testPush(locale);
      }
      const res = await pushToUser(
        deps.pools.system,
        target.userId,
        payload,
        { urgency, topic },
        {
          details: setup.details,
          ...(deps.transport?.push ? { transport: deps.transport.push } : {}),
        },
      );
      if (res.status === 'sent') return { status: 'sent' };
      if (res.status === 'skipped') {
        return { status: 'skipped', error: res.gone > 0 ? 'push_gone' : 'no_device' };
      }
      return { status: 'failed', error: res.error ?? 'push_failed' };
    },
  };
}

function webhookSender(deps: SenderDeps): ChannelSender {
  const queue = (target: ChannelTarget, item: ReminderItem) =>
    deps.enqueue('channel-webhook', {
      occurrenceId: item.occurrenceId,
      userId: target.userId,
      channelId: target.id,
    });
  return {
    async send(target, _to: ReminderRecipient, message): Promise<SendOutcome> {
      if (message.mode === 'immediate') {
        await queue(target, message.item);
        return { status: 'sent' };
      }
      if (message.mode === 'digest') {
        for (const item of message.items) await queue(target, item);
        return { status: 'sent' };
      }
      if (message.mode === 'alert') return { status: 'skipped', error: 'alerts_not_webhooked' };
      const channel = await withSystem(deps.pools.system, (_t, c) =>
        webhookChannel(c, target.id, target.userId),
      );
      if (!channel) return { status: 'skipped', error: 'channel_gone' };
      const res = await postWebhook(
        openWebhookConfig(deps.keyring(), channel.id, channel.sealed),
        testEnvelope(deps.publicUrl, channel.id),
        {
          allowPrivate: await webhookAllowsPrivate(deps.pools),
          ...(deps.transport?.webhookFetch ? { fetchFor: deps.transport.webhookFetch } : {}),
        },
      );
      return res.ok ? { status: 'sent' } : { status: 'failed', error: res.error };
    },
  };
}

function relaySender(deps: SenderDeps): ChannelSender {
  return {
    async send(target, to, message): Promise<SendOutcome> {
      const channel = await withSystem(deps.pools.system, (_t, c) =>
        relayChannel(c, target.id, target.userId),
      );
      if (!channel) return { status: 'skipped', error: 'channel_gone' };
      // Its service said it was deleted: never called again until the person's test gets through.
      if (channel.gone) return { status: 'skipped', error: 'webhook_gone' };
      const locale = mailLocale(to.locale);
      const region = regionOfTag(to.locale);
      const payload =
        message.mode === 'immediate'
          ? reminderPush(locale, factsOf(message.item), pushTopic(message.item.key), region)
          : message.mode === 'digest'
            ? digestPush(locale, message.items.map(factsOf), message.digestOn, region)
            : message.mode === 'alert'
              ? alertPush(locale, deps.publicUrl, message, region)
              : testPush(locale);
      // An admin alert is as urgent as an overdue reminder (#612), as its push is.
      const urgent =
        (message.mode === 'immediate' && message.item.kind === 'overdue') ||
        message.mode === 'alert';
      const mail =
        channel.kind === 'discord' || channel.kind === 'slack'
          ? chatMail(locale, deps.publicUrl, message, region)
          : null;
      const res = await sendRelay(
        openRelayConfig(deps.keyring(), channel.id, channel.kind, channel.sealed),
        fromPush(payload, deps.publicUrl, urgent),
        {
          allowPrivate: await webhookAllowsPrivate(deps.pools),
          appriseUrl: deps.appriseUrl ?? null,
          ...(mail ? { mail, publicUrl: deps.publicUrl } : {}),
          ...(deps.transport?.relayFetch ? { fetchFor: deps.transport.relayFetch } : {}),
        },
      );
      await markRelay(deps.pools, channel.id, res);
      if (res.ok) return { status: 'sent' };
      // Gone for good: retrying can't help, and Discord penalises calls to a deleted webhook. The
      // mark above keeps it from being routed to or sent to again (D411).
      if (res.error === 'webhook_gone') return { status: 'skipped', error: res.error };
      return { status: 'failed', error: res.error };
    },
  };
}

/** Every sender this instance has: email only when mail goes out. */
export function createChannelSenders(deps: SenderDeps): ChannelSenders {
  return {
    ...(deps.mailer ? { email: emailSender(deps.mailer) } : {}),
    webpush: pushSender(deps),
    webhook: webhookSender(deps),
    ntfy: relaySender(deps),
    telegram: relaySender(deps),
    // 1.14.15 (#611): straight to a Discord or Slack incoming webhook.
    discord: relaySender(deps),
    slack: relaySender(deps),
    // 1.5 (D232): only when the operator runs an Apprise API server.
    ...(deps.appriseUrl ? { apprise: relaySender(deps) } : {}),
  };
}
