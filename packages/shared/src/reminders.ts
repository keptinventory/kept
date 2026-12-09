/**
 * Reminders and notifications: the sources the agenda reads, the kinds of occurrence
 * each produces, the key that makes an occurrence exactly-once, what people receive by default,
 * and the channels (D29, D30, D111, D113, D122,
 * D141, D162).
 *
 * As for every value list in Kept, each is a text column with a CHECK (D183) that reads this file.
 */

import type { ModuleId } from './modules.js';
import type { Role } from './roles.js';

/**
 * Every reminder source. `stock` lands with consumables and `reading_stale` with
 * the vehicle work (D52); the tables' CHECKs already hold both slots.
 * `registration` is D55's warranty-registration deadline (inferred).
 */
export const SOURCE_TYPES = [
  'schedule',
  'warranty',
  'registration',
  'document',
  'loan',
  'thing_expiry',
  'stock',
  'reading_stale',
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** The sources built: the agenda view's branches and the preference kinds. Step 4 built the
 * first six; step 5 adds the stale-reading nudge (D52), and step 7 low stock (D14; 0104).
 * Every source is built now. */
export const ACTIVE_SOURCE_TYPES = [
  'schedule',
  'warranty',
  'registration',
  'document',
  'loan',
  'thing_expiry',
  'reading_stale',
  'stock',
] as const satisfies readonly SourceType[];
export type ActiveSourceType = (typeof ACTIVE_SOURCE_TYPES)[number];

/**
 * The module a source belongs to: switched off, its reminders pause (D113, D162). Thing expiries
 * follow Schedules (D141); documents follow Paperwork, and a vehicle's documents Paperwork or
 * Vehicles (`sourceModuleOn`); `reading_stale` is core (null, D113).
 */
export const SOURCE_MODULE: Readonly<Record<SourceType, ModuleId | null>> = Object.freeze({
  schedule: 'schedules',
  warranty: 'warranties',
  registration: 'warranties',
  document: 'paperwork',
  loan: 'lending',
  thing_expiry: 'schedules',
  stock: 'consumables',
  reading_stale: null,
});

/** `reminder_occurrences.kind`. */
export const OCCURRENCE_KINDS = ['due', 'overdue', 'expiring'] as const;
export type OccurrenceKind = (typeof OCCURRENCE_KINDS)[number];

/**
 * The kinds each source produces: schedules due and overdue; warranties expiring only (an
 * ended warranty isn't actionable); a registration deadline due; documents and thing expiries
 * expiring and overdue; loans overdue only (D57), with their due date on the Lending screen.
 * A stale reading is due (D52); low stock is due from the day it ran low.
 */
export const SOURCE_KINDS: Readonly<Record<SourceType, readonly OccurrenceKind[]>> = Object.freeze({
  schedule: ['due', 'overdue'],
  warranty: ['expiring'],
  registration: ['due'],
  document: ['expiring', 'overdue'],
  loan: ['overdue'],
  thing_expiry: ['expiring', 'overdue'],
  stock: ['due'],
  reading_stale: ['due'],
});

/**
 * Whether a source's module state lets it remind in a location (D113, D162), as the agenda view
 * decides it: a core source always; a document on a vehicle while Paperwork or Vehicles is on;
 * any other while its module is on. `isOn` is the location's effective
 * module state (effectiveModules()).
 */
export function sourceModuleOn(
  source: SourceType,
  isOn: (module: ModuleId) => boolean,
  subject: { vehicle?: boolean } = {},
): boolean {
  const module = SOURCE_MODULE[source];
  if (module === null) return true;
  if (source === 'document' && subject.vehicle) return isOn('paperwork') || isOn('vehicles');
  return isOn(module);
}

/** `reminder_occurrences.state`: open until the scan closes it. */
export const OCCURRENCE_STATES = ['open', 'done', 'superseded', 'cancelled'] as const;
export type OccurrenceState = (typeof OCCURRENCE_STATES)[number];

/**
 * `agenda_items.state`, as the view computes it on the location's local date (end dates are
 * inclusive). Schedules, loans and registration deadlines are upcoming, due or overdue;
 * warranties, documents and thing expiries are upcoming, expiring or expired.
 */
export const AGENDA_STATES = ['upcoming', 'due', 'overdue', 'expiring', 'expired'] as const;
export type AgendaState = (typeof AGENDA_STATES)[number];

/**
 * An occurrence's due period, the last part of its exactly-once key (D111):
 * `date:YYYY-MM-DD` for a date due point, `meter:<value>` for a reading (canonical: no leading or
 * trailing zeros, at most 3 decimals). The CHECK is
 * `^(date:\d{4}-\d{2}-\d{2}|meter:\d+(\.\d{1,3})?)$`; the view computes the same in SQL.
 */
export function duePeriod(due: { dueOn: string } | { dueValue: string }): string {
  if ('dueOn' in due) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due.dueOn)) throw new RangeError(`Not a date: ${due.dueOn}`);
    return `date:${due.dueOn}`;
  }
  const m = /^(\d+)(?:\.(\d+))?$/.exec(due.dueValue.trim());
  const frac = (m?.[2] ?? '').replace(/0+$/, '');
  if (!m || frac.length > 3) throw new RangeError(`Not a meter value: ${due.dueValue}`);
  const int = (m[1] ?? '0').replace(/^0+(?=\d)/, '');
  return frac ? `meter:${int}.${frac}` : `meter:${int}`;
}

