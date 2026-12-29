import type { ChatChannelKind } from '@kept/shared';
import { invalid } from '../http/errors.js';
import type { Message } from '../mail/message-kit.js';

// A reminder straight to a Discord or Slack incoming webhook (1.14.15, #611): the URLs these
// channels may have, and the message each posts. Sending is relay.ts's (sendRelay), with the
// other personal channels.
//
// - Only the official hosts' webhook URLs, read from their docs on 2026-12-09:
//   Discord's Execute Webhook is `POST /webhooks/{webhook.id}/{webhook.token}` under the base URL
//   `https://discord.com/api`, optionally versioned (`/api/v{n}`); Slack's incoming webhook is
//   `https://hooks.slack.com/services/T…/B…/…`. The host is pinned, https only, no port, user
//   name, query or fragment, so a channel can never reach anything else (like Telegram's fixed
//   host). The URL is taken only exactly as written that way (a trailing slash aside): nothing a
//   parser would quietly rewrite (`:443`, an empty `@`, `?` or `#`, `%2E` segments, backslashes,
//   tabs, capitals, full-width letters or an ideographic dot in the host). The token's alphabet
//   ([A-Za-z0-9_-]) is inferred from real URLs, not documented.
// - The words are the reminder email's (mail/messages-notify.ts through messageFor), not a
//   push's: the subject (unless the first paragraph repeats it), the paragraphs, and the
//   action's link. The footnote and the mail's "sent by" lines stay in the mail.
// - What a person wrote (a thing's name, a place, a title) is inside those words, so the whole
//   text is neutralised, except links to this Kept itself. It can't mention anyone or hide a link
//   behind other words; a web address written in a name still shows as one (both services link
//   a bare URL), as it does in the email:
//   - Discord: markdown characters are backslash-escaped (no bold, masked link, spoiler, code,
//     mention or emoji syntax), a line can't open a heading, list or quote, and
//     `allowed_mentions: {parse: []}` (Discord's documented way to stop every mention) is sent
//     besides. `flags: SUPPRESS_EMBEDS` (1 << 2): no link previews. `content` holds 2,000
//     characters at most (Discord's limit).
//   - Slack: `&`, `<` and `>` become `&amp;`, `&lt;` and `&gt;` (Slack's documented escaping),
//     so no `<!here>`, `<@U…>` or `<url|text>` can be written; the one `<url|label>` is Kept's
//     own, its `&` escaped too. `unfurl_links` and `unfurl_media` false: no previews (chat
//     postMessage's fields; harmless if a webhook ignores them). 4,000 characters at most (Kept's
//     own cap; Slack documents none for webhooks).
//   - On both, `@everyone`, `@here` and `@channel` written as words get a word joiner after the
//     `@`, so they read the same and notify nobody.

/** One member per kind, so a check of `kind` narrows the relay configs. */
export type ChatConfig = { kind: 'discord'; url: string } | { kind: 'slack'; url: string };

/** The one host each kind may post to. */
export const CHAT_HOSTS: Record<ChatChannelKind, string> = {
  discord: 'discord.com',
  slack: 'hooks.slack.com',
};

const PATHS: Record<ChatChannelKind, RegExp> = {
  discord: /^\/api(?:\/v\d{1,3})?\/webhooks\/\d{1,20}\/[A-Za-z0-9_-]{1,200}$/,
  slack: /^\/services\/[A-Za-z0-9]{1,40}\/[A-Za-z0-9]{1,40}\/[A-Za-z0-9]{1,100}$/,
};

const EXAMPLES: Record<ChatChannelKind, string> = {
  discord: 'url: a Discord webhook URL, like https://discord.com/api/webhooks/….',
  slack: 'url: a Slack incoming webhook URL, like https://hooks.slack.com/services/….',
};

/** A Discord or Slack webhook URL as typed, checked and written the one way; throws a 400. */
export function chatWebhookUrl(kind: ChatChannelKind, raw: string): string {
  const typed = raw.trim();
  if (typed.length === 0 || typed.length > 500) throw invalid(EXAMPLES[kind]);
  let url: URL;
  try {
    url = new URL(typed);
  } catch {
    throw invalid(EXAMPLES[kind]);
  }
  const path = url.pathname.replace(/\/$/, '');
  const canonical = `https://${CHAT_HOSTS[kind]}${path}`;
  // Exactly as typed: a URL a parser had to rewrite into this one is refused, not repaired.
  if (
    (typed !== canonical && typed !== `${canonical}/`) ||
    url.hostname !== CHAT_HOSTS[kind] ||
    !PATHS[kind].test(path)
  ) {
    throw invalid(EXAMPLES[kind]);
  }
  return canonical;
}

