-- Custom SQL migration file, put your code below! --
-- A blank label is claimed in any location the caller writes, not only the one its sheet was
-- printed for.
--   1. kept.claim_blank_code(), as 0042's but for the blank it looks for: in any location of
--      kept.writable_location_ids(). The code moves to the location of what it goes on, so the
--      composite foreign keys, row-level security and exports hold as before. Any other code
--      (missing, retired, in a location the caller can't write) is still the same 42501.
--   2. A code that changes location leaves a `code` tombstone where it was blank, so phones there
--      drop it, and clears one where it arrives (it may come back with its thing).
-- test/leak.test.ts and src/db/migrate.test.ts list the functions.

-- 1. Claiming a blank label ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION kept.claim_blank_code(p_code character(6), p_thing uuid, p_place uuid)
RETURNS TABLE (outcome text, thing_id uuid, place_id uuid, name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  uid uuid := kept.current_user_id();
  loc uuid;
  claimed public.short_ids%ROWTYPE;
  held public.short_ids%ROWTYPE;
BEGIN
  IF p_thing IS NOT NULL AND p_place IS NULL THEN
    SELECT t.location_id INTO loc FROM public.things t
     WHERE t.id = p_thing AND t.deleted_at IS NULL;
  ELSIF p_place IS NOT NULL AND p_thing IS NULL THEN
    SELECT p.location_id INTO loc FROM public.places p
     WHERE p.id = p_place AND p.deleted_at IS NULL;
  END IF;
  IF uid IS NULL OR loc IS NULL
     OR NOT coalesce(loc IN (SELECT kept.writable_location_ids()), false) THEN
    RAISE EXCEPTION 'not in your Kept' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.short_ids s
     SET state = 'assigned', location_id = loc, thing_id = p_thing, place_id = p_place,
         is_primary = NOT EXISTS (
           SELECT 1 FROM public.short_ids x
            WHERE x.state = 'assigned' AND x.is_primary
              AND (x.thing_id = p_thing OR x.place_id = p_place)),
         claimed_at = now(), claimed_by = uid
   WHERE s.code = upper(p_code) AND s.state = 'blank'
     AND s.location_id IN (SELECT kept.writable_location_ids())
  RETURNING * INTO claimed;
  IF claimed.code IS NOT NULL THEN
    RETURN QUERY SELECT 'claimed'::text, p_thing, p_place,
      coalesce((SELECT t.name FROM public.things t WHERE t.id = p_thing),
               (SELECT p.name FROM public.places p WHERE p.id = p_place));
    RETURN;
  END IF;
  SELECT * INTO held FROM public.short_ids s
   WHERE s.code = upper(p_code) AND s.state = 'assigned'
     AND s.location_id IN (SELECT kept.visible_location_ids());
  IF held.code IS NOT NULL THEN
    RETURN QUERY SELECT 'already_claimed'::text, held.thing_id, held.place_id,
      coalesce((SELECT t.name FROM public.things t WHERE t.id = held.thing_id),
               (SELECT p.name FROM public.places p WHERE p.id = held.place_id));
    RETURN;
  END IF;
  RAISE EXCEPTION 'not in your Kept' USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint

-- 2. Phones hear that a code left ------------------------------------------------------------------
-- A definer, as 0046's: a tombstone never depends on the writer's policies on sync_tombstones.
CREATE FUNCTION kept.tombstone_moved_code() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  DELETE FROM public.sync_tombstones z
   WHERE z.location_id = NEW.location_id AND z.entity_type = 'code'
     AND z.entity_id = md5(NEW.code::text)::uuid;
  -- A thing's or place's code goes with the tombstone of what it is on.
  IF OLD.state = 'blank' THEN
    INSERT INTO public.sync_tombstones (location_id, entity_type, entity_id, entity_key)
    VALUES (OLD.location_id, 'code', md5(OLD.code::text)::uuid, OLD.code::text)
    ON CONFLICT (location_id, entity_type, entity_id) DO UPDATE SET updated_at = now();
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.tombstone_moved_code() FROM PUBLIC, kept_app, kept_system;
--> statement-breakpoint
CREATE TRIGGER short_ids_moved AFTER UPDATE OF location_id ON public.short_ids
  FOR EACH ROW WHEN (OLD.location_id IS DISTINCT FROM NEW.location_id)
  EXECUTE FUNCTION kept.tombstone_moved_code();
