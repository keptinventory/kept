-- Custom SQL migration file, put your code below! --
-- #651: Settings → AI, a provider form open; the model list loads (GET /ai/providers/:id/models
-- writes model_list and model_list_at) or "Test connection" runs (POST .../test writes
-- capabilities and model_list), and Save answers 412 "This changed since you opened it": each of
-- those UPDATEs ran ai_providers' touch_row trigger (0040), which bumped row_version, the one the
-- form's If-Match names.
-- What the provider told us about itself is not an edit of the provider. The three columns join
-- kept.touch_row's sequence columns (its second argument, 0031; things.meter_version in 0047 is
-- the same shape): a refresh moves change_seq and leaves row_version and updated_at alone, an
-- edit of anything else still bumps all three, and INSERT stamps change_seq as before.
-- ai_budgets keeps its plain trigger. test: src/ai/routes.test.ts (#651).
DROP TRIGGER touch_row ON public.ai_providers;
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE INSERT OR UPDATE ON public.ai_providers
  FOR EACH ROW EXECUTE FUNCTION kept.touch_row('', 'model_list,model_list_at,capabilities');
