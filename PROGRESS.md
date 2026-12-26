# AndroDex — build status

> Last updated: 2026-12-19. Implementation is complete, hosted on Vercel
> (https://androdex.vercel.app), backed by a hosted Supabase project
> (provisioned, migrated, seeded with the first super admin, verified).
> See `README.md` for setup and the smoke checklist. The app is online-only
> (no offline mode).

## State: live Supabase project configured

| Check | Command / target | Result |
|---|---|---|
| Types | `npm run typecheck` | clean |
| Lint | `npm run lint` | 0 errors, 5 warnings (`react-hooks/incompatible-library` from React Hook Form `watch()`) |
| Unit tests | `npm run test` | 4 files, 30 tests passed |
| Production build | `npm run build` | succeeded (Next.js 16.5.3, Turbopack); 25 routes |
| SQL RLS suite | `supabase/tests/rls.test.sql` on hosted project | **passed** (all assertions, rolled back) |
| Auth smoke | Supabase JS sign-in + RLS | passed; signups blocked; anon reads denied |
| Dev server | `npm run dev` → http://localhost:3100 | stopped (not running) |
| Production (web) | https://androdex.vercel.app | deployed; login works from external browser |

### Vercel deployment

- Project: `just-me-98db/androdex` (Vercel CLI 69.5.1, logged in as `specialstudy`), Hobby plan, region `iad1`.
- Production URL: **https://androdex.vercel.app** (HTTPS, required for GPS/camera).
- Env vars set for Production: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Config), `SUPABASE_SERVICE_ROLE_KEY` (Secret), `NEXT_PUBLIC_SITE_URL=https://androdex.vercel.app`, `FIREBASE_SERVICE_ACCOUNT_JSON` (Secret, base64 service-account JSON), `PUSH_DISPATCH_SECRET` (Secret).
- GitHub auto-deploy is not connected (Vercel could not access the repo); deploy with `vercel --prod --yes` from the repo root.
- Vercel CLI added `VERCEL_OIDC_TOKEN` to `.env.local` (gitignored) and `.vercel/` is created locally (gitignored).
- Vercel plugin and skills are installed in OpenCode (`vercel-plugin`); Vercel MCP is configured by the plugin but still needs `/mcps` authentication.
- Supabase Auth Site URL / redirect URLs updated to the Vercel production URL (plus localhost:3100 for dev).

### Hosted Supabase project

- Project: **androdex** — ref `naruhoyuwmgrzryvvtam` — region `eu-central-1` (Frankfurt) — org "Special study".
- URL: `https://naruhoyuwmgrzryvvtam.supabase.co`
- `.env.local` is populated (URL, anon key, service role key, `NEXT_PUBLIC_SITE_URL=http://localhost:3100`). It is gitignored — never commit or share it.
- All migrations through `20260101000900_push_notifications.sql` applied via `supabase db push --remote --yes`.
- Supabase Database Webhooks integration + `pg_net` installed; trigger `push_notifications` on `public.notifications` INSERT calls `https://androdex.vercel.app/api/push/dispatch` with the `x-push-secret` header.
- Firebase project `androdex-3c828` (Spark plan), Android app `uz.androdex.app` registered; `google-services.json` stored as GitHub secret `GOOGLE_SERVICES_JSON` (and gitignored at `android/app/google-services.json` for local builds).
- Auth config pushed via `supabase config push`: signups **disabled**, min password length 8, Site URL `https://androdex.vercel.app`, redirect URLs include production `/auth/callback`, `/reset-password` and the localhost:3100 dev URLs.
- First super admin created: `admin@androdex.app` (display name "AndroDex Admin"). Password is stored in `supabase/.temp/admin-credentials.txt` (gitignored). Change it after first login via Settings → Security.
- DB password for CLI `db push` is in `supabase/.temp/db-password.txt` (gitignored).
- Local Supabase config lives in `supabase/config.jsonc` (generated with `supabase init`, pulled from remote then edited). Port **3100** is used because a separate OpenHR app already occupies port 3000 on this machine. The existing OpenHR project (`jdldatdnarkfgmgtbnby`, tables `announcements`, `outreach_*`, etc.) was **not modified**.

### Bug found and fixed during live SQL testing

