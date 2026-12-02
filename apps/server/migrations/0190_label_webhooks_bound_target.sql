-- Custom SQL migration file, put your code below! --
-- kept#624, fix round 1 on 0188:
--   1. A token reads nothing of the webhook row: app_select now needs no token, like the writes.
--      (kept.label_webhook_configured() is a definer door and is untouched.)
--   2. The target is bound to the sealed secret: url and header_name change only together with
--      config_ciphertext, so an admin who does not know the secret cannot point it at another
--      target. The same rule holds for kept_owner (a key rotation changes the ciphertext anyway).
-- src/label-webhook/rls.test.ts tests both.

DROP POLICY app_select ON public.label_webhooks;
--> statement-breakpoint
CREATE POLICY app_select ON public.label_webhooks FOR SELECT TO kept_app
  USING (location_id IN (SELECT kept.admin_location_ids())
         AND (SELECT kept.current_token_id()) IS NULL);
--> statement-breakpoint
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
