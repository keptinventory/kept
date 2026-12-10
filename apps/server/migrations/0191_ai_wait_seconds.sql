ALTER TABLE "ai_providers" ADD COLUMN "wait_seconds" integer DEFAULT 80 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_providers" ADD CONSTRAINT "ai_providers_wait_seconds_chk" CHECK (wait_seconds BETWEEN 10 AND 240);--> statement-breakpoint
-- #610: how long Kept waits for an AI answer, per provider, in seconds (@kept/shared
-- AI_WAIT_SECONDS: 80 unless set, 10 to 240). Additive: the release before never reads or
-- writes the column, and every row it inserts gets 80, the wait it used. A provider's manager
-- reads and edits it with the rest of the provider (0040's column grants).
GRANT SELECT (wait_seconds), UPDATE (wait_seconds) ON public.ai_providers TO kept_app;
--> statement-breakpoint
-- The wait for a call, beside kept.ai_provider_for() and kept.ai_provider_secret(): the payer's
-- provider is often one the caller can't read (a member's photo paid by the account's key), so
-- this door has the reach of the pacer's check, which every call already passes
-- (kept.ai_provider_reachable: the instance's provider, an account's from a location of it the
-- caller sees, the caller's own). Only the number: never a key, a model or an address. Any other
-- id, a random one included, is refused as kept.ai_provider_secret() refuses it.
CREATE FUNCTION kept.ai_provider_wait(p_provider uuid) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  w integer;
BEGIN
  IF NOT coalesce(kept.ai_provider_reachable(p_provider), false) THEN
    RAISE EXCEPTION 'no such provider of yours' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT p.wait_seconds INTO w FROM public.ai_providers p WHERE p.id = p_provider;
  RETURN w;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.ai_provider_wait(uuid) FROM PUBLIC, kept_system;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kept.ai_provider_wait(uuid) TO kept_app;