/** Discord's `content` limit. */
export const DISCORD_MAX = 2000;
/** Kept's own cap on a Slack message. */
export const SLACK_MAX = 4000;
/** Discord's SUPPRESS_EMBEDS message flag. */
const SUPPRESS_EMBEDS = 1 << 2;

const WORD_JOINER = '\u2060';
const MENTION_WORDS = /@(everyone|here|channel)/gi;
const quiet = (s: string) => s.replace(MENTION_WORDS, `@${WORD_JOINER}$1`);
/** An http(s) address split at the end of its authority (user, password, host and port). */
const URL_PARTS = /^(https?:\/\/[^/?#]*)(.*)$/i;
/**
 * `@everyone`, `@here` and `@channel` broken with a word joiner. A word that parses as an
 * http(s) address keeps an `@` in its path, query or fragment, so the link still works; one in
 * its user or host part (`https://a@everyone`) is broken like any other.
 */
const quietMentions = (s: string) =>
  s
    .split(/(\s+)/)
    .map((word) => {
      const parts = URL.canParse(word) ? URL_PARTS.exec(word) : null;
      return parts ? quiet(parts[1] ?? '') + (parts[2] ?? '') : quiet(word);
    })
    .join('');

/** A link to this Kept, as messageFor wrote it: left as it is so it stays a link. */
function ownLink(token: string, publicUrl: string): boolean {
  const origin = new URL(publicUrl).origin;
  return (token === origin || token.startsWith(`${origin}/`)) && !/[\\[\]()<>*~`|"']/.test(token);
}

const DISCORD_MARKS = /[\\*_~`|<>[\]]/g;

/** One line of Discord text, every mark escaped but in links to this Kept. */
function discordLine(line: string, publicUrl: string): string {
  const escaped = line
    .split(/(\s+)/)
    .map((part) =>
      part.trim() === '' || ownLink(part, publicUrl) ? part : part.replace(DISCORD_MARKS, '\\$&'),
    )
    .join('');
  // A line can't open a heading (`#`, `-#`), a list (`-`, `1.`) or a quote (`>`, escaped above).
  return quietMentions(
    escaped.replace(/^(\s*)([#-])/, '$1\\$2').replace(/^(\s*)(\d+)\./, '$1$2\\.'),
  );
}

function slackText(text: string): string {
  return quietMentions(text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
}

/** The message's lines: the subject unless the first paragraph repeats it, then the paragraphs. */
function linesOf(m: Message): { title: string | null; lines: string[] } {
  const repeats = (m.paragraphs[0] ?? '').startsWith(m.subject);
  return { title: repeats ? null : m.subject, lines: m.paragraphs.flatMap((p) => p.split('\n')) };
}

/** `head` lines, then `tail`, within `max` characters: whole lines while they fit, then `…`. */
function fit(head: string[], tail: string, max: number): string {
  const room = max - tail.length - 2;
  const kept: string[] = [];
  let used = 0;
  for (const line of head) {
    if (used + line.length + 1 > room) {
      if (kept.length === 0) {
        let cut = line.slice(0, Math.max(0, room - 1));
        if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
        kept.push(`${cut}…`);
      } else {
        kept.push('…');
      }
      break;
    }
    kept.push(line);
    used += line.length + 1;
  }
  return [...kept, tail].filter((l) => l !== '').join('\n');
}

/** A link written by Kept: angle brackets and pipes can't end it early. */
const safeUrl = (url: string) =>
  url.replace(/[<>| ]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export type DiscordPayload = {
  content: string;
  allowed_mentions: { parse: [] };
  flags: number;
};

export function discordPayload(m: Message, publicUrl: string): DiscordPayload {
  const { title, lines } = linesOf(m);
  const head = [
    ...(title ? [`**${discordLine(title, publicUrl)}**`] : []),
    ...lines.map((l) => discordLine(l, publicUrl)),
  ];
  const tail = m.action
    ? `${discordLine(m.action.label, publicUrl)}: ${safeUrl(m.action.url)}`
    : '';
  return {
    content: fit(head, tail, DISCORD_MAX),
    allowed_mentions: { parse: [] },
    flags: SUPPRESS_EMBEDS,
  };
}

export type SlackPayload = { text: string; unfurl_links: false; unfurl_media: false };

export function slackPayload(m: Message, _publicUrl: string): SlackPayload {
  const { title, lines } = linesOf(m);
  const head = [...(title ? [slackText(title)] : []), ...lines.map(slackText)];
  // Slack reads `&amp;` back as `&` inside a link too.
  const link = (url: string) => safeUrl(url).replace(/&/g, '&amp;');
  const tail = m.action ? `<${link(m.action.url)}|${slackText(m.action.label)}>` : '';
  return { text: fit(head, tail, SLACK_MAX), unfurl_links: false, unfurl_media: false };
}
