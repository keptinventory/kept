-- Custom SQL migration file, put your code below! --
-- 1.14.13, kept#624: print a label to a webhook, 0189's table.
--   1. label_webhooks: only a location's owners and admins see the row at all (url, header name),
--      and only through a person, never a token; they connect, change and disconnect it
--      (location.settings), also never through a token. Members get no row access: they learn
--      whether a webhook is set up only through kept.label_webhook_configured(). kept_app never
--      reads the sealed config: the server opens it through kept.label_webhook_config() (SYS) once
--      the request has passed kept_app's checks. kept_system has no business with the table.
--   2. kept.label_webhook_configured(): the print dialog's switch for members, a boolean only.
--   3. The target is bound to the sealed secret: url and header_name change only together with
--      config_ciphertext, so an admin who does not know the secret cannot point it at another
--      target. The same rule holds for kept_owner (a key rotation changes the ciphertext anyway).
-- src/label-webhook/rls.test.ts tests them; test/leak.test.ts and src/db/migrate.test.ts list the
-- functions.

-- 1. label_webhooks ----------------------------------------------------------------------------------------
ALTER TABLE public.label_webhooks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.label_webhooks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY owner_all ON public.label_webhooks FOR ALL TO kept_owner USING (true)
  WITH CHECK (true);
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE INSERT OR UPDATE ON public.label_webhooks
  FOR EACH ROW EXECUTE FUNCTION kept.touch_row();
--> statement-breakpoint
CREATE POLICY app_select ON public.label_webhooks FOR SELECT TO kept_app
  USING (location_id IN (SELECT kept.admin_location_ids())
         AND (SELECT kept.current_token_id()) IS NULL);
--> statement-breakpoint
CREATE POLICY app_insert ON public.label_webhooks FOR INSERT TO kept_app
  WITH CHECK (location_id IN (SELECT kept.admin_location_ids())
              AND created_by = (SELECT kept.current_user_id())
              AND (SELECT kept.current_token_id()) IS NULL);
--> statement-breakpoint
CREATE POLICY app_update ON public.label_webhooks FOR UPDATE TO kept_app
  USING (location_id IN (SELECT kept.admin_location_ids()))
  WITH CHECK (location_id IN (SELECT kept.admin_location_ids())
              AND (SELECT kept.current_token_id()) IS NULL);
--> statement-breakpoint
CREATE POLICY app_delete ON public.label_webhooks FOR DELETE TO kept_app
  USING (location_id IN (SELECT kept.admin_location_ids())
         AND (SELECT kept.current_token_id()) IS NULL);
--> statement-breakpoint
REVOKE SELECT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON public.label_webhooks FROM kept_app;
--> statement-breakpoint
REVOKE ALL ON public.label_webhooks FROM kept_system;
--> statement-breakpoint
-- Every column but the sealed config.
GRANT SELECT (id, location_id, url, header_name, key_version, created_by, created_at, updated_at,
              row_version, change_seq)
  ON public.label_webhooks TO kept_app;
--> statement-breakpoint
-- Not granted: the id, location_id and created_by.
GRANT UPDATE (url, header_name, config_ciphertext, key_version, updated_at, row_version)
  ON public.label_webhooks TO kept_app;
--> statement-breakpoint

-- 2. The doors ----------------------------------------------------------------------------------------------
-- A location's webhook with its sealed config, for the server once a request has passed kept_app's
-- checks (SYS).
CREATE FUNCTION kept.label_webhook_config(p_location uuid)
RETURNS TABLE (id uuid, url text, header_name text, config_ciphertext jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT w.id, w.url, w.header_name, w.config_ciphertext
    FROM public.label_webhooks w WHERE w.location_id = p_location
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.label_webhook_config(uuid) FROM PUBLIC, kept_app, kept_system;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kept.label_webhook_config(uuid) TO kept_system;
--> statement-breakpoint
-- Whether a webhook is set up for a location the caller can see. A location the caller cannot see
-- answers false, like one without a webhook: no existence leak, never an error.
CREATE FUNCTION kept.label_webhook_configured(p_location uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.label_webhooks w
                  WHERE w.location_id = p_location
                    AND p_location IN (SELECT kept.visible_location_ids()))
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.label_webhook_configured(uuid) FROM PUBLIC, kept_app, kept_system;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kept.label_webhook_configured(uuid) TO kept_app;
--> statement-breakpoint

-- 3. The target bound to the sealed secret ---------------------------------------------------------------
CREATE FUNCTION kept.label_webhooks_bind_target() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (NEW.url IS DISTINCT FROM OLD.url OR NEW.header_name IS DISTINCT FROM OLD.header_name)
     AND NEW.config_ciphertext IS NOT DISTINCT FROM OLD.config_ciphertext THEN
    RAISE EXCEPTION 'the url and header name of a label webhook change only with its sealed config'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'label_webhooks_target_bound_chk';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION kept.label_webhooks_bind_target() FROM PUBLIC, kept_app, kept_system;
--> statement-breakpoint
CREATE TRIGGER bind_target BEFORE UPDATE ON public.label_webhooks
  FOR EACH ROW EXECUTE FUNCTION kept.label_webhooks_bind_target();