/**
 * `notification_preferences.kind`: the reminder sources, plus the notices steps 1–3 could only
 * mail (membership changes, AI caps), the AI monthly summary, and, for instance admins only,
 * admin alerts (1.14.15, #612).
 */
export const NOTIFY_KINDS = [
  ...ACTIVE_SOURCE_TYPES,
  'membership',
  'ai_cap',
  'ai_summary',
  'admin_alert',
] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

/**
 * `notification_preferences_kind_chk`'s list (0067): the slot for step 5's stale-reading nudge
 * (D52) was held before it was built, so NOTIFY_KINDS took it with no migration; step 7's
 * low stock widened it (0103), admin alerts (#612) again (0191). The two lists are equal
 * (reminders.test.ts).
 */
export const NOTIFY_KIND_SLOTS = [
  'schedule',
  'warranty',
  'registration',
  'document',
  'loan',
  'thing_expiry',
  'reading_stale',
  'stock',
  'membership',
  'ai_cap',
  'ai_summary',
  'admin_alert',
] as const;

/** Kinds that belong to a person's account, not a location: their preference row has a null
 * `location_id`. Admin alerts (#612) are about the server, so they are account-level too. */
export const ACCOUNT_LEVEL_KINDS = [
  'ai_summary',
  'admin_alert',
] as const satisfies readonly NotifyKind[];

/**
 * `notifications.kind`, what the in-app centre lists (D39). A reminder carries its source in
 * the payload; `payload` holds ids and codes only, never money, secrets or contact details.
 */
