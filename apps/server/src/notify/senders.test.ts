import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import https from 'node:https';
import { newId } from '@kept/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import webpush from 'web-push';
import { type TestDb, testDb } from '../../test/db.js';
import { MAILPIT_SMTP_URL, mailpitWait } from '../../test/mailpit.js';
import { type Receiver, startReceiver } from '../../test/receiver.js';
import { ownerTx, seedUser } from '../../test/tenancy.js';
import type { Keyring } from '../crypto/envelope.js';
import type { Mail } from '../mail/mailer.js';
import { MAIL_LOCALES, messageFor } from '../mail/messages.js';
import { type SmtpMailer, smtpMailer } from '../mail/transport.js';
import type { ChannelTarget, ReminderItem, ReminderRecipient } from '../reminders/channel.js';
import { markRelay } from './channels.js';
import type { WebhookJobData } from './jobs.js';
import { pushTopic } from './push.js';
import { type RelayConfig, sealRelayConfig } from './relay.js';
import { alertPush, createChannelSenders, factsOf, type SenderDeps } from './senders.js';
import { fixedPushSource } from './vapid.js';

// The channel senders the reminder engine calls (reminders/channel.ts): one email, push
// or webhook per message in the recipient's language, and an outcome the engine records. Email
// goes to the dev Mailpit in every language; pushes to a local HTTPS receiver; webhooks are
// only queued here (their job is webhook.test.ts's).

let db: TestDb;
let service: Receiver;
let smtp: SmtpMailer;
const vapid = webpush.generateVAPIDKeys();
const PUBLIC_URL = 'https://kept.example.org';

function item(over: Partial<ReminderItem> = {}): ReminderItem {
  const occurrenceId = newId();
  const sourceId = newId();
  return {
    occurrenceId,
    key: `loan:${sourceId}:overdue:date:2026-10-17`,
    sourceType: 'loan',
    sourceId,
    kind: 'overdue',
    duePeriod: 'date:2026-10-17',
    dueOn: '2026-10-17',
    dueValue: null,
    unit: null,
    title: null,
    warrantyKind: null,
    documentKind: null,
    loanDirection: 'out',
    subject: { type: 'thing', id: newId(), name: 'Drill', path: ['Garage', 'Shelf'] },
    location: { id: newId(), name: 'Home', timezone: 'Africa/Cairo' },
    link: '/t/0192f0c3-7c55-7000-8000-000000000002?tab=loans',
    url: `${PUBLIC_URL}/t/0192f0c3-7c55-7000-8000-000000000002?tab=loans`,
    ...over,
  };
}

const recipient = (over: Partial<ReminderRecipient> = {}): ReminderRecipient => ({
  userId: newId(),
  name: 'Bruce',
  locale: 'en',
  timezone: 'Africa/Cairo',
  email: `bruce-${randomUUID()}@example.test`,
  ...over,
});

const target = (kind: ChannelTarget['kind'], userId: string): ChannelTarget => ({
  id: newId(),
  kind,
  userId,
});

function deps(over: Partial<SenderDeps> = {}): SenderDeps {
  return {
    pools: db.pools,
    mailer: null,
    push: fixedPushSource({
      available: true,
      publicKey: vapid.publicKey,
      details: { ...vapid, subject: 'mailto:kept@example.org' },
    }),
    keyring: () => new Map() as Keyring,
    publicUrl: PUBLIC_URL,
    enqueue: async () => {},
    transport: {
      push: {
        send: webpush.sendNotification,
        agent: new https.Agent({ ca: service.ca as Buffer }),
        refuseLiterals: false,
      },
    },
    ...over,
  };
}

beforeAll(async () => {
  db = await testDb();
  service = await startReceiver({ tls: true });
  smtp = smtpMailer({
    url: MAILPIT_SMTP_URL,
    from: 'Kept <kept@kept.test>',
    publicUrl: PUBLIC_URL,
  });
});

afterAll(async () => {
  smtp.close();
  await service.close();
});

beforeEach(async () => {
  await db.reset();
  service.received.length = 0;
  service.reply(201);
});

describe('factsOf', () => {
  it('writes the engine’s path as words, outermost first', () => {
    expect(factsOf(item()).subject).toEqual({
      type: 'thing',
      name: 'Drill',
      path: 'Garage › Shelf',
    });
    expect(
      factsOf(item({ subject: { type: 'location', id: newId(), name: 'Home', path: [] } })).subject
        .path,
    ).toBeNull();
  });
});

