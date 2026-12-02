-- Custom SQL migration file, put your code below! --
-- #393: an icon for each location. Above (0181), drizzle's part: locations.icon and its CHECK
-- (an icon reference from the set types use, or NULL for the kind's icon). Below:
--   locations.icon is a setting like keep_room_photos: kept_app may update it (0006's column
--   grant), and the PATCH route lets owners and admins only (location.settings).
--   kept.deleted_locations() also answers the icon, so a deleted location keeps its look in the
--   owner's list. Its result type changes, so it is dropped and made again, with 0006's grants.
--   Additive: an older release reads the same function by name and ignores the extra column.
GRANT UPDATE (icon) ON public.locations TO kept_app;
--> statement-breakpoint
DROP FUNCTION kept.deleted_locations();
--> statement-breakpoint
CREATE FUNCTION kept.deleted_locations()
RETURNS TABLE (id uuid, name text, kind text, deleted_at timestamptz, purge_after timestamptz,
               icon text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.id, l.name, l.kind, l.deleted_at, l.purge_after, l.icon
    FROM public.locations l
   WHERE l.owner_account_id = kept.current_owner_account_id()
     AND l.deleted_at IS NOT NULL AND l.purge_after > now()
     AND (NOT l.require_2fa OR kept.current_mfa())
   ORDER BY l.deleted_at DESC
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.deleted_locations() FROM PUBLIC, kept_system;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kept.deleted_locations() TO kept_app;
