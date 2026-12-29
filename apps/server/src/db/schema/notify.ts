import {
  CHANNEL_KINDS_BUILT,
  NOTIFY_KIND_SLOTS,
  NOTIFY_KINDS,
  PREFERENCE_CHANNELS,
} from '@kept/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth.js';
import { id, mutable, textEnum, tstz } from './common.js';
import { locations } from './tenancy.js';

// Channels, push subscriptions, preferences and calendar feeds (D29, D30, D130, D139, D142, D181).
// Each is its user's
// own. Row-level security, the caps and the calendar door are in 0055; see
// src/db/reminders.test.ts.

const channelKind = textEnum('kind', CHANNEL_KINDS_BUILT);
const preferenceKind = textEnum('kind', NOTIFY_KINDS);
// The CHECK holds step 5's `reading_stale` slot before the kind is built (0067).
const preferenceKindSlots = textEnum('kind', NOTIFY_KIND_SLOTS);
const preferenceChannel = textEnum('channel', PREFERENCE_CHANNELS);

/**
 * Where a user's notices go (D30): one email channel (made lazily; managed accounts never
 * get one), one web-push channel (its devices are push_subscriptions), up to 5 webhooks, and up
 * to 3 ntfy, 3 Telegram, 3 Apprise, 3 Discord and 3 Slack channels (1.3, D227; 1.5, D232;
 * 1.14.15, #611; triggers, 0055 and later). A webhook's `{url, secret}`, an ntfy channel's server,
 * topic and token, a Telegram bot's token and chat, an Apprise channel's URLs and a Discord or
 * Slack webhook URL are sealed (table 'notification_channels', row id, field 'config'); kept_app can't SELECT
 * them, only the system side opens them (notify/webhook.ts, notify/relay.ts). `display_host` is
 * what to show: the webhook's or ntfy server's host, `api.telegram.org` for Telegram, the services
 * an Apprise channel's URLs name (`discord, mailto`), `discord.com` or `hooks.slack.com`.
 */
export const notificationChannels = pgTable(
  'notification_channels',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: channelKind.col().notNull(),
    label: text('label'),
    displayHost: text('display_host'),
    configCiphertext: jsonb('config_ciphertext'),
    keyVersion: integer('key_version'),
    verifiedAt: tstz('verified_at'),
    failingSince: tstz('failing_since'),
    /** A Discord or Slack webhook its service said is deleted (a 404, D411, #611): not routed
     * to or sent to until the person's test gets through, which clears it. */
    goneAt: tstz('gone_at'),
    ...mutable(),
  },
  (t) => [
    channelKind.check('notification_channels'),
    check('notification_channels_label_chk', sql`char_length(label) <= 60`),
    check('notification_channels_display_host_chk', sql`char_length(display_host) <= 255`),
    check(
      'notification_channels_config_chk',
      sql`(kind IN ('webhook', 'ntfy', 'telegram', 'apprise', 'discord', 'slack')) = (config_ciphertext IS NOT NULL)
          AND (config_ciphertext IS NULL) = (key_version IS NULL)`,
    ),
    uniqueIndex('notification_channels_email_uq').on(t.userId).where(sql`kind = 'email'`),
    uniqueIndex('notification_channels_webpush_uq').on(t.userId).where(sql`kind = 'webpush'`),
    index('notification_channels_user_idx').on(t.userId),
  ],
);

/** A browser's push subscription (D139): removed when the push service answers 404/410. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    label: text('label'),
    createdAt: tstz('created_at').notNull().defaultNow(),
    lastSuccessAt: tstz('last_success_at'),
    failures: integer('failures').notNull().default(0),
  },
  (t) => [
    unique('push_subscriptions_endpoint_uq').on(t.endpoint),
    // HTTPS only; the sender also refuses private addresses at connect time.
    check(
      'push_subscriptions_endpoint_chk',
      sql`endpoint ~ '^https://' AND char_length(endpoint) <= 1000`,
    ),
    check(
      'push_subscriptions_keys_chk',
      sql`char_length(p256dh) <= 200 AND char_length(auth) <= 100`,
    ),
    check('push_subscriptions_label_chk', sql`char_length(label) <= 60`),
    check('push_subscriptions_failures_chk', sql`failures >= 0`),
    index('push_subscriptions_user_idx').on(t.userId),
  ],
);

/**
 * A choice a person made (D29; D239): a row only where they chose; no row is @kept/shared
 * `defaultPreference()`, so a change to the defaults reaches everyone who never chose. A row with
 * no location is the person's choice for all their locations (1.5.x, D239), a row with one their
 * choice for that location; `resolvePreference()` reads location, then all locations, then the
 * default. The AI monthly summary and admin alerts (#612) are account-level only: their rows never
 * have a location.
 */
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'cascade' }),
    kind: preferenceKind.col().notNull(),
    channel: preferenceChannel.col().notNull(),
    enabled: boolean('enabled').notNull(),
    ...mutable(),
  },
  (t) => [
    preferenceKindSlots.check('notification_preferences'),
    preferenceChannel.check('notification_preferences'),
    unique('notification_preferences_uq')
      .on(t.userId, t.locationId, t.kind, t.channel)
      .nullsNotDistinct(),
    // Account-level kinds (ACCOUNT_LEVEL_KINDS): the AI summary, and admin alerts (#612, 0195).
    check(
      'notification_preferences_account_chk',
      sql`kind NOT IN ('ai_summary', 'admin_alert') OR location_id IS NULL`,
    ),
    index('notification_preferences_location_idx').on(t.locationId),
  ],
);

/**
 * A calendar feed link (D142, D181): `/cal/<token>`, only its sha256 stored; at most 3 unrevoked
 * per user (a trigger, 0055). The public fetch goes through kept.calendar_feed_user().
 */
export const calendarFeeds = pgTable(
  'calendar_feeds',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: tstz('created_at').notNull().defaultNow(),
    revokedAt: tstz('revoked_at'),
    lastFetchedAt: tstz('last_fetched_at'),
    fetches: integer('fetches').notNull().default(0),
  },
  (t) => [
    unique('calendar_feeds_token_hash_uq').on(t.tokenHash),
    check('calendar_feeds_token_hash_chk', sql`token_hash ~ '^[0-9a-f]{64}$'`),
    check('calendar_feeds_fetches_chk', sql`fetches >= 0`),
    index('calendar_feeds_user_idx').on(t.userId),
  ],
);
