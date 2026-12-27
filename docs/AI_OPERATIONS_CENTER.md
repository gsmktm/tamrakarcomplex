# Tamrakar Complex — AI Operations Center V1
Written: 2026-12-27 (Sunday, Nepal time) · Implementation branch · Not a production release

## Purpose
An auditable operations layer on top of the existing Tamrakar Complex React + Supabase marketplace and Airflow worker. The 12 agents scan real database counts, detect queues and operational exceptions, produce optional language-model advisories, and route approved follow-up work into the existing `admin_tasks` system. The current chatbot, payments, commerce functions, shop subscriptions and role model remain unchanged.

## Control center
Super Admin → Command Center → AI Operations (`/suadmin/ai-operations`).
- See latest successful/failed scans and actual alert counts, next scheduled due dates, and observed scheduler activity.
- Pause/resume an agent's schedule, choose hourly, six-hourly or daily frequency, or manually run it.
- Review an exception and inspect its existing source module. Approve only after selecting an existing staff administrator (creates exactly one internal task), or dismiss with a reason.
- View recent run history, AI summaries and configuration/review activity.
- A schedule flag means eligible for scheduling, not proof that an Airflow worker is deployed. An overdue flag and observed scheduled runs make this distinction visible.

## Registered agents
| Agent | Canonical source | Default frequency | Review condition |
|---|---|---|---|
| Order & Fulfilment | `orders` | Hourly | Stale open orders |
| Inventory & Price Quality | `store_products` | 6 hours | Store products with missing or nonpositive effective price |
| Used Device Marketplace | `sell_listings` | Hourly | Pending sell listings |
| Repair Service Desk | `repair_requests` | Hourly | Repair jobs idle for more than 48 hours |
| Sell, Exchange & Valuation | `sell_phone_leads` | Hourly | Unassigned new trade-in leads |
| Store Onboarding | `store_applications` | 6 hours | Store applications requiring review |
| Store Subscription Lifecycle | `stores + store_packages` | Daily | Active paid plans ending within seven days |
| Finance & Payout Review | `store_payouts` | 6 hours | Pending, payable, disputed or failed payouts |
| Customer Support | `contact_messages` | Hourly | Unread customer contact messages |
| SEO & Product Discovery | `products` | Daily | In-stock catalog products with incomplete metadata |
| Publishing & Content Quality | `articles` | Daily | Published articles with missing metadata |
| Team & Operations | `admin_tasks` | 6 hours | Overdue internal tasks |

## System flow
```
Existing marketplace tables
    → fixed server-owned aggregate queries
    → ai_ops_runs (metrics, timing, failure code)
    → deduplicated ai_ops_reviews
    → Super Admin approval → existing staff task
    → optional aggregate-only AI advisory
```

- The database takes row locks, so overlapping manual and scheduled runs cannot run the same agent simultaneously. A manual scan is rate-limited to one per minute per agent. Failed scans remain failed and do not clear reviews; scheduled failure retry is one hour.
- A pending review is unique per agent. A clean scan clears the pending review; recent decisions suppress repeated alerts for 24 hours, and an open approved task suppresses another assignment until it closes. The alert is a queue count, not a unique customer count.
- A scheduled batch has up to four agents. Airflow checks every 15 minutes, so first-run registration and backlog processing can take multiple cycles.
- The optional model never receives raw customer/customer-service records, IMEIs, names, phones, emails, payment details, order IDs, credentials, or arbitrary instructions from database rows. Only allowlisted metric keys with nonnegative integer values and a fixed agent key can leave the worker. It produces a plainly labeled advisory and has no commerce tools or write privileges.
- The AI worker makes at most one claim per run, summarizes latest completed runs with alerts only, and shares a rolling 24-attempt/day database cap. Provider auth/configuration is opt-in, default disabled; scans remain functional without it. A crashed claim is not automatically re-billed; run a later scan.
- All new tables are RLS protected with read-only authenticated privileges and a canonical `user_roles` Super Admin check. RPCs separate interactive admin work from service-role scheduling. Review notes are reflected as plain text, never HTML.
- No automatic payouts, refunds, order cancellation, stock/price edits, listing publication, role changes, customer outreach, Google changes or scraping. Existing unrelated Airflow DAGs are unchanged.

