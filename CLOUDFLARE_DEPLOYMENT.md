# Cloudflare Pages migration — staging first

The existing Netlify configuration is retained for rollback. This branch adds Cloudflare Pages static response headers and pins Node 22. Vite copies public/_headers to dist. Pages provides SPA fallback to index.html without a root 404.html. No database migration is performed.

## Build settings
- Framework: Vite
- Root: repository root
- Build: npm run verify
- Output: dist
- NODE_VERSION: 22
- Branch: migration/cloudflare-pages (dedicated staging project; no production domain yet)
- Disable other branch deployments until approved.

## Access and testing
Use a separate test Supabase project or leave credentials unset for initial build. Configure Cloudflare Access to restrict preview URLs AND the staging project's primary pages.dev hostname before connecting any test data. Noindex is not authentication. Do not add production credentials or service_role/secret keys to GitHub or VITE_ variables. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (publishable/anon key only) in dashboard build variables. Set feature flags only as needed. Keep signup disabled for internal use. Follow TESTING.md for Auth, RLS, deep links, exports and security checks. Generate and commit a verified npm lockfile before production. Audit dependency vulnerabilities.

After acceptance, add the approved production hostname, configure Supabase Auth URL allowlist and test again. Do not change DNS, database schema or remove Netlify before sign-off. Retain existing hosting as rollback and do not reuse operational data for unrelated public applications.
