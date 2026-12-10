# V4 multi-organization integration / release plan

Status: development baseline only. This document does not authorize a production deploy or a database migration.

## Source of truth

- GitHub main is the currently merged V3 baseline; develop V4 on this branch.
- Supabase PostgreSQL/Auth/Storage remains the authoritative operational database. Do not replicate business records into Cloudflare D1 or Netlify.
- Cloudflare Workers and Netlify are delivery surfaces for the same frontend commit. Build independently with environment-specific public configuration; use a single canonical production host after acceptance.
- Keep production serving its current release during development. Do not change DNS, production Worker, Netlify production deploy, existing auth settings or database schema from this branch.

## Environment contract

| Variable | Meaning |
| --- | --- |
| VITE_SUPABASE_URL | HTTPS URL of the intended environment |
| VITE_SUPABASE_ANON_KEY | Matching project's publishable or legacy anon key (browser-visible) |
| VITE_DEMO_MODE | false |
| EXPECTED_STAGING_PROJECT_REF | Approved staging project reference for the preflight |
| PRODUCTION_PROJECT_REF | Production project reference for the deny check |

Set staging values only in isolated preview contexts. Do not commit environment files, credentials, access tokens, real customer data or storage exports. Never put service_role or secret keys into VITE variables. Run `node scripts/v4-staging-preflight.mjs` from an environment with the variables exported before an online staging build. This validates the URL target and public key format; it does not prove authorization or that a publishable key belongs to the target project.

CI deliberately runs with empty Supabase config and never deploys or applies SQL. A passing build is not a passing online integration test.

## Implementation gates

1. Obtain read/write authorization for the separate staging project; compare schema, grants, functions, triggers, RLS, Storage policies, and migration ledger against the current production baseline. Reconcile manual SQL upgrades without rerunning initial schema on an existing database. Use synthetic users and test records; do not clone production personal data into previews.
2. Introduce organization memberships (one account, multiple organizations, role scoped to membership), divisions, team membership, workgroups and reporting lines. Preserve original IDs and historical records. Backfill the legacy organization before enforcing tenant columns. Design tenant-qualified foreign keys and scoped uniqueness.
3. Replace legacy global-role RLS with membership-aware policies on all operational data and indirect children, reports, audit events, RPCs, and private Storage. Check both old and new rows on update, restrict role changes to trusted administration, and prevent cross-organization reassignment. Do not enable a tenant switcher until database isolation is tested.
4. Implement workspace switcher with membership validation and cache/session cleanup; dynamic PIC/staff hierarchy, task delegation, submission, approval, reminders and reporting. Preserve daily jobdesk, reports, password recovery and current theme behavior.
5. Verify with separate synthetic accounts for each role in two organizations. Test direct API requests (including guessed IDs, inserts, updates, deletes, RPCs, exports and signed attachment access), cross-tenant membership escalation, revoked memberships, and regression of existing workflows. Require zero unauthorized reads/writes.
6. Build one reviewed commit for both delivery targets with the correct environment configuration. Test SPA deep links, auth redirects, file access and CSP. Verify provider-specific settings and release SHA separately; successful frontend compilation does not validate runtime config. Use short-lived preview access and staging-only credentials.
7. Require backup/restore rehearsal, UAT and explicit approval before production schema migration or promotion. Use an expand/backfill/validate/contract sequence; document rollback and the fact that rolling back frontend assets does not roll back database state.

## Proposed V4 roles

Platform administration is separate from organization data access. Organization Admin and Management act only within memberships; PIC/team lead manages authorized teams; Staff works on assigned tasks; Viewer is read-only within granted scope. Cross-organization support access must be time-bounded and audited.

## Outstanding

- Verify staging authorization and actual schema.
- Inspect Cloudflare build source, environment and current deployed commit; reconcile configuration with repo without modifying active Worker.
- Inspect Netlify deploy contexts and ensure preview does not point to production.
- Implement and validate tenant schema and policies on staging; no SQL migration is included in this baseline.
- Review whether this commercial source repository should be private, including downstream deploy integration implications.