`review_task()` used `CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END` assigned to enum columns, which PostgreSQL types as `text`. Fixed with explicit enum casts in `20260101000200_functions_triggers.sql` and applied to the hosted project through metadata-only migration `20260101000600_fix_review_task_enum_cast.sql`. The full RLS suite then passed.

## What is implemented

**Database (`supabase/migrations/`, apply in filename order)**

| File | Contents |
|---|---|
| `20260101000000_extensions_and_enums.sql` | pgcrypto/citext, enums, `try_uuid`, `distance_metres`, `touch_updated_at` |
| `20260101000100_core_tables.sql` | 16 tables (profiles, stores, memberships, tasks, history, submissions, attachments, attendance, plans, rules, records, performance, notifications, audit, settings, push tokens), FKs, checks, indexes |
| `20260101000200_functions_triggers.sql` | auth helpers, profile/membership/task/bonus guards, notification + audit triggers, RPCs `advance_task`, `submit_task`, `review_task`, `check_in`, `check_out`, `refresh_overdue_tasks`, `notify_due_soon_tasks`, `recalc_employee_performance`, `log_audit`, `notify_user`; privilege hardening |
| `20260101000300_rls_policies.sql` | RLS on every table, default deny, per-role/store policies |
| `20260101000400_storage_and_views.sql` | 3 private buckets + path-scoped storage policies, `v_attendance_daily` |
| `20260101000500_realtime_notifications.sql` | `notifications` in `supabase_realtime` publication + `REPLICA IDENTITY FULL` |
| `20260101000600_fix_review_task_enum_cast.sql` | enum casts in `review_task()` (metadata-only, safe to re-apply) |
| `20260101000700_security_hardening.sql` | Geofence result/photo constraints, storage/bonus/upload hardening, push-token RLS policies |
| `20260101000800_audit_authorization_hardening.sql` | Central audit action catalog, fail-closed audit authorization, task evidence requirements |
| `20260101000900_push_notifications.sql` | Android push token RPCs (`register_push_token`, `unregister_push_token`), token length constraint, direct INSERT/UPDATE disabled |

**Application**

- Config: `package.json` (dev/start on port 3100), `tsconfig.json`, `next.config.ts` (security headers, 40 MB action body limit, PDF font tracing), `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.mts`, `.env.example`, `.gitignore`, `supabase/config.jsonc`.
- Auth & shell: `src/proxy.ts` (Next 16 session refresh + route guard), Supabase server/browser/admin clients, login/forgot/reset password, callback route, `AppShell` with sidebar, language/theme menus, realtime notification bell.
- Pages: dashboard, tasks (list/new/edit/detail with evidence), approvals, attendance (GPS + selfie), plans, performance, bonuses, notifications, stores, employees (list/detail), reports, audit, settings, profile.
- Server actions for every module with server-side authorization (`requireActionAuth/Admin/SuperAdmin`, `assertActionStoreManage`) and typed `ActionResult` errors.
- Reports: preview + real `.xlsx` (ExcelJS) and `.pdf` (jsPDF + autotable, embedded DejaVu fonts) via `/api/reports`, RLS-scoped.
- i18n uz/ru/en with dictionary parity tests; light/dark/system themes.

## Verification notes

- `npm run build` regenerated `tsconfig.json` (`jsx: "react-jsx"`).
- The 5 remaining lint warnings are informational: Next 16's React Compiler skips memoization for components using React Hook Form's `watch()`.
- The SQL suite (`supabase/tests/rls.test.sql`) wraps everything in a transaction and rolls back. It was executed successfully against the hosted project via `supabase db query --remote=naruhoyuwmgrzryvvtam --yes -f supabase/tests/rls.test.sql`. The super-admin profile count assertion is `>= 7` because the bootstrapped admin profile already exists.
- Re-run the SQL suite only against this project (or another disposable/dev database), never production with real data.

## Demo data (2026-12-20)

