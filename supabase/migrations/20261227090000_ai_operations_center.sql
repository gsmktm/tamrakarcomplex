-- Tamrakar AI Operations Center: additive, no automatic commercial mutations.
-- All monitors use fixed server-owned aggregate queries. An unavailable schema fails visibly.
CREATE TABLE IF NOT EXISTS public.ai_ops_agents (
  agent_key text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL,
  module_key text NOT NULL,
  route text NOT NULL,
  alert_title text NOT NULL,
  interval_minutes integer NOT NULL CHECK (interval_minutes IN (60, 360, 1440)),
  enabled boolean NOT NULL DEFAULT true,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.ai_ops_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_key text NOT NULL REFERENCES public.ai_ops_agents(agent_key),
  trigger_type text NOT NULL CHECK (trigger_type IN ('manual','scheduled')),
  status text NOT NULL CHECK (status IN ('completed','failed')),
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metrics) = 'object'),
  alert_count bigint NOT NULL DEFAULT 0 CHECK (alert_count >= 0),
  error_code text,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  triggered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ai_summary text,
  ai_model text,
  ai_summary_at timestamptz,
  ai_attempted_at timestamptz,
  ai_error_code text
);
CREATE INDEX IF NOT EXISTS ai_ops_runs_agent_latest_idx ON public.ai_ops_runs(agent_key, finished_at DESC);
CREATE INDEX IF NOT EXISTS ai_ops_runs_recent_idx ON public.ai_ops_runs(finished_at DESC);
CREATE TABLE IF NOT EXISTS public.ai_ops_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_key text NOT NULL REFERENCES public.ai_ops_agents(agent_key),
  latest_run_id uuid NOT NULL REFERENCES public.ai_ops_runs(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','dismissed','cleared')),
  title text NOT NULL,
  alert_count bigint NOT NULL CHECK (alert_count > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text,
  task_id uuid REFERENCES public.admin_tasks(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_ops_one_pending_review ON public.ai_ops_reviews(agent_key) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS ai_ops_review_queue_idx ON public.ai_ops_reviews(status, updated_at DESC);
CREATE TABLE IF NOT EXISTS public.ai_ops_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_key text REFERENCES public.ai_ops_agents(agent_key),
  action text NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_ops_events_recent_idx ON public.ai_ops_events(created_at DESC);

INSERT INTO public.ai_ops_agents(agent_key,title,description,module_key,route,alert_title,interval_minutes)
VALUES
  ('orders', 'Order & Fulfilment', 'Find open orders that may need operational follow-up.', 'orders', '/suadmin/orders', 'Stale open orders', 60),
  ('inventory', 'Inventory & Price Quality', 'Find stock and price inconsistencies in active store-product records.', 'products', '/suadmin/products', 'Store products with missing or nonpositive effective price', 360),
  ('marketplace', 'Used Device Marketplace', 'Review the canonical sell-listing moderation queue.', 'community_listings', '/suadmin/listings', 'Pending sell listings', 60),
  ('repair', 'Repair Service Desk', 'Monitor new repair requests, outstanding quotes and aged jobs.', 'repair_requests', '/suadmin/repairs', 'Repair jobs idle for more than 48 hours', 60),
  ('trade_in', 'Sell, Exchange & Valuation', 'Monitor new device resale/valuation leads and routing gaps.', 'leads', '/suadmin/leads', 'Unassigned new trade-in leads', 60),
  ('stores', 'Store Onboarding', 'Track store applications waiting for review or more information.', 'stores', '/suadmin/store-applications', 'Store applications requiring review', 360),
  ('subscriptions', 'Store Subscription Lifecycle', 'Identify paid store plans approaching their canonical subscription end date.', 'subscriptions', '/suadmin/subscriptions', 'Active subscriptions ending within seven days or past due', 1440),
  ('finance', 'Finance & Payout Review', 'Review pending, payable, disputed or failed store payouts without moving money.', 'payouts', '/suadmin/payouts', 'Pending, payable, disputed or failed payout records', 360),
  ('support', 'Customer Support', 'Monitor the contact inbox using counts only; conversation contents remain private.', 'mailbox', '/suadmin/messages', 'Unread customer contact messages', 60),
  ('seo', 'SEO & Product Discovery', 'Identify live catalog products lacking a description, image or numeric price.', 'products', '/suadmin/seo', 'In-stock catalog products with incomplete metadata', 1440),
  ('content', 'Publishing & Content Quality', 'Review published articles lacking editorial SEO fields.', 'articles', '/suadmin/articles', 'Published articles with missing metadata', 1440),
  ('operations', 'Team & Operations', 'Monitor overdue internal administration tasks.', 'settings', '/suadmin/staff-tasks', 'Overdue internal tasks', 360)
ON CONFLICT (agent_key) DO NOTHING;

-- Authorize by canonical database role, never client metadata or an email.
CREATE OR REPLACE FUNCTION public.ai_ops_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'suadmin');
$$;
REVOKE ALL ON FUNCTION public.ai_ops_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_ops_is_admin() TO authenticated, service_role;

ALTER TABLE public.ai_ops_agents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_ops_agents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_ops_agents TO authenticated;
CREATE POLICY "AI operations superadmin read" ON public.ai_ops_agents
  FOR SELECT TO authenticated USING (public.ai_ops_is_admin());

ALTER TABLE public.ai_ops_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_ops_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_ops_runs TO authenticated;
CREATE POLICY "AI operations superadmin read" ON public.ai_ops_runs
  FOR SELECT TO authenticated USING (public.ai_ops_is_admin());

ALTER TABLE public.ai_ops_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_ops_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_ops_reviews TO authenticated;
CREATE POLICY "AI operations superadmin read" ON public.ai_ops_reviews
  FOR SELECT TO authenticated USING (public.ai_ops_is_admin());

ALTER TABLE public.ai_ops_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_ops_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_ops_events TO authenticated;
CREATE POLICY "AI operations superadmin read" ON public.ai_ops_events
  FOR SELECT TO authenticated USING (public.ai_ops_is_admin());

CREATE OR REPLACE FUNCTION public.ai_ops_capture(p_agent_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_metrics jsonb; v_alerts bigint;
BEGIN
  CASE p_agent_key
    WHEN 'orders' THEN
      SELECT jsonb_build_object(
        'orders_24h', count(*) filter (where created_at >= now() - interval '24 hours'),
        'open_orders', count(*) filter (where order_status::text in ('pending','pending_payment','confirmed','processing','packed','shipped')),
        'stale_open_orders', count(*) filter (where order_status::text in ('pending','pending_payment','confirmed','processing','packed','shipped') and coalesce(updated_at,created_at) < now() - interval '48 hours')
      ) INTO v_metrics FROM public.orders;
      v_alerts := (v_metrics ->> 'stale_open_orders')::bigint;
    WHEN 'inventory' THEN
      SELECT jsonb_build_object(
        'store_products', count(*) filter (where status::text = 'active'),
        'out_of_stock', count(*) filter (where status::text = 'active' and coalesce(stock_quantity,stock,0) <= 0),
        'needs_price_review', count(*) filter (where status::text = 'active' and coalesce(discount_price,price_sale,price,0) <= 0)
      ) INTO v_metrics FROM public.store_products;
      v_alerts := (v_metrics ->> 'needs_price_review')::bigint;
    WHEN 'marketplace' THEN
      SELECT jsonb_build_object(
        'pending_listings', count(*) filter (where status::text = 'pending'),
        'active_listings', count(*) filter (where status::text = 'active'),
        'sold_listings', count(*) filter (where status::text = 'sold')
      ) INTO v_metrics FROM public.sell_listings;
      v_alerts := (v_metrics ->> 'pending_listings')::bigint;
    WHEN 'repair' THEN
      SELECT jsonb_build_object(
        'new_requests', count(*) filter (where status::text = 'new'),
        'quote_pending', count(*) filter (where status::text = 'quote_pending'),
        'stale_jobs', count(*) filter (where status::text not in ('completed','cancelled') and coalesce(updated_at,created_at) < now() - interval '48 hours')
      ) INTO v_metrics FROM public.repair_requests;
      v_alerts := (v_metrics ->> 'stale_jobs')::bigint;
    WHEN 'trade_in' THEN
      SELECT jsonb_build_object(
        'new_leads', count(*) filter (where status::text = 'new'),
        'unassigned_new_leads', count(*) filter (where status::text = 'new' and assigned_store_id is null),
        'leads_24h', count(*) filter (where created_at >= now() - interval '24 hours')
      ) INTO v_metrics FROM public.sell_phone_leads;
      v_alerts := (v_metrics ->> 'unassigned_new_leads')::bigint;
    WHEN 'stores' THEN
      SELECT jsonb_build_object(
        'applications', count(*),
        'awaiting_review', count(*) filter (where status::text in ('pending','needs_info','under_review','submitted')),
        'approved', count(*) filter (where status::text = 'approved')
      ) INTO v_metrics FROM public.store_applications;
      v_alerts := (v_metrics ->> 'awaiting_review')::bigint;
    WHEN 'subscriptions' THEN
      SELECT jsonb_build_object(
        'active_subscriptions', count(*) filter (where s.subscription_status::text = 'active'),
        'active_due_7d', count(*) filter (where s.subscription_status::text = 'active' and s.subscription_end_date <= now() + interval '7 days'),
        'expired', count(*) filter (where s.subscription_status::text = 'expired' or s.subscription_end_date < now())
      ) INTO v_metrics FROM public.stores s LEFT JOIN public.store_packages p ON s.package_id=p.id
      WHERE lower(coalesce(p.slug,s.package_slug,'free')) <> 'free';
      v_alerts := (v_metrics ->> 'active_due_7d')::bigint;
    WHEN 'finance' THEN
      SELECT jsonb_build_object(
        'pending_payouts', count(*) filter (where status::text = 'pending'),
        'failed_payouts', count(*) filter (where status::text = 'failed'),
        'payable_payouts', count(*) filter (where status::text = 'payable'),
        'disputed_payouts', count(*) filter (where status::text = 'disputed'),
        'needs_review', count(*) filter (where status::text in ('pending','payable','disputed','failed'))
      ) INTO v_metrics FROM public.store_payouts;
      v_alerts := (v_metrics ->> 'needs_review')::bigint;
    WHEN 'support' THEN
      SELECT jsonb_build_object(
        'unread', count(*) filter (where is_read is not true),
        'received_24h', count(*) filter (where created_at >= now() - interval '24 hours')
      ) INTO v_metrics FROM public.contact_messages;
      v_alerts := (v_metrics ->> 'unread')::bigint;
    WHEN 'seo' THEN
      SELECT jsonb_build_object(
        'in_stock_products', count(*) filter (where in_stock is true),
        'incomplete_live_products', count(*) filter (where in_stock is true and (nullif(btrim(description),'') is null or nullif(btrim(image),'') is null or coalesce(price_value,0) <= 0))
      ) INTO v_metrics FROM public.products;
      v_alerts := (v_metrics ->> 'incomplete_live_products')::bigint;
    WHEN 'content' THEN
      SELECT jsonb_build_object(
        'published', count(*) filter (where published is true),
        'drafts', count(*) filter (where published is not true),
        'missing_metadata', count(*) filter (where published is true and (nullif(btrim(meta_title),'') is null or nullif(btrim(meta_description),'') is null or nullif(btrim(image),'') is null))
      ) INTO v_metrics FROM public.articles;
      v_alerts := (v_metrics ->> 'missing_metadata')::bigint;
    WHEN 'operations' THEN
      SELECT jsonb_build_object(
        'open_tasks', count(*) filter (where status::text not in ('completed','cancelled')),
        'overdue', count(*) filter (where status::text not in ('completed','cancelled') and due_date < now())
      ) INTO v_metrics FROM public.admin_tasks;
      v_alerts := (v_metrics ->> 'overdue')::bigint;
    ELSE RAISE EXCEPTION 'Unknown AI operations agent' USING ERRCODE = '22023';
  END CASE;
  RETURN jsonb_build_object('metrics',v_metrics,'alert_count',v_alerts);
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_capture(text) FROM PUBLIC, anon, authenticated, service_role;

-- Private worker. Its caller holds a row lock, making scheduled/manual execution exclusive.
CREATE OR REPLACE FUNCTION public.ai_ops_run_locked(p_agent_key text, p_trigger text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_agent public.ai_ops_agents%ROWTYPE;
  v_capture jsonb;
  v_alerts bigint;
  v_id uuid;
  v_error text;
  v_start timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO STRICT v_agent FROM public.ai_ops_agents WHERE agent_key = p_agent_key;
  BEGIN
    v_capture := public.ai_ops_capture(p_agent_key);
    v_alerts := (v_capture->>'alert_count')::bigint;
    INSERT INTO public.ai_ops_runs(agent_key,trigger_type,status,metrics,alert_count,started_at,triggered_by)
    VALUES(p_agent_key,p_trigger,'completed',v_capture->'metrics',v_alerts,v_start,auth.uid()) RETURNING id INTO v_id;
    IF v_alerts > 0 THEN
      UPDATE public.ai_ops_reviews SET latest_run_id=v_id, alert_count=v_alerts, updated_at=clock_timestamp()
      WHERE agent_key=p_agent_key AND status='pending';
      IF NOT FOUND AND NOT EXISTS (
        SELECT 1 FROM public.ai_ops_reviews r LEFT JOIN public.admin_tasks t ON t.id = r.task_id
        WHERE r.agent_key=p_agent_key AND (
          (r.status IN ('approved','dismissed') AND r.updated_at > clock_timestamp() - interval '24 hours')
          OR (r.status='approved' AND t.status NOT IN ('completed','cancelled'))
        )
      ) THEN
        INSERT INTO public.ai_ops_reviews(agent_key,latest_run_id,title,alert_count)
        VALUES(p_agent_key,v_id,v_agent.alert_title,v_alerts);
      END IF;
    ELSE
      UPDATE public.ai_ops_reviews SET status='cleared',latest_run_id=v_id,updated_at=clock_timestamp()
      WHERE agent_key=p_agent_key AND status='pending';
    END IF;
    UPDATE public.ai_ops_agents SET next_run_at=clock_timestamp()+make_interval(mins=>v_agent.interval_minutes) WHERE agent_key=p_agent_key;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_error = RETURNED_SQLSTATE;
    INSERT INTO public.ai_ops_runs(agent_key,trigger_type,status,error_code,started_at,triggered_by)
    VALUES(p_agent_key,p_trigger,'failed',v_error,v_start,auth.uid()) RETURNING id INTO v_id;
    UPDATE public.ai_ops_agents SET next_run_at=clock_timestamp()+interval '1 hour' WHERE agent_key=p_agent_key;
  END;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_run_locked(text,text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ai_ops_run_now(p_agent_key text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.ai_ops_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.ai_ops_agents WHERE agent_key=p_agent_key FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown agent' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.ai_ops_runs WHERE agent_key=p_agent_key AND finished_at > clock_timestamp() - interval '1 minute') THEN
    RAISE EXCEPTION 'Agent ran less than one minute ago; wait before rerunning' USING ERRCODE='22023';
  END IF;
  RETURN public.ai_ops_run_locked(p_agent_key,'manual');
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_run_now(text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.ai_ops_run_now(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.ai_ops_run_due(p_limit integer DEFAULT 4)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key text; v_id uuid; v_ids jsonb := '[]'::jsonb;
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  FOR v_key IN
    SELECT agent_key FROM public.ai_ops_agents WHERE enabled AND next_run_at <= clock_timestamp()
    ORDER BY next_run_at,agent_key LIMIT greatest(1,least(coalesce(p_limit,4),12)) FOR UPDATE SKIP LOCKED
  LOOP
    v_id := public.ai_ops_run_locked(v_key,'scheduled');
    v_ids := v_ids || jsonb_build_array(v_id);
  END LOOP;
  RETURN v_ids;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_run_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_ops_run_due(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.ai_ops_configure(p_agent_key text,p_enabled boolean,p_interval integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.ai_ops_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  IF p_enabled IS NULL OR p_interval IS NULL OR p_interval NOT IN (60,360,1440) THEN RAISE EXCEPTION 'Invalid configuration' USING ERRCODE='22023'; END IF;
  UPDATE public.ai_ops_agents SET enabled=p_enabled,interval_minutes=p_interval,
    next_run_at=CASE WHEN p_enabled AND NOT enabled THEN clock_timestamp()
      WHEN p_interval <> interval_minutes THEN clock_timestamp()+make_interval(mins=>p_interval) ELSE next_run_at END,
    updated_at=clock_timestamp() WHERE agent_key=p_agent_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown agent' USING ERRCODE='22023'; END IF;
  INSERT INTO public.ai_ops_events(agent_key,action,actor_id,details)
  VALUES(p_agent_key,'configured',auth.uid(),jsonb_build_object('enabled',p_enabled,'interval_minutes',p_interval));
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_configure(text,boolean,integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.ai_ops_configure(text,boolean,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.ai_ops_staff()
RETURNS TABLE(user_id uuid,display_name text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.ai_ops_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT DISTINCT r.user_id,coalesce(nullif(p.display_name,''),'Staff '||left(r.user_id::text,8))
  FROM public.user_roles r LEFT JOIN public.profiles p ON p.user_id=r.user_id
  WHERE r.role::text='staffadmin' ORDER BY 2;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_staff() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.ai_ops_staff() TO authenticated;

-- Exactly one review decision can create an internal staff task. No direct commerce actions.
CREATE OR REPLACE FUNCTION public.ai_ops_decide(p_review_id uuid,p_expected_run_id uuid,p_decision text,p_staff_id uuid DEFAULT NULL,p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_review public.ai_ops_reviews%ROWTYPE; v_agent public.ai_ops_agents%ROWTYPE; v_task uuid; v_staff_route text;
BEGIN
  IF NOT public.ai_ops_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved','dismissed') OR length(coalesce(p_note,''))>500 THEN RAISE EXCEPTION 'Invalid review decision' USING ERRCODE='22023'; END IF;
  IF p_decision='dismissed' AND nullif(btrim(coalesce(p_note,'')),'') IS NULL THEN RAISE EXCEPTION 'Dismissal reason is required' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_review FROM public.ai_ops_reviews WHERE id=p_review_id FOR UPDATE;
  IF NOT FOUND OR v_review.status <> 'pending' THEN RAISE EXCEPTION 'Review is no longer pending' USING ERRCODE='22023'; END IF;
  IF p_expected_run_id IS DISTINCT FROM v_review.latest_run_id THEN RAISE EXCEPTION 'Review changed; refresh before making a decision' USING ERRCODE='22023'; END IF;
  SELECT * INTO STRICT v_agent FROM public.ai_ops_agents WHERE agent_key=v_review.agent_key;
  v_staff_route := CASE v_review.agent_key
    WHEN 'stores' THEN '/staffadmin/store-applications'
    WHEN 'operations' THEN '/staffadmin/tasks'
    ELSE replace(v_agent.route,'/suadmin/','/staffadmin/') END;
  IF p_decision='approved' THEN
    IF p_staff_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_staff_id AND role::text='staffadmin') THEN
      RAISE EXCEPTION 'Select an existing staff administrator' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.admin_tasks(title,description,assigned_to_user_id,assigned_role_type,module_key,priority,status,due_date,created_by,updated_by)
    VALUES(v_review.title,'AI Operations review: '||v_review.alert_count||' matching records as of the latest scan. Verify the current records in '||v_staff_route||' using your existing permissions. No business action was taken automatically.' || CASE WHEN nullif(btrim(coalesce(p_note,'')),'') IS NOT NULL THEN ' Supervisor note: '||btrim(p_note) ELSE '' END,
      p_staff_id,'staffadmin',v_agent.module_key,'medium','pending',clock_timestamp()+interval '2 days',auth.uid(),auth.uid())
    RETURNING id INTO v_task;
  END IF;
  UPDATE public.ai_ops_reviews SET status=p_decision,task_id=v_task,reviewed_by=auth.uid(),review_note=nullif(btrim(coalesce(p_note,'')),''),updated_at=clock_timestamp()
  WHERE id=p_review_id;
  INSERT INTO public.ai_ops_events(agent_key,action,actor_id,details)
  VALUES(v_review.agent_key,'review_'||p_decision,auth.uid(),jsonb_build_object('review_id',p_review_id,'task_id',v_task));
  RETURN v_task;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_decide(uuid,uuid,text,uuid,text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.ai_ops_decide(uuid,uuid,text,uuid,text) TO authenticated;

-- Claim only the latest completed run for each agent for optional AI analysis.
-- One cost-bounded attempt per run, and no raw customer records leave the database.
CREATE OR REPLACE FUNCTION public.ai_ops_claim_summaries(p_limit integer DEFAULT 2)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_result jsonb; v_remaining integer;
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtext('tamrakar_ai_summary_budget')) THEN RETURN '[]'::jsonb; END IF;
  SELECT greatest(0,24-count(*)::integer) INTO v_remaining
  FROM public.ai_ops_runs WHERE ai_attempted_at >= clock_timestamp()-interval '24 hours';
  IF v_remaining=0 THEN RETURN '[]'::jsonb; END IF;
  WITH candidates AS (
    SELECT r.id FROM public.ai_ops_runs r
    WHERE r.status='completed' AND r.alert_count>0 AND r.ai_attempted_at IS NULL
      AND r.finished_at >= clock_timestamp()-interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM public.ai_ops_runs newer WHERE newer.agent_key=r.agent_key AND (newer.finished_at,newer.id)>(r.finished_at,r.id))
    ORDER BY r.finished_at DESC LIMIT least(v_remaining,greatest(1,least(coalesce(p_limit,2),4))) FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.ai_ops_runs r SET ai_attempted_at=clock_timestamp()
    FROM candidates c WHERE r.id=c.id
    RETURNING r.id,r.agent_key,r.metrics,r.alert_count
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'agent_key',c.agent_key,'metrics',c.metrics,'alert_count',c.alert_count)),'[]'::jsonb) INTO v_result FROM claimed c;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_claim_summaries(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_ops_claim_summaries(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.ai_ops_complete_summary(p_run_id uuid,p_summary text,p_model text,p_error text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  IF (p_error IS NULL AND (nullif(btrim(coalesce(p_summary,'')),'') IS NULL OR length(p_summary)>1600 OR nullif(btrim(coalesce(p_model,'')),'') IS NULL OR length(p_model)>100))
     OR (p_error IS NOT NULL AND p_error NOT IN ('provider_error','invalid_response')) THEN RAISE EXCEPTION 'Invalid summary result' USING ERRCODE='22023'; END IF;
  UPDATE public.ai_ops_runs SET ai_summary=CASE WHEN p_error IS NULL THEN p_summary ELSE NULL END,
    ai_model=CASE WHEN p_error IS NULL THEN p_model ELSE NULL END,ai_summary_at=clock_timestamp(),ai_error_code=p_error
  WHERE id=p_run_id AND status='completed' AND ai_attempted_at IS NOT NULL AND ai_summary_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'No pending summary' USING ERRCODE='22023'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_complete_summary(uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_ops_complete_summary(uuid,text,text,text) TO service_role;

-- An exact latest result per agent, independent of history pagination.
CREATE OR REPLACE FUNCTION public.ai_ops_latest_runs()
RETURNS SETOF public.ai_ops_runs LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT public.ai_ops_is_admin() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT DISTINCT ON (r.agent_key) r.* FROM public.ai_ops_runs r ORDER BY r.agent_key,r.finished_at DESC,r.id DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_ops_latest_runs() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.ai_ops_latest_runs() TO authenticated;