describe('the email sender', () => {
  it('mails an overdue reminder, the digest and a test; skips without an address', async () => {
    const sent: Mail[] = [];
    const senders = createChannelSenders(
      deps({ mailer: { send: async (m) => void sent.push(m) } }),
    );
    const email = senders.email;
    if (!email) throw new Error('an email sender when mail goes out');
    const to = recipient({ locale: 'ar-EG' });
    const tgt = target('email', to.userId);
    const one = item();
    expect(await email.send(tgt, to, { mode: 'immediate', item: one })).toEqual({ status: 'sent' });
    expect(
      await email.send(tgt, to, { mode: 'digest', digestOn: '2026-10-18', items: [one, item()] }),
    ).toEqual({
      status: 'sent',
    });
    expect(await email.send(tgt, to, { mode: 'test' })).toEqual({ status: 'sent' });
    expect(sent.map((m) => [m.kind, m.to, m.locale])).toEqual([
      ['reminder', to.email, 'ar-EG'],
      ['reminder-digest', to.email, 'ar-EG'],
      ['channel-test', to.email, 'ar-EG'],
    ]);
    expect(await email.send(tgt, { ...to, email: null }, { mode: 'test' })).toEqual({
      status: 'skipped',
      error: 'no_address',
    });
    const broken = createChannelSenders(
      deps({
        mailer: {
          send: async () => {
            throw new Error('421 try later');
          },
        },
      }),
    ).email;
    expect(await broken?.send(tgt, to, { mode: 'test' })).toEqual({
      status: 'failed',
      error: 'smtp_error',
    });
  });

  it('is off when mail doesn’t go out', () => {
    expect(createChannelSenders(deps()).email).toBeUndefined();
  });

  it.each(MAIL_LOCALES)(
    'reaches Mailpit in %s, naming the thing, path, place and date',
    async (locale) => {
      const email = createChannelSenders(deps({ mailer: smtp })).email;
      const to = recipient({ locale });
      const res = await email?.send(target('email', to.userId), to, {
        mode: 'immediate',
        item: item(),
      });
      expect(res).toEqual({ status: 'sent' });
      const [msg] = await mailpitWait(to.email as string);
      expect(msg?.Text).toContain('Drill');
      expect(msg?.Text).toContain('Garage › Shelf');
      expect(msg?.Text).toContain('Home');
      expect(msg?.Text).toContain('2026');
      expect(msg?.HTML).toContain(locale === 'ar' ? 'dir="rtl"' : 'dir="ltr"');
      expect(msg?.Text).toContain(`${PUBLIC_URL}/settings/me/notifications`);
    },
  );
});

