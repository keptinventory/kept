import { describe, expect, it } from 'vitest';
import type { Message } from '../mail/message-kit.js';
import { mailLocale, messageFor } from '../mail/messages.js';
import { PrivateAddressError } from '../net/ssrf.js';
import { CHAT_HOSTS, chatWebhookUrl, DISCORD_MAX, discordPayload, slackPayload } from './chat.js';
import { type RelayFetch, relayConfigFrom, relayDisplayHost, sendRelay } from './relay.js';

// A reminder straight to a Discord or Slack incoming webhook (#611): only the official hosts'
// webhook URLs, the reminder email's own words, user-written text that can't mention anyone or
// carry a link of its own, and a 429 waited out once when the wait is short.

const PUBLIC_URL = 'https://kept.example.org';
const DISCORD = 'https://discord.com/api/webhooks/123456789012345678/AbC-dEf_123';
// Built from parts: a whole Slack webhook URL in the source trips secret scanning.
const SLACK = ['https://hooks.slack.com/services', 'T00000000', 'B00000000', 'X'.repeat(24)].join(
  '/',
);

const reminder = (name: string, path: string | null = 'Garage › Shelf'): Message =>
  messageFor(
    {
      kind: 'reminder',
      to: '',
      item: {
        sourceType: 'loan',
        kind: 'overdue',
        title: null,
        documentKind: null,
        subject: { type: 'thing', name, path },
        locationName: 'Home',
        dueOn: '2026-10-17',
        dueValue: null,
        unit: null,
        link: '/t/0192f0c3-7c55-7000-8000-000000000002?tab=loans',
        meter: null,
      },
    },
    mailLocale('en'),
    { publicUrl: PUBLIC_URL },
  );

describe('chatWebhookUrl', () => {
  it("takes Discord's webhook URL, with or without an API version, and Slack's", () => {
    expect(chatWebhookUrl('discord', DISCORD)).toBe(DISCORD);
    expect(chatWebhookUrl('discord', ` ${DISCORD}/ `)).toBe(DISCORD);
    expect(chatWebhookUrl('discord', DISCORD.replace('/api/', '/api/v10/'))).toBe(
      DISCORD.replace('/api/', '/api/v10/'),
    );
    expect(chatWebhookUrl('slack', SLACK)).toBe(SLACK);
  });

  it('refuses a URL that is only the webhook once a parser has rewritten it', () => {
    // Each of these parses to the real webhook; only the URL exactly as Discord or Slack
    // writes it (a trailing slash aside) is taken.
    const host = (h: string) => DISCORD.replace('discord.com', h);
    const bad = [
      host('discord.com:443'),
      host('@discord.com'),
      host(':@discord.com'),
      host('DISCORD.com'),
      host('ｄiscord.com'),
      host('discord。com'),
      `${DISCORD}?`,
      `${DISCORD}#`,
      DISCORD.replace('/webhooks/', '/x/%2E%2E/webhooks/'),
      DISCORD.replace('/webhooks/', '/x/%2e%2e/webhooks/'),
      DISCORD.replace('https://discord.com/api/', 'https:\\\\discord.com\\api\\'),
      DISCORD.replace('/api/', '/ap\ti/'),
      DISCORD.replace('/webhooks/', '/web\nhooks/'),
      DISCORD.replace('https:', 'HTTPS:'),
    ];
    for (const url of bad) {
      expect(() => chatWebhookUrl('discord', url), JSON.stringify(url)).toThrow(
        expect.objectContaining({ status: 400 }),
      );
    }
    expect(() =>
      chatWebhookUrl('slack', SLACK.replace('hooks.slack.com', 'hooks.slack.com:443')),
    ).toThrow(expect.objectContaining({ status: 400 }));
  });

  it('refuses another host, a private address, http, a port, credentials, a query and another path', () => {
    const bad: Array<['discord' | 'slack', string]> = [
      ['discord', DISCORD.replace('discord.com', 'evil.example.org')],
      ['discord', DISCORD.replace('discord.com', 'discord.com.evil.example.org')],
      ['discord', DISCORD.replace('discord.com', '127.0.0.1')],
      ['discord', DISCORD.replace('discord.com', '[::1]')],
      ['discord', DISCORD.replace('https:', 'http:')],
      ['discord', DISCORD.replace('discord.com', 'discord.com:8443')],
      ['discord', DISCORD.replace('https://', 'https://u:p@')],
      ['discord', `${DISCORD}?thread_id=1`],
      ['discord', `${DISCORD}#x`],
      ['discord', 'https://discord.com/api/users/@me'],
      ['discord', 'https://discord.com/api/webhooks/123/tok/../../users'],
      ['discord', SLACK],
      ['slack', SLACK.replace('hooks.slack.com', '10.0.0.5')],
      ['slack', SLACK.replace('https:', 'http:')],
      ['slack', 'https://hooks.slack.com/triggers/T0/B0/X'],
      ['slack', 'https://slack.com/api/chat.postMessage'],
      ['slack', DISCORD],
      ['slack', 'not a url'],
    ];
    for (const [kind, url] of bad) {
      expect(() => chatWebhookUrl(kind, url), `${kind} ${url}`).toThrow(
        expect.objectContaining({ status: 400, hint: expect.stringMatching(/^url:/) }),
      );
    }
  });

  it('shows only the fixed host, never the URL', () => {
    const discord = relayConfigFrom({ kind: 'discord', url: DISCORD });
    expect(discord).toEqual({ kind: 'discord', url: DISCORD });
    expect(relayDisplayHost(discord)).toBe(CHAT_HOSTS.discord);
    expect(relayDisplayHost(relayConfigFrom({ kind: 'slack', url: SLACK }))).toBe(
      'hooks.slack.com',
    );
  });
});