## Deployment sequence (staging first)
1. Confirm migration history and backup the database. Use a staging Supabase project with a safe dataset; do not reset production.
2. Apply `supabase/migrations/20261227090000_ai_operations_center.sql` using the normal migration workflow. Verify 12 configured agents. Ensure all canonical source tables exist and every capture succeeds; the supplied SQL integration test checks this.
3. Run `npm ci && npm run build && npm run lint && npm test && npm run check-routes && npm run check:migrations`. Run `supabase test db` against a migrated test database, including `supabase/tests/ai_operations_test.sql`.
4. Verify as Super Admin, staff, store admin and anonymous user; only Super Admin can access the dashboard and results. Create/approve/dismiss a test review with a staging staff account. Check exactly one task is created, and no source business data is modified.
5. Deploy the frontend using the existing cPanel workflow only after review; the production deployment workflow is triggered by pushes to main. Do not merge before migration, staging, owner approval and CI pass.
6. Deploy both new Python files from `airflow/dags` together into the existing Airflow 3.1+ DAGs folder. In the isolated worker secret manager set `TAMRAKAR_SUPABASE_URL` and `TAMRAKAR_SUPABASE_SERVICE_KEY` (same environment used by existing Airflow DAGs; never browser variables). Ensure DAG `tamrakar_ai_operations` parses and is unpaused in staging. Observe scheduled scan history.
7. Optional model: establish an authorized OpenAI API project and billing cap; provide `OPENAI_API_KEY`, `TAMRAKAR_AI_MODEL` (specific available model), `TAMRAKAR_AI_ENABLED=true` and optional `TAMRAKAR_AI_SUMMARIES_PER_CYCLE=1`. Set the provider model after confirming access, pricing and data-sharing policy. This integration uses the Responses API with aggregate-only input, no model tools, bounded output and no response storage request. Do not put the key in Git or any VITE variable. The worker is optional; no AI configuration means factual scans only.
8. Monitor first 24 hours for missed scans, schema errors, review deduplication, AI budget and operational latency. To pause, switch schedules off in the dashboard and pause the DAG. To disable AI specifically, set `TAMRAKAR_AI_ENABLED=false`. Do not drop the audit tables during rollback.

### Local tests
```sh
python3 -m unittest discover -s airflow/tests -p 'test_*.py'
python3 -m py_compile airflow/dags/tamrakar_ai_operations.py airflow/dags/tamrakar_ai_operations_utils.py
```
SQL tests require Supabase/pgTAP with the actual schema. Provider calls require a configured API key and are not invoked by privacy-boundary tests.

## Explicit next integrations (not enabled by this release)
- Customer-facing conversational commerce/repair assistant: integrate the existing chatbot with retrieval from verified public catalog, store-directory permissions and safe account-specific order APIs. Do not grant a public model service access.
- Google Search Console/Merchant Center and Google Business Profile: use authorized property/account OAuth, read-only reports and draft SEO/feed corrections; require owner review before public edits.
- WhatsApp, email and SMS: opt-in recipients, permitted templates, unsubscribe/quiet hours, delivery logs and an approval workflow before sending.
- Store-scoped AI assistant for inventory imports, demand trends, offer drafts and live-sale scheduling: use verified store membership, per-store RLS and subscription entitlement checks.
- Native payment-reconciliation, refund and price-change proposals: explicit operator review via existing server-authoritative idempotent RPCs; never delegate financial authorization to an LLM.
- Customer search/recommendations, product enrichment, fraud triage, live campaigns and analytics: use verified data and human escalation, not fabricated listings/reviews or automated account restrictions.

These are integration phases rather than claims of completed production services. This branch supplies the first operational foundation and preserves existing data and APIs.