- Store: `AndroDex Demo Supermarket` (Toshkent, Chilonzor; 41.2856, 69.2034; 200 m geofence; 09:00–21:00 Asia/Tashkent).
- Demo accounts: 1 store admin (`demo.admin@androdex.app`) and 3 employees (`demo.aziz@`, `demo.malika@`, `demo.jasur@`). Passwords are intentionally not stored in the repository.
- Seeded data: 8 tasks across `new`, `accepted`, `in_progress`, `submitted`, `approved` (2), `overdue`, `rejected`; 11 attendance rows (1 open shift); 2 plans; 2 bonus/penalty rules; 3 bonus/penalty proposals.
- Verified via 21 API/DB checks (task accept/start/submit/review flow, geofence check-in/out, RLS visibility, performance recalculation) and the production UI (`/dashboard`, `/tasks`, `/employees`, `/attendance`).
- Fixed Uzbek formatting (`src/lib/format.ts`): Chromium lacks `uz-UZ` ICU data, so dates/numbers/relative times are now formatted deterministically to avoid SSR hydration mismatches and mixed-language labels on Android WebView.

## External configuration still to consider

1. Optional: configure custom SMTP for invites/password resets (default Supabase mailer has strict rate limits).
2. Optional: schedule `refresh_overdue_tasks()` and `notify_due_soon_tasks()` with `pg_cron` (SQL in README).
3. Android release keystore backup and credentials are stored outside the repo at `C:\Users\Inomjon\Documents\AndroDex-Secrets\` (never commit; losing them prevents updating installed APKs).
4. Vercel Hobby plan is for non-commercial use; upgrade to Pro if/when AndroDex becomes commercial.

## Android APK

- Capacitor 9 wrapper `android/` loads `https://androdex.vercel.app` (online-only); offline shows `capacitor-web/offline.html`.
- GitHub Actions workflow `.github/workflows/android-apk.yml` builds signed release APKs when a `v*` tag is pushed or manually dispatched.
- **v1.0.0 APK:** https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/download/v1.0.0/androdex-1.0.0.apk (1.04 MB, signed, `versionName 1.0.0`, `applicationId uz.androdex.app`).
- Release page: https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/tag/v1.0.0
- **v1.0.2 APK:** https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/download/v1.0.2/androdex-1.0.2.apk (signed, `versionName 1.0.2`). Adds Android hardware back navigation inside the WebView; at the root screen Back moves the app to the background instead of closing it. Release page: https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/tag/v1.0.2
- **v1.0.3 APK:** https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/download/v1.0.3/androdex-1.0.3.apk (signed, `versionName 1.0.3`). Adds in-app updates: the app checks `releases/latest/download/latest.json` on resume and offers a one-tap download + system install. Each release also publishes stable `androdex-latest.apk` and `latest.json` assets. Release page: https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/tag/v1.0.3
- **v1.2.0 APK:** https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/download/v1.2.0/androdex-1.2.0.apk (signed, `versionName 1.2.0`). Ships the mint-teal redesign for mobile and desktop (mint hero headers, deep teal sidebar, floating pill bottom navigation, 24px cards, pill buttons/inputs, DateBlock task rows, ProgressRing, StatStrip, rounded More sheet, login/landing refresh, light/dark themes). Web changes load without rebuilding the APK; v1.2.0 is offered as an in-app update to earlier installs. Release page: https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/tag/v1.2.0
- **v1.1.0 APK:** https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/download/v1.1.0/androdex-1.1.0.apk (signed, `versionName 1.1.0`). Ships the task-first mobile UX for employees and managers (role-based 4/5-tab navigation, role-specific dashboards, mobile task cards and detail layout, optional attendance selfie with location states, mobile employee cards). Web changes load without rebuilding the APK; v1.1.0 is offered as an in-app update to v1.0.3 installs. Release page: https://github.com/SpecialStudy/snazzy-gelato-058f55/releases/tag/v1.1.0

## Mint-teal redesign (v1.2.0, 2026-12-26)

- Design tokens rewritten for light (soft mint background, teal primary) and dark (deep teal/navy surfaces, mint primary) themes; gold reserved for brand marks.
- Shared primitives: pill buttons/inputs/selects, 24px cards, `CardLink`, mint gradient `Avatar`, `DateBlock`, `ProgressRing`, 3-column `StatStrip`; badge/modal/chart tokens updated.
- Navigation: deep teal desktop sidebar with mint active pill, glass mobile app bar, floating dark pill mobile tab bar with mint active pill, rounded 32px More sheet with pill preference toggles.
- Screens: dashboards (admin + employee), tasks, task detail, attendance, employees, profile/settings, login, landing — mobile 390px/320px and desktop 1440px, light and dark.
- No database migrations, RLS/auth changes or new i18n strings; `formatDayMonth` added with tests in `tests/format.test.ts`. Screenshots: `docs/mint-teal-redesign-screenshots.md`.

