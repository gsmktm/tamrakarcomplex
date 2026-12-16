# TamrakarComplex.com AI Business & Revenue System v1.0
Written: 2026-12-16 (Wednesday) | Version: 1.0 | Deployment: not activated

## Implementation
Super Admin → Command Center → AI Business Center (`/suadmin/ai-business`).
The existing Super Admin role guard protects the screen. The additive migration creates a
separate work-item table with RLS, restricted column grants and database-stamped,
one-time review decisions. No write into canonical catalog, sales or service tables.

The four exact counts are read-only, using existing tables. Unavailable counts are not
presented as zero. These are operational signals, not audited revenues or profit.
The revenue calculator uses quantity × assumed conversion × contribution margin
minus incremental cost. The public-lead scorer requires a date within 30 UTC calendar
days, URL, exact pain point and manually checked buying intent and service fit. It
does not retrieve or verify the link or authorize contact.

## Operator workflow
1. Choose one of eight roles; review the relevant existing marketplace workflow.
2. Collect and redact relevant sources, reports or task notes. Optionally include aggregate signals.
3. Copy prepared instructions to an approved AI tool (manual by design; no key or automatic charges).
4. Independently verify the output; paste only a redacted draft, confirm redaction, then save.
5. Review evidence and output and record approve/reject. The approval is only a review decision;
   use existing platform workflows for any separately authorized action. Revisions are new drafts.

## Activation checklist
- Review branch and run build, lint, route and migration checks, Vitest, and existing browser check.
- On a staging Supabase database, apply the additive migration, regenerate Database types when practical.
- With suadmin, verify the new nav item opens and counts are available or marked unavailable.
- Save a draft, reload and approve it; verify review actor and date are stamped by the database.
- Attempt second review, draft modification and deletion as an authenticated user; all must fail.
- Verify anonymous, regular user, staffadmin and storeadmin cannot read or mutate the work-item table.
- Test invalid lead dates and URLs, zero conversion, loss scenario, missing inputs,
  offline errors and mobile layout. Verify no operations are triggered by approval.
- Obtain owner approval before production migration/deploy and before outbound actions.

## Next implementation milestones
- M2: opt-in server-side AI provider and usage limits; never expose provider secrets in the browser.
- M3: permitted public research connectors (source freshness, deduplication and human verification),
  content analytics and catalog-safe AI assistance.
- M4: audited financial aggregation and opportunity attribution, with owner-approved definitions.
- M5: SOP and staff task handoffs with scoped access and explicit action grants.
- M6: knowledge-product authoring and campaign workflows; no automatic publication.

No fetched social leads, real customer info, live financial claims, provider credentials,
production application, or external outreach are included in this change.
