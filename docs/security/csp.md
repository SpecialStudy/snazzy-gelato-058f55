# Content-Security-Policy (Report-Only rollout)

AndroDex ships a `Content-Security-Policy-Report-Only` response header from
`next.config.ts`, built by `buildCspReportOnly()` in `src/lib/security/csp.ts`.
Report-Only means the browser **reports** violations to the console/DevTools
but does **not block** anything yet, so existing flows keep working while we
observe real traffic before enforcement.

## Current policy

| Directive | Sources | Why |
| --- | --- | --- |
| `default-src` | `'self'` | Deny-by-default for anything not listed. |
| `base-uri` | `'self'` | Blocks `<base>` tag hijacking. |
| `object-src` | `'none'` | No plugins/embeds. |
| `frame-ancestors` | `'none'` | Clickjacking protection. |
| `frame-src` | `'none'` | No third-party frames. |
| `form-action` | `'self'` | Forms cannot post to attacker origins. |
| `script-src` | `'self'`, `'unsafe-inline'` (transitional) | Next.js hydration/bootstrap inline scripts. |
| `style-src` | `'self'`, `'unsafe-inline'` (transitional) | Next.js/Recharts/theme inline styles. |
| `img-src` | `'self'`, `data:`, `blob:`, exact `NEXT_PUBLIC_SUPABASE_URL` origin | Avatars, evidence previews, Supabase signed images. |
| `font-src` | `'self'`, `data:` | Bundled fonts. |
| `media-src` | `'self'`, `blob:`, exact Supabase origin | Voice notes / media previews. |
| `connect-src` | `'self'`, exact Supabase HTTPS + WSS origins | Auth, PostgREST, Storage signed URLs, Realtime websocket. |
| `worker-src` | `'self'`, `blob:` | JSZip/PDF export workers if used. |
| `manifest-src` | `'self'` | PWA manifest. |

The Supabase origins are derived from `NEXT_PUBLIC_SUPABASE_URL` at build time
(`parseOrigin`), producing the exact HTTPS origin and its `wss://` counterpart
for Realtime. **No wildcard hosts are used** (no `*.supabase.co`). When
`NEXT_PUBLIC_SUPABASE_URL` is missing or invalid, the Supabase sources are
simply omitted and `connect-src` collapses to `'self'` — the header is always
still emitted.

Production builds must set `NEXT_PUBLIC_SITE_URL` (HTTPS) and
`NEXT_PUBLIC_SUPABASE_URL`; both are validated/consumed without exposing
secrets.

## Why Report-Only first

Enforcing today would break known consumers:

1. Next.js App Router emits inline hydration scripts and inline JSON; a
   nonce/hash-based script policy requires moving CSP generation into
   per-request middleware/proxy and threading nonces through the root layout.
2. Recharts and `next-themes` set inline `style` attributes; removing
   `'unsafe-inline'` from `style-src` needs style hashes or a CSS-only theme
   approach.
3. Supabase Realtime uses a WebSocket to the exact project host; the CSP must
   stay in sync with the project URL per environment (Preview/production may
   differ).

Report-Only lets us validate the exact origins for auth, Realtime, Storage
signed URLs, API requests and exports on real Preview/production traffic
without user-visible breakage.

## Enforcement roadmap

1. **Observe (current):** merge Report-Only header; browse login, dashboard,
   Realtime notifications, Storage previews, report PDF/XLSX export, theme
   switch. Collect violation reports (optional `report-to`/`report-uri`
   endpoint is not configured yet; use DevTools console initially).
2. **Remove inline script allowance:** generate a per-request nonce in
   middleware/proxy (or Next.js supported nonce integration), pass it to
   `script-src` and Next.js, add `'strict-dynamic'`, drop `'unsafe-inline'`.
   Verify every auth/SSO callback and client chunk loads.
3. **Remove inline style allowance:** replace Recharts/theme inline style
   usage where feasible or add hashes; keep `'unsafe-inline'` only if still
   required by first-party libraries and documented.
4. **Switch header name:** rename the emitted header from
   `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in
   `next.config.ts` (`CSP_ENFORCE_HEADER_NAME`), optionally keeping Report-Only
   alongside for a short bake period.
5. **Calm period:** confirm no violations across auth, dashboard, tasks,
   attendance camera/photo uploads, bonuses, plans, reports and settings.
6. **Rollback:** reverting the header change is a one-line config change in
   `next.config.ts`; the app has no runtime dependency on the header.

## Testing and CI

- `tests/csp.test.ts` asserts the report-only header name, exact Supabase
  origins (`https://<ref>.supabase.co` + `wss://<ref>.supabase.co`), absence
  of wildcards, fail-safe behavior when the env is missing, and presence of
  the hardening directives (`object-src 'none'`, `frame-ancestors 'none'`,
  `base-uri 'self'`, `form-action 'self'`).
- `npm run build` exercises `next.config.ts` header injection.
- SQL/RLS tests run against a disposable PostgreSQL 17 database via
  `scripts/run-sql-tests.sh` (CI uses a `postgres:17` service container and
  `psql`; locally a disposable Supabase stack or Docker database works). The
  script applies `supabase/tests/bootstrap.sql`, every file in
  `supabase/migrations/` in order, then `supabase/tests/rls.test.sql` with
  `ON_ERROR_STOP=1`.
- Unit tests are run through `node scripts/verify-tests.mjs` in CI so a
  missing, empty, failing or skipped critical test file fails the job.
- CI requires no production credentials. The build job uses placeholder
  `NEXT_PUBLIC_*` values; the SQL job runs entirely in the disposable
  `postgres:17` service container. No service-role key or Supabase access
  token is needed.
