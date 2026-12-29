ALTER TABLE "notification_channels" DROP CONSTRAINT "notification_channels_kind_chk";--> statement-breakpoint
ALTER TABLE "notification_channels" DROP CONSTRAINT "notification_channels_config_chk";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_channel_chk";--> statement-breakpoint
ALTER TABLE "notification_channels" ADD COLUMN "gone_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_channels" ADD CONSTRAINT "notification_channels_kind_chk" CHECK ("kind" IN ('email', 'webpush', 'webhook', 'ntfy', 'telegram', 'apprise', 'discord', 'slack'));--> statement-breakpoint
ALTER TABLE "notification_channels" ADD CONSTRAINT "notification_channels_config_chk" CHECK ((kind IN ('webhook', 'ntfy', 'telegram', 'apprise', 'discord', 'slack')) = (config_ciphertext IS NOT NULL)
          AND (config_ciphertext IS NULL) = (key_version IS NULL));--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_channel_chk" CHECK ("channel" IN ('inapp', 'email', 'webpush', 'webhook', 'ntfy', 'telegram', 'apprise', 'discord', 'slack'));--> statement-breakpoint
-- #611: a Discord or Slack webhook its service said is deleted (a 404): not routed to or sent to
-- until the person's test gets through, which clears it (D411). Additive: the release before
-- never reads or writes it. kept_app reads it with the rest of the row (0055's column grants);
-- only the senders (kept_system) set and clear it, as they do failing_since.
GRANT SELECT (gone_at) ON public.notification_channels TO kept_app;
--> statement-breakpoint
GRANT UPDATE (gone_at) ON public.notification_channels TO kept_system;
