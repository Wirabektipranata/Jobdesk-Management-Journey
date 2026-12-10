// Fail closed before an online staging build. No network requests or secrets logged.
const env = process.env;
function fail(message) {
  console.error('Staging preflight: ' + message);
  process.exit(1);
}
const refPattern = /^[a-z0-9]{20}$/;
const staging = env.EXPECTED_STAGING_PROJECT_REF?.trim();
const production = env.PRODUCTION_PROJECT_REF?.trim();
if (!staging || !production || !refPattern.test(staging) || !refPattern.test(production) || staging === production) fail('Set distinct valid staging and production project references.');
let url;
try { url = new URL(env.VITE_SUPABASE_URL ?? ''); } catch { fail('Invalid Supabase URL.'); }
if (url.protocol !== 'https:' || url.hostname !== staging + '.supabase.co' || url.port || url.username || url.password || url.search || url.hash || url.pathname !== '/') fail('Supabase URL does not match the approved staging project.');
const key = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
let valid = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
if (!valid) {
  try {
    const parts = key.split('.');
    if (parts.length === 3 && parts.every(Boolean)) {
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      valid = claims.role === 'anon' && claims.ref === staging;
    }
  } catch { valid = false; }
}
if (!valid) fail('Expected a publishable key or staging anon JWT; privileged keys are forbidden.');
if (env.VITE_DEMO_MODE !== 'false') fail('Set VITE_DEMO_MODE=false.');
console.log('Staging preflight passed (configuration only; no connection or permission verified).');
