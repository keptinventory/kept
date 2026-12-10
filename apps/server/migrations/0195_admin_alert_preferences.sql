-- 1.14.15 (#612): admin alerts go to each instance admin's own channels, chosen in the
-- notification table like any kind. A new preference kind, `admin_alert`, account-level like the
-- AI summary (never a location). Additive: both CHECKs only widen, every stored row still
-- satisfies them, and with no row an admin keeps today's email and push (adminAlertDefault()).
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_kind_chk";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_account_chk";--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_kind_chk" CHECK ("kind" IN ('schedule', 'warranty', 'registration', 'document', 'loan', 'thing_expiry', 'reading_stale', 'stock', 'membership', 'ai_cap', 'ai_summary', 'admin_alert'));--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_account_chk" CHECK (kind NOT IN ('ai_summary', 'admin_alert') OR location_id IS NULL);