describe('the Discord message', () => {
  it("carries the reminder email's words, its link, no mentions and no link previews", () => {
    const mail = reminder('Drill');
    const p = discordPayload(mail, PUBLIC_URL);
    expect(p.allowed_mentions).toEqual({ parse: [] });
    expect(p.flags).toBe(1 << 2);
    for (const line of mail.paragraphs) expect(p.content).toContain(line);
    expect(p.content).toContain(
      `${mail.action?.label}: ${PUBLIC_URL}/t/0192f0c3-7c55-7000-8000-000000000002?tab=loans`,
    );
    // The first paragraph repeats the subject: it isn't written twice.
    expect(p.content.split(mail.subject)).toHaveLength(2);
  });

  it('escapes what a person wrote: no markdown, no masked link, no mention, no heading', () => {
    const p = discordPayload(
      reminder('**Drill** [click](https://evil.example) <@123> @everyone ||x|| `y`', '# Shelf'),
      PUBLIC_URL,
    );
    expect(p.content).toContain('\\*\\*Drill\\*\\*');
    expect(p.content).toContain('\\[click\\](https://evil.example)');
    expect(p.content).not.toContain('[click](');
    expect(p.content).toContain('\\<@123\\>');
    expect(p.content).not.toMatch(/@everyone/);
    expect(p.content).toContain('@\u2060everyone');
    expect(p.content).toContain('\\|\\|x\\|\\|');
    expect(p.content).toContain('\\`y\\`');
  });

  it('leaves an @ inside a URL a person typed as it is, and quiets the mention beside it', () => {
    const p = discordPayload(reminder('see https://evil.example/@here and @here'), PUBLIC_URL);
    expect(p.content).toContain('https://evil.example/@here');
    expect(p.content).not.toContain('https://evil.example/@\u2060here');
    expect(p.content).toContain('and @\u2060here');
    const s = slackPayload(reminder('https://x.example/@channel @channel'), PUBLIC_URL);
    expect(s.text).toContain('https://x.example/@channel @\u2060channel');
  });

  it("quiets a mention in a URL's user or host part, and leaves one after the host", () => {
    const p = discordPayload(
      reminder('https://a@everyone https://@here.example/x https://x.example/?q=@everyone#@here'),
      PUBLIC_URL,
    );
    expect(p.content).not.toMatch(/https:\/\/a@everyone/);
    expect(p.content).toContain('https://a@\u2060everyone');
    expect(p.content).toContain('https://@\u2060here.example/x');
    expect(p.content).toContain('https://x.example/?q=@everyone#@here');
    const s = slackPayload(reminder('https://user:pw@channel/@channel'), PUBLIC_URL);
    expect(s.text).toContain('https://user:pw@\u2060channel/@channel');
  });

  it("can't open a heading, a list or a numbered list at a line's start", () => {
    const mail: Message = {
      subject: 'Kept',
      paragraphs: ['# Big', '- item', '1. one', '  -# small'],
      action: { label: 'Open Kept', url: `${PUBLIC_URL}/` },
    };
    const lines = discordPayload(mail, PUBLIC_URL).content.split('\n');
    expect(lines.slice(1, 5)).toEqual(['\\# Big', '\\- item', '1\\. one', '  \\-# small']);
  });

  it('keeps within 2,000 characters, the link last', () => {
    const items = Array.from({ length: 80 }, (_, i) => ({
      sourceType: 'loan' as const,
      kind: 'due' as const,
      title: null,
      documentKind: null,
      subject: { type: 'thing' as const, name: `Thing number ${i}`, path: 'Garage' },
      locationName: 'Home',
      dueOn: '2026-10-17',
      dueValue: null,
      unit: null,
      link: `/t/0192f0c3-7c55-7000-8000-0000000000${String(i).padStart(2, '0')}`,
      meter: null,
    }));
    const digest = messageFor({ kind: 'reminder-digest', to: '', day: '2026-10-17', items }, 'en', {
      publicUrl: PUBLIC_URL,
    });
    const p = discordPayload(digest, PUBLIC_URL);
    expect(p.content.length).toBeLessThanOrEqual(DISCORD_MAX);
    expect(p.content).toContain('…');
    expect(p.content.endsWith(`${digest.action?.label}: ${PUBLIC_URL}/`)).toBe(true);
  });
});

