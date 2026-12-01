-- A region for dates and numbers, apart from the language (#500). `region` is a BCP 47 region
-- subtag (`DE`); null is the language's usual region, which writes what Kept wrote before. The
-- list offered is @kept/shared REGIONS, checked by the API; the column checks only the shape.
ALTER TABLE "user_profiles" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_region_chk" CHECK (region ~ '^([A-Z]{2}|[0-9]{3})$');--> statement-breakpoint
-- The person sets their own, as their language and units (0006's column grants).
GRANT UPDATE (region) ON public.user_profiles TO kept_app;--> statement-breakpoint
-- Mail goes out in the account's language, its dates and numbers for its region: the language with
-- the region after it (`en-DE`) when one is chosen, the profile locale as before otherwise. Every
-- reader of the answer takes the language from its first subtag (mail/messages.ts mailLocale).
-- Additive: the function's signature, owner and grants are unchanged.
CREATE OR REPLACE FUNCTION kept.mail_locale(p_email text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN p.region IS NULL THEN p.locale
              ELSE split_part(replace(p.locale, '_', '-'), '-', 1) || '-' || p.region END
    FROM auth."user" u
    JOIN public.user_profiles p ON p.user_id = u.id
   WHERE lower(u.email) = lower(p_email)
   LIMIT 1
$$;
