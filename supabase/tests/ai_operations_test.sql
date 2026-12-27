-- AI operations DB boundary checks (requires migrated test database + pgTAP).
BEGIN;
SELECT plan(29);
SELECT is((SELECT count(*)::integer FROM public.ai_ops_agents),12,'12 registered monitoring agents');
SELECT ok(NOT has_table_privilege('anon','public.ai_ops_runs','SELECT'),'anonymous cannot read run data');
SELECT ok(NOT has_table_privilege('authenticated','public.ai_ops_reviews','INSERT'),'client cannot insert review records directly');
SELECT ok(NOT has_table_privilege('authenticated','public.ai_ops_agents','UPDATE'),'client cannot alter agent configuration directly');
SELECT ok(NOT has_function_privilege('authenticated','public.ai_ops_capture(text)','EXECUTE'),'raw capture callable only by private worker');
SELECT ok(NOT has_function_privilege('authenticated','public.ai_ops_run_due(integer)','EXECUTE'),'scheduled worker restricted');
SELECT ok(NOT has_function_privilege('anon','public.ai_ops_run_now(text)','EXECUTE'),'manual scan not public');
SELECT ok(NOT has_function_privilege('authenticated','public.ai_ops_claim_summaries(integer)','EXECUTE'),'model summary claim restricted');
SELECT ok(NOT has_function_privilege('authenticated','public.ai_ops_complete_summary(uuid,text,text,text)','EXECUTE'),'model response cannot be forged by browser');
SELECT ok(has_function_privilege('service_role','public.ai_ops_run_due(integer)','EXECUTE'),'service worker can schedule');
SELECT ok(has_function_privilege('authenticated','public.ai_ops_decide(uuid,uuid,text,uuid,text)','EXECUTE'),'review RPC exists for guarded superadmins');
SELECT lives_ok($$ SELECT public.ai_ops_capture('orders') $$,'orders source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('inventory') $$,'inventory source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('marketplace') $$,'marketplace source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('repair') $$,'repair source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('trade_in') $$,'trade_in source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('stores') $$,'stores source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('subscriptions') $$,'subscriptions source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('finance') $$,'finance source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('support') $$,'support source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('seo') $$,'seo source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('content') $$,'content source schema is available');
SELECT lives_ok($$ SELECT public.ai_ops_capture('operations') $$,'operations source schema is available');

-- The function-level authorization must deny an authenticated request with no admin role.
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT throws_ok($$ SELECT public.ai_ops_run_now('orders') $$,'42501','Not authorized','non-admin scan rejected');
SELECT throws_ok($$ SELECT public.ai_ops_latest_runs() $$,'42501','Not authorized','non-admin latest results rejected');
SELECT throws_ok($$ SELECT public.ai_ops_decide('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','dismissed',NULL,'test') $$,'42501','Not authorized','non-admin review rejected');
SELECT throws_ok($$ SELECT public.ai_ops_run_due(4) $$,'42501','Not authorized','non-service scheduler call rejected');

-- Explicitly fail an unknown test-only agent; capture failure is recorded rather than treated as zero alerts.
SELECT set_config('request.jwt.claim.sub','',true);
INSERT INTO public.ai_ops_agents(agent_key,title,description,module_key,route,alert_title,interval_minutes)
VALUES('test_invalid_agent','Test','Test','settings','/suadmin/settings','Test alert',60);
SELECT lives_ok($$ SELECT public.ai_ops_run_locked('test_invalid_agent','manual') $$,'invalid agent failure is persisted');
SELECT is((SELECT status FROM public.ai_ops_runs WHERE agent_key='test_invalid_agent' ORDER BY finished_at DESC LIMIT 1),'failed','unknown monitor is never reported clear');

SELECT * FROM finish();
ROLLBACK;