export const NOTIFICATION_KINDS = [
  'reminder',
  'membership_added',
  'membership_ended',
  'ai_cap',
  'ai_summary',
  'export_ready',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Every channel kind (D30). ntfy and Telegram came in 1.3 (D227), Apprise in 1.5 (D232), a
 * Discord or Slack incoming webhook in 1.14.15 (#611). */
export const CHANNEL_KINDS = [
  'email',
  'webpush',
  'webhook',
  'ntfy',
  'telegram',
  'apprise',
  'discord',
  'slack',
] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];

/** The channels built: `notification_channels.kind`'s CHECK. 1.0 had email, web push and the
 * webhook; 1.3 adds ntfy and Telegram (D227); 1.5 adds Apprise (D232); 1.14.15 a Discord or Slack
 * incoming webhook, with the reminder email's words (#611). */
export const CHANNEL_KINDS_BUILT = [
  'email',
  'webpush',
  'webhook',
  'ntfy',
  'telegram',
  'apprise',
  'discord',
  'slack',
] as const satisfies readonly ChannelKind[];
export type ChannelKindBuilt = (typeof CHANNEL_KINDS_BUILT)[number];

/** The built channels a person adds themselves, each with a sealed config (D227). */
export const RELAY_CHANNEL_KINDS = [
  'ntfy',
  'telegram',
  'apprise',
  'discord',
  'slack',
] as const satisfies readonly ChannelKind[];
export type RelayChannelKind = (typeof RELAY_CHANNEL_KINDS)[number];

/** The relay channels that post to a chat's incoming webhook, with the reminder email's words
 * (#611). */
export const CHAT_CHANNEL_KINDS = [
  'discord',
  'slack',
] as const satisfies readonly RelayChannelKind[];
export type ChatChannelKind = (typeof CHAT_CHANNEL_KINDS)[number];

/**
 * `notification_preferences.channel`: the built channels plus `inapp`. The centre isn't a channel
 * (every enabled kind lands there), but an `inapp` row lets a person silence a kind entirely.
 */
export const PREFERENCE_CHANNELS = ['inapp', ...CHANNEL_KINDS_BUILT] as const;
export type PreferenceChannel = (typeof PREFERENCE_CHANNELS)[number];

/** `reminder_deliveries.status`: `digest` waits for the person's digest; `skipped` was
 * never sent (the channel went, the kind was switched off). */
export const DELIVERY_STATUSES = [
  'digest',
  'queued',
  'sending',
  'sent',
  'failed',
  'skipped',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** At most this many webhook channels per person (T7's trigger). */
export const MAX_WEBHOOK_CHANNELS = 5;

/** At most this many ntfy, Telegram, Apprise, Discord and Slack channels per person, of each kind
 * (D227, D232, #611). */
export const MAX_RELAY_CHANNELS = 3;

/** At most this many live calendar feed links per person (T7's trigger). */
export const MAX_CALENDAR_FEEDS = 3;

/** The calendar feed's window: a month back to 13 months ahead. */
export const CALENDAR_FEED_WINDOW = Object.freeze({ monthsBack: 1, monthsAhead: 13 });

/**
 * Who receives a kind when they haven't chosen (D29). A preference row exists only where a
 * person chose, so a change here reaches everyone who never did.
 *
 * - Owners and admins: every kind.
 * - Members: loans they recorded (D57: "reminders go to the user") and membership notices;
 *   everything else is opt-in.
 * - Viewers: no reminder kinds (they can't act on them), only membership notices.
 * - The AI monthly summary is account-level and opt-out: on for everyone.
 *
 * The same default holds on every channel, `inapp` included.
 */
export function defaultPreference(p: {
  role: Role;
  kind: NotifyKind;
  /** For a loan: whether this person recorded it. */
  recordedByMe?: boolean;
}): boolean {
  if (p.kind === 'ai_summary' || p.kind === 'membership') return true;
  if (p.role === 'owner' || p.role === 'admin') return true;
  if (p.role === 'member') return p.kind === 'loan' && p.recordedByMe === true;
  return false;
}

/**
 * Which value decides a kind on a channel (1.5.x, D239): the person's choice for that location,
 * else their choice for all locations (a row with no location), else Kept's default for their
 * role there. `ai_summary` has only the account layer.
 */
export function resolvePreference(p: {
  location?: boolean | undefined;
  account?: boolean | undefined;
  fallback: boolean;
}): boolean {
  return p.location ?? p.account ?? p.fallback;
}

const NOTICE_CHANNELS: readonly PreferenceChannel[] = ['inapp', 'email'];

/**
 * The channels an admin alert can reach (1.14.15, #612): email, push and every channel a person
 * adds but the webhook (whose events are about a location's things). Never the centre: admin
 * alerts are always listed in Admin → Alerts, which no switch turns off.
 */
export const ADMIN_ALERT_CHANNELS = [
  'email',
  'webpush',
  'ntfy',
  'telegram',
  'apprise',
  'discord',
  'slack',
] as const satisfies readonly PreferenceChannel[];

/**
 * An admin alert on a channel when the admin hasn't chosen (#612): email and push, as before
 * 1.14.15, and none of the channels a person adds until they turn it on. The centre reads as on:
 * the alert is always listed in Admin → Alerts.
 */
export function adminAlertDefault(channel: PreferenceChannel): boolean {
  return channel === 'inapp' || channel === 'email' || channel === 'webpush';
}

/**
 * The channels a kind can reach (D239): reminders go to every channel the person has; the
 * notices (membership changes, AI caps, the AI monthly summary) land in Kept and go by email
 * only, so the settings table shows no switch for the others; admin alerts go by
 * ADMIN_ALERT_CHANNELS (#612).
 */
export function kindChannels(kind: NotifyKind): readonly PreferenceChannel[] {
  if (kind === 'admin_alert') return ADMIN_ALERT_CHANNELS;
  return (ACTIVE_SOURCE_TYPES as readonly string[]).includes(kind)
    ? PREFERENCE_CHANNELS
    : NOTICE_CHANNELS;
}

/**
 * Lead times when a record sets none: days before a date due point, and for a unit
 * schedule a share of its interval. Loans have no lead: they remind when overdue (D57).
 */
export const LEAD_DEFAULTS = Object.freeze({
  warranty: 30,
  document: 30,
  thing_expiry: 30,
  registration: 14,
  schedule_days: 14,
  schedule_units_ratio: 0.1,
});

/** A person's digest time when they haven't set one, in their own time zone. */
export const DEFAULT_DIGEST_TIME = '08:00';