describe('the Slack message', () => {
  it("carries the reminder email's words with a link Kept made, and escapes &, < and >", () => {
    const mail = reminder('Tom & Jerry <https://evil.example|click> <!here> @channel');
    const p = slackPayload(mail, PUBLIC_URL);
    expect(p.text).toContain('Tom &amp; Jerry &lt;https://evil.example|click&gt; &lt;!here&gt;');
    expect(p.text).not.toContain('<!here>');
    expect(p.text).not.toContain('<https://evil.example');
    expect(p.text).toContain('@\u2060channel');
    expect(p.text).toContain(
      `<${PUBLIC_URL}/t/0192f0c3-7c55-7000-8000-000000000002?tab=loans|${mail.action?.label}>`,
    );
    // No previews of Kept's pages in the channel.
    expect(p).toMatchObject({ unfurl_links: false, unfurl_media: false });
  });

  it("escapes & in Kept's own link, so Slack reads the link Kept wrote", () => {
    const p = slackPayload(
      {
        subject: 'Kept',
        paragraphs: ['Due'],
        action: { label: 'Open in Kept', url: `${PUBLIC_URL}/x?a=1&b=2|<y>` },
      },
      PUBLIC_URL,
    );
    expect(p.text.endsWith(`<${PUBLIC_URL}/x?a=1&amp;b=2%7C%3Cy%3E|Open in Kept>`)).toBe(true);
  });
});

