-- Custom SQL migration file, put your code below! --
-- Late costing rounds once, as settling does. #657 made ai/cost.ts sum a call's token parts
-- exactly and round once to 6 places; this copy still rounded each of the four parts, so a call
-- priced at settle and the same call priced later disagreed by up to two millionths (877 input at
-- 0.2 and 37 output at 0.6 per million: 0.000198 settled, 0.000197 late), and the late figure went
-- into ai_cost_windows. test: src/db/ai.test.ts (late costing rounds once).
-- Late costing: this month's sent `unknown` rows of a model since p_since get the current
-- price (ai/cost.ts's arithmetic: uncached input, cached input, output less reasoning, reasoning,
-- summed exactly and rounded half up to 6 places once, then images), are marked
-- price_table_later, and their cost is added to the cost windows. The only UPDATE the ledger ever
-- takes. Returns the rows costed.
-- 0040's function with only the cost expression changed: the signature, owner, grants, security
-- and search_path are unchanged.
CREATE OR REPLACE FUNCTION kept.ai_recost_unknown(p_kind text, p_model text, p_since timestamptz)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  pr public.ai_model_prices%ROWTYPE;
  c record;
  n integer := 0;
  bk text;
BEGIN
  IF kept.current_user_id() IS NULL OR NOT kept.is_instance_admin() THEN
    RAISE EXCEPTION 'instance admins only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO pr FROM public.ai_model_prices x
   WHERE x.provider_kind = p_kind AND x.model = p_model AND x.superseded_at IS NULL;
  IF pr.id IS NULL THEN
    RETURN 0;
  END IF;
  FOR c IN
    UPDATE public.llm_calls l
       SET cost_source = 'price_table_later', price_id = pr.id, cost_currency = pr.currency,
           cost_amount =
             round((greatest(l.input_tokens - least(coalesce(l.cached_input_tokens, 0), l.input_tokens), 0)
                      * pr.input_per_mtok
                    + least(coalesce(l.cached_input_tokens, 0), l.input_tokens)
                      * coalesce(pr.cached_input_per_mtok, pr.input_per_mtok)
                    + greatest(l.output_tokens - least(coalesce(l.reasoning_tokens, 0), l.output_tokens), 0)
                      * pr.output_per_mtok
                    + least(coalesce(l.reasoning_tokens, 0), l.output_tokens)
                      * coalesce(pr.reasoning_per_mtok, pr.output_per_mtok)) / 1000000, 6)
             + l.image_count * coalesce(pr.per_image, 0)
     WHERE l.provider_kind = p_kind AND l.model = p_model AND l.sent
       AND l.cost_source = 'unknown' AND l.input_tokens IS NOT NULL
       AND l.output_tokens IS NOT NULL
       AND l.at >= greatest(p_since, kept.ai_window_start('month'))
    RETURNING l.*
  LOOP
    n := n + 1;
    FOREACH bk IN ARRAY kept.ai_buckets(jsonb_build_object(
        'location_id', c.location_id, 'owner_account_id', c.owner_account_id,
        'user_id', c.user_id, 'paying_scope', c.paying_scope,
        'paying_account_id', c.paying_account_id, 'paying_user_id', c.paying_user_id,
        'budget_task', c.budget_task)) LOOP
      PERFORM kept.ai_cost_add(bk, kept.ai_window_start('month')::date, c.cost_currency,
                               c.cost_amount);
    END LOOP;
  END LOOP;
  RETURN n;
END $$;