## Task-first mobile UX (v1.1.0, 2026-12-26)

- Employee 4-tab navigation (Home, My Tasks, Attendance, Profile) and manager 5-tab navigation (Home, Tasks, Attendance, Employees, More) with scrollable More sheet, safe areas and scroll lock.
- Role-specific dashboards with period filters: employee today's tasks/overdue/upcoming/progress/notifications/attendance; manager today's stats, pending approvals, overdue, working now, exceptions and quick task creation.
- Task list: mobile cards, collapsible secondary filters with active count/clear, assignee filter, honest "mark overdue tasks" refresh label.
- Task detail: mobile metadata panel, manager task attachments, submission history and reviewer feedback.
- Attendance: selfie optional, browser file picker separated from live camera, location states and geofence distance note; mobile history cards.
- Employees: mobile cards with profile/tasks/edit actions; desktop table preserved.
- Localization updated in uz/ru/en; no database migrations or production DB changes. Plan and screenshots: `docs/mobile-task-first-ux-plan.md`, `docs/mobile-task-first-ux-screenshots.md`.

## Mobile feedback fixes (2026-12-21)

- Android APK v1.0.2 handles hardware/gesture Back via `OnBackPressedCallback`: navigates WebView history when possible, otherwise moves the task to the background.
- Bonus & penalty rules show localized metric names (e.g. `Bajarilgan vazifalar` instead of `completed_tasks`) and the rule form uses a localized metric selector.
- Bonus summary now states that approved totals come only from approved records (not rule amounts), shows approved record counts and displays pending bonus/penalty amounts separately.
- Android APK v1.0.3 adds in-app updates (`AppUpdater.java`): fetches the latest release manifest at most once per 6 hours, compares `versionCode`, and offers a one-tap download via `DownloadManager` + system package installer (`REQUEST_INSTALL_PACKAGES`, `FileProvider`). "Keyinroq" remembers the skipped version until a newer one appears. Users install v1.0.3 once manually; all later updates are in-app. Web content already updated automatically.

## Native-app redesign & speed pass (2026-12-20)

- Visual refresh: light/dark design tokens (`globals.css`), rounded soft-shadow cards, refreshed buttons/inputs/PageHeader/StatCard/charts and login screen.
- Mobile app shell: compact glass top bar (brand, page title, notifications, initials avatar), floating pill bottom tab bar (Home, Tasks, Attendance, role tab, More) and a bottom-sheet "More" menu with language, theme and sign-out; `viewport-fit=cover`, safe-area padding, tap-highlight removal and native press states.
- Desktop shell: dark navy command sidebar with lime active indicator and glass top bar.
- Speed: `vercel.json` pins functions to `fra1` (Frankfurt, near Tashkent and Supabase `eu-central-1`); Supabase JWT verification now uses local `getClaims()` (cached ES256 JWKS) instead of network `getUser()` in proxy and server guards; added dashboard `loading.tsx` skeleton; dashboard charts are lazy-loaded via `next/dynamic`.
- Shared web assets update existing APK installs immediately; no APK rebuild is required for these UI/performance changes.
- **Android push notifications (live, pending APK install):** `@capacitor/push-notifications` is wired into the authenticated shell, `push_tokens` is managed by RPCs, and `/api/push/dispatch` sends FCM HTTP v1 messages from the Supabase notification trigger. Firebase project `androdex-3c828`, secrets, migration, webhook trigger and Vercel production env are configured; install the new APK (`v1.0.1`) to activate push on devices. See `docs/features/push-notifications.md`.

## Known limitations (by design)

- Bonus/penalty records are proposals; nothing is auto-deducted from payroll.
- In-app notifications via Realtime plus Android FCM push; no iOS/Web push and no email notifications beyond Supabase Auth emails.
- `late_grace_minutes` is a global setting; geofence radius is per store.
- Super-admin performance "submitted" counts aggregate across stores for multi-store employees (minor known limitation).
- No mock/seed data is shipped.
