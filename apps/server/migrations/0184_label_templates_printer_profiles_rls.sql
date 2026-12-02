-- Custom SQL migration file, put your code below! --
-- Sheet templates and printer profiles (#389). Above, in 0183, drizzle's part: `label_templates`
-- (an account's own label sheets) and `printer_profiles` (a printer's calibration, offset and
-- scale). Both belong to an owner account, as its registries do (0014), because a household's
-- sheets and printer serve every location of it. Below, row-level security:
--   - read by whoever sees a location of the account;
--   - made and changed by whoever may print labels in one (owners, admins and members,
--     `labels.use`: a member who prints tunes the printer after a test page);
--   - deleted by the account's owners and admins, as its other registries.
--   - their audit rows (account-level) written by whoever may write them and read by the
--     account's admins, as the other registries' rows (0070's insert and 0056's select policies).
-- The routes check the same roles (labels/sheets.ts); src/labels/sheets.test.ts tests them, and
-- test/leak-capture.ts fills the tables.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['label_templates', 'printer_profiles'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY owner_all ON public.%I FOR ALL TO kept_owner USING (true) WITH CHECK (true)',
      t);
    EXECUTE format('REVOKE UPDATE ON public.%I FROM kept_app, kept_system', t);
    EXECUTE format('CREATE TRIGGER touch_row BEFORE INSERT OR UPDATE ON public.%I
                      FOR EACH ROW EXECUTE FUNCTION kept.touch_row()', t);
    EXECUTE format($p$
      CREATE POLICY app_select ON public.%I FOR SELECT TO kept_app
        USING (owner_account_id IN (SELECT kept.visible_account_ids()))$p$, t);
    EXECUTE format($p$
      CREATE POLICY app_insert ON public.%I FOR INSERT TO kept_app
        WITH CHECK (owner_account_id IN (SELECT kept.writable_account_ids())
                    AND created_by = (SELECT kept.current_user_id()))$p$, t);
    EXECUTE format($p$
      CREATE POLICY app_update ON public.%I FOR UPDATE TO kept_app
        USING (owner_account_id IN (SELECT kept.writable_account_ids()))
        WITH CHECK (owner_account_id IN (SELECT kept.writable_account_ids()))$p$, t);
    EXECUTE format($p$
      CREATE POLICY app_delete ON public.%I FOR DELETE TO kept_app
        USING (owner_account_id IN (SELECT kept.admin_account_ids()))$p$, t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Never the id, the account or who made it.
GRANT UPDATE (name, page_w, page_h, cols, rows, cell_w, cell_h, gap_x, gap_y, margin_top,
              margin_bottom, margin_left, margin_right, updated_at, row_version)
  ON public.label_templates TO kept_app;
--> statement-breakpoint
GRANT UPDATE (name, offset_x, offset_y, scale_x, scale_y, updated_at, row_version)
  ON public.printer_profiles TO kept_app;
--> statement-breakpoint
-- Their audit rows are the account's (location_id NULL), written by whoever may write them: the
-- members' entity types of 0070's policy gain `label_template` and `printer_profile`. Otherwise
-- the policy is 0070's, unchanged.
DROP POLICY app_insert ON public.audit_events;
--> statement-breakpoint
CREATE POLICY app_insert ON public.audit_events FOR INSERT TO kept_app
  WITH CHECK (
    ((actor_type = 'user'
      AND actor_id = (SELECT kept.current_user_id())
      AND (SELECT kept.current_token_id()) IS NULL)
     OR (actor_type = 'token'
         AND actor_id = (SELECT kept.current_token_id())
         AND (SELECT kept.current_user_id()) IS NOT NULL))
    AND (
      (location_id IN (SELECT kept.visible_location_ids())
       AND (owner_account_id IS NULL
            OR owner_account_id = (SELECT l.owner_account_id FROM public.locations l
                                    WHERE l.id = audit_events.location_id)))
      OR (location_id IS NULL
          AND owner_account_id = (SELECT kept.current_owner_account_id()))
      OR (location_id IS NULL AND owner_account_id IS NULL
          AND (SELECT kept.is_instance_admin()))
      OR (location_id IS NULL
          AND entity_type = ANY (ARRAY['type', 'type_field', 'place_kind', 'brand', 'vendor',
                                       'person', 'tag', 'label_template', 'printer_profile'])
          AND owner_account_id IN (SELECT kept.writable_account_ids()))
      OR (location_id IS NULL
          AND entity_type = ANY (ARRAY['template', 'fx_rate'])
          AND owner_account_id IN (SELECT kept.admin_account_ids()))
    )
  );
--> statement-breakpoint
-- And the account's admins read them, as the other registries' account-level rows: 0056's
-- `app_select` with the two entity types added, otherwise unchanged.
DROP POLICY app_select ON public.audit_events;
--> statement-breakpoint
CREATE POLICY app_select ON public.audit_events FOR SELECT TO kept_app
  USING (
    location_id IN (SELECT kept.visible_location_ids())
    OR (location_id IS NULL
        AND owner_account_id = (SELECT kept.current_owner_account_id()))
    OR (location_id IS NULL
        AND entity_type = ANY (ARRAY['type', 'type_field', 'place_kind', 'brand', 'vendor',
                                     'person', 'tag', 'template', 'fx_rate', 'label_template',
                                     'printer_profile'])
        AND owner_account_id IN (SELECT kept.admin_account_ids()))
  );
