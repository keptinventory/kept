import { regionTags } from '@kept/shared';
import type { AiCapFacts, MailBody, MailKind } from './mailer.js';

// The shapes and helpers every language's mail table shares (messages.ts and messages-<locale>.ts).

export type Message = {
  subject: string;
  /** The body, one paragraph each. */
  paragraphs: string[];
  /** The one thing to do, as a button (and its address, spelled out, in the text part). */
  action?: { label: string; url: string };
  /** Small print under the action: why you got this, what to do if it wasn't you. */
  footnote?: string;
};

/** The parts every mail shares. */
export type Chrome = {
  dir: 'ltr' | 'rtl';
  /** Above a link spelled out, for when the button doesn't work. */
  linkFallback: string;
  /** The last line: which Kept sent it. */
  sentBy: (host: string) => string;
  /** The line under it: what Kept is, and where the project lives (`site`). */
  about: (site: string) => string;
};

export type MessageContext = {
  /** KEPT_PUBLIC_URL: the pages a mail points at (never a token; those come in the mail). */
  publicUrl: string;
  /** The recipient's region for dates and numbers (#500); none: the language's usual one. */
  region?: string | null | undefined;
};

export type Of<K extends MailKind> = Extract<MailBody, { kind: K }>;
export type Table = { [K in MailKind]: (mail: Of<K>, ctx: MessageContext) => Message };

/** Step 4's kinds, whose languages live together in messages-notify.ts. */
export type NotifyMailKind =
  | 'reminder'
  | 'reminder-digest'
  | 'membership-ended'
  | 'channel-test'
  | 'channel-failing'
  | 'ai-summary';
export type NotifyTable = Pick<Table, NotifyMailKind>;
/** Step 6's D180 configuration notices, whose languages live together in messages-transparency.ts. */
export type TransparencyMailKind = 'oidc-changed' | 'smtp-changed' | 'ai-provider-changed';
export type TransparencyTable = Pick<Table, TransparencyMailKind>;
/** What each language's own table holds: every kind but step 4's and step 6's notices. */
export type CoreTable = Omit<Table, NotifyMailKind | TransparencyMailKind>;

export const page = (ctx: MessageContext, path: string) => new URL(path, ctx.publicUrl).toString();

/** The language and region the message being built is written in: set by `messageFor` around
 * each (synchronous) build, so `day` writes the reader's way without every table passing it. */
let writing: { tag: string; region: string | null | undefined } = { tag: 'en', region: null };

/**
 * Runs `build` writing in `tag` for `region` (#500). `writing` is module-level state, restored
 * when `build` returns: every renderer must stay synchronous (no await inside a mail table), or
 * a mail built meanwhile would write another reader's dates.
 */
export function writingIn<T>(tag: string, region: string | null | undefined, build: () => T): T {
  const was = writing;
  writing = { tag, region };
  try {
    return build();
  } finally {
    writing = was;
  }
}

/**
 * A day from an ISO string or a Date, written out in the message's language for the reader's
 * region (#500: "February 1, 2031", "1 February 2031" for Germany), as a UTC calendar day; '' for
 * anything else.
 */
export function day(value: unknown): string {
  const d = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return mailDay(writing.tag, d.toISOString(), 'UTC', writing.region);
}
export const num = (value: unknown) =>
  typeof value === 'number' ? value : Number(value ?? 0) || 0;

/** A `disk_space_low` alert's figures (step 8 T10): how full, in whole percent, and the free
 * space in gigabytes with one decimal, `comma` for the languages that write `1,5`. */
export function diskFacts(details: Record<string, unknown>, comma = false) {
  const percent = Math.round(num(details.usedRatio) * 100);
  const gb = (num(details.freeBytes) / 1e9).toFixed(1);
  return { percent, gb: comma ? gb.replace('.', ',') : gb, backup: details.volume === 'backup' };
}

// ---------------------------------------------------------------------------------------------
// AI caps (D206): the pieces each language's `ai-cap` mail and AI admin alerts share.
// ---------------------------------------------------------------------------------------------

/** Where a cap is managed: the admin's AI page for the instance's caps, else AI settings. */
export const aiPage = (ctx: MessageContext, scope: AiCapFacts['scope']) =>
  page(ctx, scope === 'instance' || scope === 'instance_account' ? '/admin/ai' : '/settings/ai');

/** The cap facts an AI admin alert carries in its payload, or null. */
export function capFactsOf(details: Record<string, unknown>): AiCapFacts | null {
  const d = details as Partial<AiCapFacts>;
  if (typeof d.scope !== 'string' || typeof d.used !== 'string' || typeof d.limit !== 'string')
    return null;
  return {
    scope: d.scope,
    target: typeof d.target === 'string' ? d.target : '',
    unit: d.unit === 'money' ? 'money' : 'tokens',
    used: d.used,
    limit: d.limit,
    currency: typeof d.currency === 'string' ? d.currency : null,
    pausedUntil: typeof d.pausedUntil === 'string' ? d.pausedUntil : null,
  };
}

/**
 * The Intl tags a mail in `tag` writes its dates and numbers in, for the recipient's `region`
 * (#500; none: the language's usual one). Arabic mail keeps Western digits.
 */
const mailTags = (tag: string, region: string | null | undefined) =>
  regionTags(tag, region, 'western');

/** A token count grouped for a language and region (Arabic mail keeps Western digits). */
export const tokens = (tag: string, value: string, region?: string | null) =>
  new Intl.NumberFormat(tag === 'ar' && !region ? 'en' : mailTags(tag, region).numbers).format(
    Number(value) || 0,
  );

/** "November 14, 2026" in `tag`, written for `region`, on the person's own calendar. */
export function mailDay(
  tag: string,
  iso: string,
  timeZone: string,
  region?: string | null,
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = mailTags(tag, region).words;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(d);
  } catch {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(d);
  }
}

/** "November 8, 2026 at 16:05 EET" in `tag`, written for `region`: the date and time in
 * `timeZone`, the zone named (an unknown zone falls back to UTC; Arabic mail keeps Western
 * digits). */
export function mailTime(
  tag: string,
  iso: string,
  timeZone: string,
  region?: string | null,
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = mailTags(tag, region).words;
  const parts = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    // Each language's own clock: "16:05" in most, "4:05 م" in Arabic.
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  } as const;
  try {
    return new Intl.DateTimeFormat(locale, { ...parts, timeZone }).format(d);
  } catch {
    return new Intl.DateTimeFormat(locale, { ...parts, timeZone: 'UTC' }).format(d);
  }
}

/** The device a backup code was used on, as the web names a session ("Safari on iPhone"), with
 * `on` joining browser and system; null when the user agent said neither. */
export function deviceName(
  m: { browser: string | null; os: string | null },
  on: (browser: string, os: string) => string,
): string | null {
  if (m.browser && m.os) return on(m.browser, m.os);
  return m.browser ?? m.os ?? null;
}

/** A phrase with its first letter capitalised, for the start of a sentence. */
export const capitalise = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