describe('sending to Discord and Slack', () => {
  type Call = { url: string; body: Record<string, unknown> };
  const stub = (answers: Array<() => Response>, calls: Call[], allowed: boolean[] = []) =>
    ((allowPrivate: boolean) => {
      allowed.push(allowPrivate);
      return (async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
        const next = answers.shift();
        if (!next) throw new Error('no answer left');
        return next();
      }) as typeof fetch;
    }) as RelayFetch;
  const mail = reminder('Drill');
  const text = { title: 'x', body: 'y', url: PUBLIC_URL, urgent: false };

  it('posts to the webhook, Discord waiting for its answer, never to a private address', async () => {
    const calls: Call[] = [];
    const allowed: boolean[] = [];
    const fetchFor = stub(
      [() => new Response('{}', { status: 200 }), () => new Response('ok', { status: 200 })],
      calls,
      allowed,
    );
    const opts = { allowPrivate: true, fetchFor, mail };
    expect(await sendRelay({ kind: 'discord', url: DISCORD }, text, opts)).toEqual({
      ok: true,
      status: 200,
    });
    expect(await sendRelay({ kind: 'slack', url: SLACK }, text, opts)).toEqual({
      ok: true,
      status: 200,
    });
    expect(calls.map((c) => c.url)).toEqual([`${DISCORD}?wait=true`, SLACK]);
    expect(calls[0]?.body).toMatchObject({ allowed_mentions: { parse: [] } });
    expect(calls[1]?.body).toEqual({
      text: expect.stringContaining('Drill'),
      unfurl_links: false,
      unfurl_media: false,
    });
    // The hosts are fixed: the instance's private-address setting never applies.
    expect(allowed).toEqual([false, false]);
  });

  it("waits out a short 429 once (Discord's retry_after, Slack's Retry-After), and fails a long one", async () => {
    const calls: Call[] = [];
    const slept: number[] = [];
    const sleep = async (ms: number) => void slept.push(ms);
    const fetchFor = stub(
      [
        () => Response.json({ retry_after: 0.25, global: false }, { status: 429 }),
        () => new Response(null, { status: 204 }),
        () => new Response('rate_limited', { status: 429, headers: { 'retry-after': '1' } }),
        () => new Response('ok', { status: 200 }),
        () => new Response('rate_limited', { status: 429, headers: { 'retry-after': '30' } }),
        () => Response.json({ retry_after: 0.1 }, { status: 429 }),
        () => Response.json({ retry_after: 0.1 }, { status: 429 }),
      ],
      calls,
    );
    const opts = { allowPrivate: false, fetchFor, mail, sleep };
    expect(await sendRelay({ kind: 'discord', url: DISCORD }, text, opts)).toEqual({
      ok: true,
      status: 204,
    });
    expect(await sendRelay({ kind: 'slack', url: SLACK }, text, opts)).toEqual({
      ok: true,
      status: 200,
    });
    expect(slept).toEqual([250, 1000]);
    // Too long to wait here: the delivery fails and its job retries it later.
    expect(await sendRelay({ kind: 'slack', url: SLACK }, text, opts)).toEqual({
      ok: false,
      status: 429,
      error: 'rate_limited',
    });
    // Only one wait a send.
    expect(await sendRelay({ kind: 'discord', url: DISCORD }, text, opts)).toEqual({
      ok: false,
      status: 429,
      error: 'rate_limited',
    });
    expect(slept).toEqual([250, 1000, 100]);
  });

  it("lets go of a 429's answer it doesn't read, whether it waits or gives up", async () => {
    const cancelled: number[] = [];
    const answer = (n: number, wait: string) => () =>
      new Response(
        new ReadableStream({
          pull: (c) => c.enqueue(new TextEncoder().encode('x'.repeat(1024))),
          cancel: () => void cancelled.push(n),
        }),
        { status: 429, headers: { 'retry-after': wait } },
      );
    const fetchFor = stub(
      [answer(1, '1'), () => new Response('ok', { status: 200 }), answer(2, '60')],
      [],
    );
    const opts = { allowPrivate: false, fetchFor, mail, sleep: async () => {} };
    expect((await sendRelay({ kind: 'slack', url: SLACK }, text, opts)).ok).toBe(true);
    expect(await sendRelay({ kind: 'slack', url: SLACK }, text, opts)).toMatchObject({
      error: 'rate_limited',
    });
    expect(cancelled).toEqual([1, 2]);
  });

  it('reads at most a few KB of a 429 answer', async () => {
    const huge = `{"retry_after": 0.1, "pad": "${'x'.repeat(200_000)}"}`;
    const fetchFor = stub([() => new Response(huge, { status: 429 })], []);
    const res = await sendRelay({ kind: 'discord', url: DISCORD }, text, {
      allowPrivate: false,
      fetchFor,
      mail,
      sleep: async () => {},
    });
    expect(res).toEqual({ ok: false, status: 429, error: 'rate_limited' });
  });

  it('says a deleted webhook is gone, and other refusals by status, never with the URL', async () => {
    const fetchFor = stub(
      [
        () => Response.json({ message: 'Unknown Webhook', code: 10015 }, { status: 404 }),
        () => new Response('invalid_payload', { status: 400 }),
        () => {
          throw new TypeError('fetch failed', { cause: new PrivateAddressError('10.0.0.5') });
        },
      ],
      [],
    );
    const opts = { allowPrivate: false, fetchFor, mail };
    const gone = await sendRelay({ kind: 'discord', url: DISCORD }, text, opts);
    expect(gone).toEqual({ ok: false, status: 404, error: 'webhook_gone' });
    const bad = await sendRelay({ kind: 'slack', url: SLACK }, text, opts);
    expect(bad).toEqual({ ok: false, status: 400, error: 'slack_400' });
    const priv = await sendRelay({ kind: 'slack', url: SLACK }, text, opts);
    expect(priv).toEqual({ ok: false, error: 'private_address' });
    for (const r of [gone, bad, priv]) {
      expect(JSON.stringify(r)).not.toContain('AbC-dEf_123');
      expect(JSON.stringify(r)).not.toContain('XXXXXXXX');
    }
  });

  it('refuses a stored URL that is no longer an official webhook URL, without sending', async () => {
    const calls: Call[] = [];
    const fetchFor = stub([], calls);
    const res = await sendRelay({ kind: 'discord', url: 'https://evil.example.org/x' }, text, {
      allowPrivate: true,
      fetchFor,
      mail,
    });
    expect(res).toEqual({ ok: false, error: 'bad_url' });
    expect(calls).toHaveLength(0);
  });
});