describe('the push sender', () => {
  async function device(userId: string, path: string): Promise<void> {
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth)
         VALUES ($1, $2, $3, $4)`,
        [
          userId,
          `${service.url}${path}`,
          ecdh.getPublicKey().toString('base64url'),
          randomBytes(16).toString('base64url'),
        ],
      ),
    );
  }

  it('pushes an overdue reminder at high urgency, replacing an earlier one by topic', async () => {
    const bruce = await seedUser(db, 'bruce');
    await device(bruce, '/push/bruce');
    const push = createChannelSenders(deps()).webpush;
    const one = item();
    expect(
      await push?.send(target('webpush', bruce), recipient({ userId: bruce }), {
        mode: 'immediate',
        item: one,
      }),
    ).toEqual({ status: 'sent' });
    expect(service.received[0]?.headers).toMatchObject({
      urgency: 'high',
      topic: pushTopic(one.key),
    });
  });

  it('writes an admin alert push for the reader’s region (#500)', () => {
    const message = {
      mode: 'alert' as const,
      alert: 'reminders_not_scanned' as const,
      details: { lastOkAt: '2031-01-02T10:00:00.000Z' },
    };
    expect(alertPush('en', 'https://kept.example', message).body).toContain('January 2, 2031');
    expect(alertPush('en', 'https://kept.example', message, 'DE').body).toContain('2 January 2031');
  });

  it('pushes an admin alert, and says why when it can’t push', async () => {
    const ibrahim = await seedUser(db, 'ibrahim');
    const push = createChannelSenders(deps()).webpush;
    const alert = {
      mode: 'alert' as const,
      alert: 'failed_jobs_rising' as const,
      details: { failedLastHour: 7 },
    };
    const to = recipient({ userId: ibrahim });
    expect(await push?.send(target('webpush', ibrahim), to, alert)).toEqual({
      status: 'skipped',
      error: 'no_device',
    });
    await device(ibrahim, '/push/admin');
    expect(await push?.send(target('webpush', ibrahim), to, alert)).toEqual({ status: 'sent' });
    const off = createChannelSenders(
      deps({ push: fixedPushSource({ available: false, reason: 'no_https' }) }),
    ).webpush;
    expect(await off?.send(target('webpush', ibrahim), to, { mode: 'test' })).toEqual({
      status: 'skipped',
      error: 'push_unavailable',
    });
  });
});

describe('the webhook sender', () => {
  it('queues one channel-webhook job per reminder, and none for an alert', async () => {
    const queued: WebhookJobData[] = [];
    const hook = createChannelSenders(
      deps({ enqueue: async (_name, data) => void queued.push(data) }),
    ).webhook;
    const to = recipient();
    const tgt = target('webhook', to.userId);
    const [a, b] = [item(), item()];
    expect(await hook?.send(tgt, to, { mode: 'immediate', item: a })).toEqual({ status: 'sent' });
    expect(
      await hook?.send(tgt, to, { mode: 'digest', digestOn: '2026-10-18', items: [a, b] }),
    ).toEqual({
      status: 'sent',
    });
    expect(queued).toEqual([
      { occurrenceId: a.occurrenceId, userId: to.userId, channelId: tgt.id },
      { occurrenceId: a.occurrenceId, userId: to.userId, channelId: tgt.id },
      { occurrenceId: b.occurrenceId, userId: to.userId, channelId: tgt.id },
    ]);
    expect(
      await hook?.send(tgt, to, { mode: 'alert', alert: 'backup_failed', details: {} }),
    ).toMatchObject({ status: 'skipped' });
  });
});

describe('the ntfy and Telegram senders', () => {
  const master = { key: randomBytes(32), keyVersion: 1 };
  const keyring = new Map([[1, master.key]]) as Keyring;

  async function relayChannelOf(userId: string, config: RelayConfig): Promise<ChannelTarget> {
    const id = newId();
    await ownerTx(db, (c) =>
      c.query(
        `INSERT INTO public.notification_channels
           (id, user_id, kind, display_host, config_ciphertext, key_version)
         VALUES ($1, $2, $3, 'x', $4::jsonb, 1)`,
        [id, userId, config.kind, JSON.stringify(sealRelayConfig(master, id, config))],
      ),
    );
    return { id, kind: config.kind, userId };
  }

  it('sends an overdue reminder to ntfy as JSON (urgent, in Arabic), a digest to Telegram, never an alert', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    let status = 200;
    const senders = createChannelSenders(
      deps({
        keyring: () => keyring,
        transport: {
          relayFetch: () =>
            (async (input: string | URL | Request, init?: RequestInit) => {
              calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
              return Response.json({ ok: status === 200 }, { status });
            }) as typeof fetch,
        },
      }),
    );
    const user = await seedUser(db, 'relay');
    const to = recipient({ userId: user, locale: 'ar' });
    const ntfy = await relayChannelOf(user, {
      kind: 'ntfy',
      server: 'https://ntfy.example.org/',
      topic: 'kept',
      token: null,
    });
    const tg = await relayChannelOf(user, {
      kind: 'telegram',
      botToken: `42:${'b'.repeat(35)}`,
      chatId: '42',
    });

    expect(await senders.ntfy?.send(ntfy, to, { mode: 'immediate', item: item() })).toEqual({
      status: 'sent',
    });
    expect(calls[0]?.url).toBe('https://ntfy.example.org/');
    expect(calls[0]?.body).toMatchObject({ topic: 'kept', priority: 4 });
    expect(String(calls[0]?.body.title)).toMatch(/[؀-ۿ]/);
    expect(String(calls[0]?.body.click)).toBe(
      `${PUBLIC_URL}/t/0192f0c3-7c55-7000-8000-000000000002?tab=loans`,
    );

    expect(
      await senders.telegram?.send(tg, to, {
        mode: 'digest',
        digestOn: '2026-10-18',
        items: [item(), item({ kind: 'due' })],
      }),
    ).toEqual({ status: 'sent' });
    expect(calls[1]?.url).toBe(`https://api.telegram.org/bot42:${'b'.repeat(35)}/sendMessage`);
    expect(calls[1]?.body).toMatchObject({ chat_id: '42' });

    // An admin alert (#612): what its push says, in the reader's language.
    expect(
      await senders.telegram?.send(tg, to, { mode: 'alert', alert: 'backup_failed', details: {} }),
    ).toEqual({ status: 'sent' });
    const alert = alertPush('ar', PUBLIC_URL, {
      mode: 'alert',
      alert: 'backup_failed',
      details: {},
    });
    expect(String(calls[2]?.body.text)).toContain(alert.title);

    // A refusal fails the delivery (retried) and marks the channel failing.
    status = 403;
    expect(await senders.ntfy?.send(ntfy, to, { mode: 'test' })).toEqual({
      status: 'failed',
      error: 'http_403',
    });
    const [row] = (
      await ownerTx(db, (c) =>
        c.query<{ failing_since: Date | null }>(
          'SELECT failing_since FROM public.notification_channels WHERE id = $1',
          [ntfy.id],
        ),
      )
    ).rows;
    expect(row?.failing_since).not.toBeNull();
  });
  it('sends Discord and Slack the reminder email’s words; a gone webhook is skipped, a long 429 retried later (#611)', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const answers: Array<() => Response> = [];
    const senders = createChannelSenders(
      deps({
        keyring: () => keyring,
        transport: {
          relayFetch: () =>
            (async (input: string | URL | Request, init?: RequestInit) => {
              calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
              return (answers.shift() ?? (() => new Response(null, { status: 204 })))();
            }) as typeof fetch,
        },
      }),
    );
    const user = await seedUser(db, 'chat');
    const to = recipient({ userId: user, locale: 'de' });
    const discordUrl = `https://discord.com/api/webhooks/42/${'t'.repeat(60)}`;
    const discord = await relayChannelOf(user, { kind: 'discord', url: discordUrl });
    const slack = await relayChannelOf(user, {
      kind: 'slack',
      url: ['https://hooks.slack.com/services', 'T1', 'B2', 'abc'].join('/'),
    });
    const one = item();

    expect(await senders.discord?.send(discord, to, { mode: 'immediate', item: one })).toEqual({
      status: 'sent',
    });
    const mail = messageFor({ kind: 'reminder', to: '', item: factsOf(one) }, 'de', {
      publicUrl: PUBLIC_URL,
    });
    expect(calls[0]?.url).toBe(`${discordUrl}?wait=true`);
    expect(String(calls[0]?.body.content)).toContain(mail.paragraphs[1] as string);
    expect(String(calls[0]?.body.content)).toContain(`${mail.action?.label}: ${one.url}`);

    expect(
      await senders.slack?.send(slack, to, {
        mode: 'digest',
        digestOn: '2026-10-18',
        items: [item(), item({ kind: 'due' })],
      }),
    ).toEqual({ status: 'sent' });
    const digest = messageFor(
      { kind: 'reminder-digest', to: '', day: '2026-10-18', items: [] },
      'de',
      { publicUrl: PUBLIC_URL },
    );
    expect(String(calls[1]?.body.text)).toContain(digest.paragraphs[0] as string);
    expect(
      await senders.slack?.send(slack, to, { mode: 'alert', alert: 'backup_failed', details: {} }),
    ).toEqual({ status: 'sent' });

    answers.push(() => Response.json({ message: 'Unknown Webhook' }, { status: 404 }));
    expect(await senders.discord?.send(discord, to, { mode: 'test' })).toEqual({
      status: 'skipped',
      error: 'webhook_gone',
    });
    // Gone: marked failing, and never called again (D411), until a send gets through.
    const before = calls.length;
    expect(await senders.discord?.send(discord, to, { mode: 'immediate', item: item() })).toEqual({
      status: 'skipped',
      error: 'webhook_gone',
    });
    expect(calls).toHaveLength(before);
    const [marked] = (
      await ownerTx(db, (c) =>
        c.query<{ failing_since: Date | null; gone_at: Date | null; verified_at: Date | null }>(
          `SELECT failing_since, gone_at, verified_at FROM public.notification_channels
            WHERE id = $1`,
          [discord.id],
        ),
      )
    ).rows;
    expect(marked?.failing_since).not.toBeNull();
    expect(marked?.gone_at).not.toBeNull();
    // verified_at still says when it last got through, before the 404.
    expect(marked?.verified_at?.getTime()).toBeLessThan(marked?.gone_at?.getTime() as number);
    await markRelay(db.pools, discord.id, { ok: true });
    expect(await senders.discord?.send(discord, to, { mode: 'immediate', item: item() })).toEqual({
      status: 'sent',
    });
    expect(calls).toHaveLength(before + 1);
    const [cleared] = (
      await ownerTx(db, (c) =>
        c.query<{ gone_at: Date | null; failing_since: Date | null }>(
          'SELECT gone_at, failing_since FROM public.notification_channels WHERE id = $1',
          [discord.id],
        ),
      )
    ).rows;
    expect(cleared).toEqual({ gone_at: null, failing_since: null });
    answers.push(() => new Response(null, { status: 429, headers: { 'retry-after': '60' } }));
    expect(await senders.slack?.send(slack, to, { mode: 'test' })).toEqual({
      status: 'failed',
      error: 'rate_limited',
    });
  });

  it('sends to Apprise through the operator’s server, and only when there is one', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchFor = () =>
      (async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
        return new Response(null, { status: 200 });
      }) as typeof fetch;
    const user = await seedUser(db, 'apprise');
    const to = recipient({ userId: user });
    const ch = await relayChannelOf(user, {
      kind: 'apprise',
      urls: ['discord://a/b', 'tgram://c/d'],
    });

    const none = createChannelSenders(
      deps({ keyring: () => keyring, transport: { relayFetch: fetchFor } }),
    );
    expect(none.apprise).toBeUndefined();

    const senders = createChannelSenders(
      deps({
        keyring: () => keyring,
        appriseUrl: 'http://apprise:8000',
        transport: { relayFetch: fetchFor },
      }),
    );
    expect(await senders.apprise?.send(ch, to, { mode: 'immediate', item: item() })).toEqual({
      status: 'sent',
    });
    expect(calls[0]?.url).toBe('http://apprise:8000/notify/');
    expect(calls[0]?.body).toMatchObject({
      urls: 'discord://a/b,tgram://c/d',
      type: 'warning',
      format: 'text',
    });
    expect(
      await senders.apprise?.send(ch, to, { mode: 'alert', alert: 'backup_failed', details: {} }),
    ).toEqual({ status: 'sent' });
    expect(calls[1]?.body).toMatchObject({ type: 'warning' });
  });

  it('sends an admin alert with no more than its email says, urgent, and marks a refusing channel failing (#612)', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    let status = 200;
    const senders = createChannelSenders(
      deps({
        keyring: () => keyring,
        transport: {
          relayFetch: () =>
            (async (input: string | URL | Request, init?: RequestInit) => {
              calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
              return status === 200
                ? Response.json({ ok: true }, { status })
                : new Response(null, { status });
            }) as typeof fetch,
        },
      }),
    );
    const user = await seedUser(db, 'alert-relay');
    const to = recipient({ userId: user, locale: 'en', email: null });
    const message = {
      mode: 'alert' as const,
      alert: 'failed_jobs_rising' as const,
      details: { failedLastHour: 7, byQueue: { 'reminder-deliver': 7 } },
    };
    const mail = messageFor(
      { kind: 'admin-alert', to: '', alert: message.alert, details: message.details },
      'en',
      { publicUrl: PUBLIC_URL },
    );
    const emailText = [mail.subject, ...mail.paragraphs, mail.action?.label, mail.action?.url];

    const ntfy = await relayChannelOf(user, {
      kind: 'ntfy',
      server: 'https://ntfy.example.org/',
      topic: 'kept-admin',
      token: null,
    });
    expect(await senders.ntfy?.send(ntfy, to, message)).toEqual({ status: 'sent' });
    // ntfy: the push's words (the mail's subject and first line), urgent, linking where the mail does.
    expect(calls[0]?.body).toMatchObject({
      topic: 'kept-admin',
      title: mail.subject,
      message: mail.paragraphs[0],
      click: mail.action?.url,
      priority: 4,
    });

    const discord = await relayChannelOf(user, {
      kind: 'discord',
      url: `https://discord.com/api/webhooks/42/${'t'.repeat(60)}`,
    });
    expect(await senders.discord?.send(discord, to, message)).toEqual({ status: 'sent' });
    const content = String(calls[1]?.body.content);
    expect(content).toContain(mail.paragraphs[0] as string);
    // Nothing beyond the email: every line of the message is a line of the mail, no footnote.
    for (const line of content.split('\n')) {
      const plain = line.replace(/\*\*/g, '').replace(/\\/g, '');
      expect(emailText.some((t) => t && plain.includes(t.slice(0, 20)))).toBe(true);
    }
    if (mail.footnote) expect(content).not.toContain(mail.footnote.slice(0, 30));
    expect(content).not.toContain('reminder-deliver');

    // A refusal fails the send and marks the channel "Failing since", as for reminders.
    status = 500;
    expect(await senders.ntfy?.send(ntfy, to, message)).toEqual({
      status: 'failed',
      error: 'http_500',
    });
    const [row] = (
      await ownerTx(db, (c) =>
        c.query<{ failing_since: Date | null }>(
          'SELECT failing_since FROM public.notification_channels WHERE id = $1',
          [ntfy.id],
        ),
      )
    ).rows;
    expect(row?.failing_since).not.toBeNull();
  });

  it('keeps tenant data out of an admin alert in a shared room: no account name, spend or raw error (#612, D413)', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const senders = createChannelSenders(
      deps({
        keyring: () => keyring,
        transport: {
          relayFetch: () =>
            (async (_input: string | URL | Request, init?: RequestInit) => {
              calls.push(JSON.parse(String(init?.body)));
              return Response.json({ ok: true });
            }) as typeof fetch,
        },
      }),
    );
    const user = await seedUser(db, 'alert-tenant');
    const ntfy = await relayChannelOf(user, {
      kind: 'ntfy',
      server: 'https://ntfy.example.org/',
      topic: 'kept-admin',
      token: null,
    });
    const discord = await relayChannelOf(user, {
      kind: 'discord',
      url: `https://discord.com/api/webhooks/42/${'t'.repeat(60)}`,
    });
    const cap = (alert: 'ai_instance_cap_warning' | 'ai_instance_cap_reached') => ({
      mode: 'alert' as const,
      alert,
      details: {
        scope: 'instance_account',
        target: 'Talia',
        unit: 'money',
        used: '173.29',
        limit: '250',
        currency: 'USD',
        pausedUntil: '2031-02-01T00:00:00.000Z',
      },
    });
    const failed = {
      mode: 'alert' as const,
      alert: 'backup_failed' as const,
      details: { error: 'lstat /data/files/receipt-0042.pdf: no such file', lastOk: null },
    };
    for (const locale of MAIL_LOCALES) {
      const to = recipient({ userId: user, locale, email: null });
      for (const message of [
        cap('ai_instance_cap_warning'),
        cap('ai_instance_cap_reached'),
        failed,
        { ...failed, alert: 'backup_verify_failed' as const },
      ]) {
        // The email still names the account and its spend; the rooms don't.
        const mail = messageFor(
          { kind: 'admin-alert', to: '', alert: message.alert, details: message.details },
          locale,
          { publicUrl: PUBLIC_URL },
        );
        expect([mail.subject, ...mail.paragraphs].join(' ')).toMatch(/Talia|receipt-0042/);
        calls.length = 0;
        expect(await senders.ntfy?.send(ntfy, to, message)).toEqual({ status: 'sent' });
        expect(await senders.discord?.send(discord, to, message)).toEqual({ status: 'sent' });
        const [pushed, posted] = calls;
        expect(String(pushed?.title)).not.toBe('');
        expect(String(pushed?.message)).not.toBe('');
        expect(String(posted?.content)).not.toBe('');
        for (const text of [JSON.stringify(pushed), JSON.stringify(posted)]) {
          expect(text, `${locale} ${message.alert}`).not.toMatch(
            /Talia|receipt-0042|173|250|lstat/,
          );
        }
        // A push to the admin's device says no more (it reaches a lock screen).
        const push = alertPush(locale, PUBLIC_URL, message);
        expect(JSON.stringify(push)).not.toMatch(/Talia|receipt-0042|173|250|lstat/);
      }
    }
  });
});
