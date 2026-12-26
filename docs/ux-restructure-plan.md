# HUMAN (formerly AndroDex) — Rebrand and Task-First UX Restructuring Plan

Branch: `feat/human-ux-restructure` (created from `main` at `e8d6ca3`, no production deploy, no schema/RLS changes).

This is the Phase 1 audit. It describes the codebase as it exists today and the exact target of the
restructure. Any requirement that would need a schema, RLS, or server-authorization change would be
listed under "Conflicts / stop items" — there are none so far; everything below reuses existing
tables, RLS policies, server actions, and guards.

---

## 1. Stack, run commands, navigation components

### Stack

| Layer | What is used |
|---|---|
| Framework | Next.js 16.5.3 (App Router, Turbopack build, Server Components / Server Actions), React 19.3.1, TypeScript 5.9 |
| Styling | Tailwind CSS 4 (`@import "tailwindcss"` in `src/app/globals.css`, `@theme inline` tokens, `.dark` class variant) |
| Themes | `next-themes` (`Providers`, `theme` persisted on `profiles.theme`), `light` / `dark` / `system` |
| Data / Auth | Supabase SSR (`@supabase/ssr`, `src/lib/supabase/{server,client,middleware}.ts`), PostgreSQL RLS as tenant boundary, `src/proxy.ts` as first-line session guard |
| Icons / Charts | `lucide-react`, `recharts` (lazy-loaded via `src/components/charts/lazy-charts.tsx`) |
| Forms / Validation | `react-hook-form`, `zod` schemas in `src/lib/validation.ts` |
| i18n | Custom dictionaries `src/i18n/{en,uz,ru}.ts`, `useI18n()` client hook, `getServerI18n()` server helper, locale preference on `profiles.preferred_language` + `androdex_locale` cookie fallback. Tests enforce uz/ru/en key parity. |
| Mobile | Capacitor 9 Android wrapper (`android/`, `capacitor.config.ts`), push via `@capacitor/push-notifications` + FCM HTTP v1 (`src/app/api/push/dispatch/route.ts`) |
| Tests | Vitest (`tests/*.test.ts`, 12 files / 91 tests), SQL RLS suite in `supabase/tests/rls.test.sql` (not run locally) |

### Run commands

```powershell
npm.cmd run dev          # next dev -p 3100 (http://localhost:3100)
npm.cmd run build        # next build
npm.cmd run start        # next start -p 3100
npm.cmd run typecheck    # tsc --noEmit
npm.cmd run lint         # eslint .
npm.cmd test             # vitest run
npm.cmd run bootstrap:admin  # creates/promotes a super admin (existing script)
```

Local QA for this task uses the read-only Supabase mock (`%TEMP%\opencode\mock-supabase.mjs` on port
54399) with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399` and the existing demo accounts; no
production data is read or written.

### Brand / theme files

| File | Role |
|---|---|
| `brand/human-icon.png` | Supplied symbol (plus joined with vertical bar = "H"). Source for symbol-derived icons. |
| `brand/human-wordmark.jpg` | Supplied full logo ("Human" with the symbol as the H). Used on splash / login / auth panel. |
| `brand/human-mockup.jpg` | Style reference only (dark near-black with purple accent, not a layout source). |
| `src/components/brand.tsx` | `BrandMark` (logo tile) and `BrandLogo` (mark + name). Today a gold diamond mark, default name `AndroDex`. |
| `src/app/layout.tsx` | Root metadata (`title.default`, `title.template`, `description`, `applicationName`) and `viewport.themeColor`. |
| `src/app/globals.css` | Design tokens for light and dark themes, utility classes (`glass`, `native-tap`, `tile-deep`, `bg-hero-mint`, `glow-primary`, animations, safe-area helpers). Today mint-teal. |
| `src/app/(auth)/layout.tsx`, `src/app/(auth)/login/*`, `src/app/page.tsx` | Auth split panel, login page/form, landing page. |
| `src/app/manifest` (none yet) / `public/` (no static icons today) | App icon / favicon / manifest / splash assets are to be added. |
| `capacitor-web/index.html`, `capacitor-web/offline.html` | Static WebView fallback pages (title / messages say AndroDex). |
| `android/app/src/main/res/**` | Launcher icons (`mipmap-*`), splash (`drawable*`), notification icon (`drawable/ic_stat_androdex`), strings (`values/strings.xml`, `values-ru/strings.xml`), manifest. |
| `capacitor.config.ts` | `appId: 'uz.androdex.app'` (kept), `appName: 'AndroDex'` (rename to HUMAN), `server.url` (kept). |

### Navigation components (today)

| Component | Location | Behaviour today |
|---|---|---|
| `AppShell` | `src/components/layout/app-shell.tsx` | Authenticated chrome: desktop sidebar (256 px, deep teal, sections Workspace / Management / Insights / System), desktop top bar (page title + tagline, notification bell, language menu, theme menu, user menu), mobile app bar (logo + "AndroDex" + page title, notification bell, avatar/More button), mobile floating pill tab bar, and the admin "More" bottom sheet. Receives `user`, `locale`, `dict`, `initialUnread`. |
| `NAV_ITEMS` / `NAV_SECTIONS` / `SECTION_LABEL` | inside `app-shell.tsx` | Single list of 14 routes with `roles` arrays and sections. Employee sees Workspace (Home, My Tasks, Attendance) + System (Notifications, Profile, Settings); Plan/Performance/Bonuses are filtered out of the sidebar for employees because those items are role `ALL` but only listed in Insights... actually all `ALL` items are visible to employees in the sidebar. Admin only: Employees, Approvals, Stores, Reports; super_admin only: Audit. |
| `MobileTabBar` | inside `app-shell.tsx` | Employee: Home (`/dashboard`), My Tasks (`/tasks`), Attendance (`/attendance`), Profile (`/profile`) — 4 tabs. Admin: Home, Tasks, Attendance, Employees, More (grid icon opens `MobileSheet`) — 5 tabs. |
| `MobileSheet` | inside `app-shell.tsx` | Admin-only bottom sheet with every visible nav item as a grid of cards, locale selector, theme selector, sign-out. |
| `NotificationBell` | inside `app-shell.tsx` | Links to `/notifications`; unread badge kept fresh via Supabase Realtime on `notifications` + window event `androdex:notifications-changed` (also dispatched by `notifications-view.tsx` and `push-registration.tsx`). |
| `LanguageMenu` / `ThemeMenu` | inside `app-shell.tsx` | Desktop-only dropdowns calling `updateLocaleAction` / `updateThemeAction` (`src/actions/preferences.ts`). |
| `UserMenu` | inside `app-shell.tsx` | Desktop user dropdown: Profile, Settings, Sign out. |
| `(dashboard)/layout.tsx` | `src/app/(dashboard)/layout.tsx` | `requireAuth()`, unread count query, renders `AppShell` + `PushRegistration`. |
| `profile/page.tsx` | `src/app/(dashboard)/profile/page.tsx` | Profile plus a "quick links" card (Plans, Performance, Bonuses, Notifications, [Audit for super admin], Settings, sign-out) — today only used as extra links, not the primary hub. |
| `src/proxy.ts` | `src/proxy.ts` | Unauthenticated requests to protected prefixes (`/dashboard`, `/stores`, `/employees`, `/tasks`, `/approvals`, `/attendance`, `/plans`, `/performance`, `/bonuses`, `/reports`, `/audit`, `/notifications`, `/settings`, `/profile`) redirect to `/login?next=…`. |

Planned change: replace `NAV_ITEMS` / tab construction with explicit per-role navigation config
(employee / store_admin / super_admin) and make `MobileSheet` role-aware ("Profil" hub for
employees, "Yana" hub for managers, "Yana" for super admin). Route guards stay exactly as they are
today; hiding a link is never the authorization.

---

## 2. Roles, route guards, and authorization checks (real names from code)

### Roles

From `src/lib/types.ts`:

```ts
type UserRole = 'super_admin' | 'store_admin' | 'employee';
type MembershipRole = 'store_admin' | 'employee';
```

`AuthContext` (from `getAuthContext()` in `src/lib/auth/guards.ts`) exposes `userId`, `profile`,
`memberships`, `accessibleStoreIds`, `managedStoreIds`, `isSuperAdmin`, `isStoreAdmin`,
`canManage` (`isSuperAdmin || isStoreAdmin`).

### Route guards

| Guard | File | Behaviour |
|---|---|---|
| `requireAuth()` | `src/lib/auth/guards.ts` | Any authenticated user; unauthenticated → `/login`, deactivated → sign-out path. |
| `requireAdmin()` | same | `employee` → `redirect('/dashboard?denied=1')`; allows `store_admin` and `super_admin`. |
| `requireSuperAdmin()` | same | non-super-admin → `redirect('/dashboard?denied=1')`. |
| `requireEmployee()` | same | employee only (used where an employee-only screen exists). |
| `assertStoreAccess(ctx, storeId)` / `assertStoreManage(ctx, storeId)` / `assertRole(ctx, role)` | same | Store data isolation helpers (super admin any store; store admin only managed stores; employees only accessible/own data). |
| `getAuthContext()` | same | Resolves session user + profile + memberships; returns `null` when signed out. |
| `PROTECTED_PREFIXES` | `src/proxy.ts` | Session presence check for every dashboard prefix before rendering. |
| Action guards | `src/lib/auth/action-guards.ts` | `requireActionAuth()`, `requireActionAdmin()`, `requireActionSuperAdmin()`, `assertActionStoreManage(ctx, storeId)`, `assertActionStoreAccess(ctx, storeId)` — return/throw typed failures consumed by server actions. |

### Page-level guards (actual code)

| Route | Page guard | Additional authorization in the page / data |
|---|---|---|
| `/dashboard` | `requireAuth()` | `getDashboardData(ctx, …)` scopes stats/lists by `ctx.role` (employees only their own tasks/ranking row) and by RLS. |
| `/tasks` | `requireAuth()` | `isAdmin = ctx.role !== 'employee'`; RLS restricts employees to tasks assigned to them; UI hides assignee filter for employees. |
| `/tasks/[id]` | `requireAuth()` | RLS restricts visibility; `isAssignee = task.assigned_to === ctx.userId`; `manages = super_admin || managedStoreIds.includes(task.store_id)` gates `TaskAdminActions`; workflow only for `isAssignee`; review only when `manages` and there is a pending submission. |
| `/tasks/new` | `requireAdmin()` | Store list scoped to managed stores; action also calls `requireActionAdmin()` + `assertActionStoreManage`. |
| `/tasks/[id]/edit` | `requireAdmin()` | Same; edit action re-validates store manage. |
| `/approvals` | `requireAdmin()` | Pending submissions query scoped by RLS; `ReviewSubmission` calls `reviewTaskAction`. |
| `/attendance` | `requireAuth()` | `isAdmin = ctx.role !== 'employee'`; employees can only check in/out for themselves (RLS + action checks). |
| `/employees` | `requireAdmin()` | Store list filtered to `managedStoreIds` for store_admin; `canAssignStoreAdmin = super_admin`; `canManageUser` blocks store_admin from touching admins. |
| `/employees/[id]` | `requireAdmin()` | Same store scope; super admin can manage all. |
| `/stores` | `requireAdmin()` | Readable by both admins; `canManage = ctx.role === 'super_admin'` gates create/edit UI; store actions are `requireActionSuperAdmin()`. |
| `/plans` | `requireAuth()` | `canManage = role !== 'employee'`; create/edit only for managed stores (`ctx.role === 'super_admin' || ctx.managedStoreIds.includes(store.id)`). |
| `/performance` | `requireAuth()` | `canManage = role !== 'employee'`; admin aggregate per managed store; employee sees own score. |
| `/bonuses` | `requireAuth()` | `canManage = role !== 'employee'`; `isSuperAdmin` gates bonus-module/global controls. |
| `/reports` | `requireAdmin()` | Export route `/api/reports` re-authenticates; RLS scopes rows. |
| `/audit` | `requireSuperAdmin()` | Super admin only. |
| `/notifications` | `requireAuth()` | Query filtered by `user_id = ctx.userId`; actions call `requireActionAuth()` and operate on own rows. |
| `/profile` | `requireAuth()` | Own profile only; preferences update own row. |
| `/settings` | `requireAuth()` | Own profile/preferences/password for everyone; `system_settings` read only for `super_admin` (`updateSettingsAction` is `requireActionSuperAdmin()`). |
| `/login`, `/forgot-password`, `/reset-password` | none (redirect signed-in users) | Auth actions in `src/app/(auth)/actions.ts`. |
| `GET /api/push/dispatch` | `x-push-secret` (DB webhook) | Uses service role; not user-facing. |
| `GET /api/reports` | session auth inside handler | Export of report data scoped to caller. |

### Server action guards (already in code, unchanged)

- `src/actions/tasks.ts`: `createTaskAction` / `updateTaskAction` → `requireActionAdmin()` + `assertActionStoreManage(ctx, storeId)`; `advanceTaskAction` / `submitTaskAction` → `requireActionAuth()` (assignee check and transition check via `canTransition` / DB functions); `reviewTaskAction` → `requireActionAdmin()` + `assertActionStoreManage(ctx, task.store_id)`; `refreshOverdueTasksAction` → `requireActionAdmin()`.
- `attendance.ts`: `requireActionAuth()` for check-in/out; `requireActionAdmin()` for admin overrides.
- `bonuses.ts`, `plans.ts`, `performance.ts`: `requireActionAdmin()` + `assertActionStoreManage` on every write.
- `employees.ts`: `requireActionAdmin()`; store_admin restricted to target employees in managed stores by existing checks.
- `stores.ts`: `requireActionSuperAdmin()` for all writes.
- `settings.ts`: `updateSettingsAction` → `requireActionSuperAdmin()`; profile/password/preferences → `requireActionAuth()`.
- `notifications.ts`, `push.ts`, `preferences.ts`: `requireActionAuth()` on own data.
- `auth.ts`: sign-in/out/password-reset only.

**Constraint for this task:** no changes to these guards, RLS policies, or the SQL functions. The
restructure is presentation and routing only; every moved/renamed screen keeps the same server-side
guards on its route (old URLs keep working via redirect to the new location so guards still run).

---

## 3. Feature map

Format: `feature | current route | roles that can use it today | new location`. "Roles" comes from
the page guard plus the UI scoping actually enforced in code. `ALL` = `super_admin, store_admin,
employee`; `ADMINS` = `super_admin, store_admin`; `SUPER` = `super_admin`.

| Feature | Current route | Roles | New location |
|---|---|---|---|
| Role-aware home (today's overview, stats, charts, ranking) | `/dashboard` | ALL | Employee `/dashboard` = Asosiy (date + attendance status, **Bugungi vazifalar** largest, compact counts, upcoming deadlines — no admin stats/charts); Store manager `/dashboard` = Asosiy (pending approvals → overdue → today's completion → working now → attendance exceptions → upcoming deadlines, primary action **Yangi vazifa**); Super admin `/dashboard` = Asosiy (all-store overview, approvals, cross-store performance; config/reports/audit/admin moved to Yana). Same route, role-branched. |
| Task list / workspace | `/tasks` | ALL (employee sees own only) | **Vazifalar** central workspace: create → assign → monitor → review evidence → approve/return; always-visible search, status, overdue, "my tasks" (where applicable); collapsible filter panel (priority, store, employee — last two only for authorized roles); active-filter count + reset; mobile compact cards, desktop table/list. Employees get their own task list (same route, scoped). |
| New task | `/tasks/new` | ADMINS | Kept at `/tasks/new`; primary action from Vazifalar and manager Asosiy (**Yangi vazifa**). |
| Task detail / evidence / review | `/tasks/[id]` | ALL (RLS; employee assignee only) | Kept at `/tasks/[id]`; one tap from employee Asosiy; instructions, deadline, status, manager return comment, evidence upload + submit on one screen (inline section, no separate modal required); approve/return next to evidence. |
| Edit task | `/tasks/[id]/edit` | ADMINS (managing store) | Kept at `/tasks/[id]/edit`; reachable from task detail via secondary menu. |
| Approvals queue | `/approvals` | ADMINS | Kept at `/approvals`; reachable from manager Asosiy "pending approvals" block's *view all*, from Vazifalar ("Submitted for review" filter / review action), and from task detail. Not a Yana primary item but still reachable. |
| Attendance (employee check-in/out, admin history/exceptions) | `/attendance` | ALL | Employee tab **Davomat**; manager tab **Davomat**; super admin keeps reachable via Yana + Asosiy exception links. Page unchanged in capability. |
| Employees list | `/employees` | ADMINS (scoped to managed stores for store_admin) | Manager tab **Xodimlar**; super admin tab **Xodimlar**; also in Yana for super admin. |
| Employee detail | `/employees/[id]` | ADMINS | Kept; reachable from Xodimlar. |
| Stores | `/stores` | ADMINS (manage only SUPER) | Super admin tab **Do‘konlar**; store manager Yana → **Do‘kon boshqaruvi** (read-only for store_admin unless existing UI allows). |
| Plans | `/plans` | ALL (manage for admins) | Employee → Profil → Rejalar; manager Yana → **Rejalar**; super admin Yana → Rejalar. |
| Performance | `/performance` | ALL (admin/own view) | Employee → Profil → Samaradorlik; manager Yana → **Samaradorlik**; super admin Yana → Samaradorlik. |
| Bonuses & penalties | `/bonuses` | ALL (manage for admins) | Employee → Profil → Bonus va jarimalar; manager Yana → **Bonus va jarimalar**; super admin Yana → Bonus va jarimalar. |
| Reports + export | `/reports`, `/api/reports` | ADMINS | Manager Yana → **Hisobotlar**; super admin Yana → Hisobotlar. Route/API kept. |
| Audit log | `/audit` | SUPER | Super admin Yana → Audit jurnali; never available to store_admin (guard unchanged). |
| Notifications center (reads items, mark read, link follows stored link) | `/notifications` | ALL | Employee → Profil → Bildirishnomalar (and top-bar bell); manager/super admin Yana → **Bildirishnoma sozlamalari** → notifications center (label adjustment, same route; bell remains everywhere). |
| Profile / preferences (name, phone, language, theme, password) | `/profile` | ALL | Employee tab **Profil** (hub for Plans, Performance, Bonuses, Notifications, Settings, Audit if super admin, sign out); manager/super admin via user menu and Yana sheet (existing quick links stay reachable). |
| System settings | `/settings` | ALL (global admin block only SUPER) | Employee → Profil → Tizim sozlamalari; manager Yana → **Tizim sozlamalari**; super admin Yana → Tizim sozlamalari (with Global settings block). |
| Auth: login | `/login` | public | Kept; UI rebranded. |
| Auth: forgot / reset password | `/forgot-password`, `/reset-password` | public | Kept; UI rebranded. |
| Landing page | `/` | public | Kept; UI rebranded (name, tagline, no mockup-only auth buttons/pages). |
| Auth callback | `/auth/callback` | public | Kept; untouched (technical). |
| Push dispatch API | `/api/push/dispatch` | system webhook | Kept; technical identifiers untouched (channel id kept). |
| Push registration (native) | mounted in `(dashboard)/layout.tsx` | ALL | Kept; visible strings in title use new name (app name / channel display name). |

Old URLs / notifications / deep links keep resolving: every route above stays at its current path
(no path renames), so no redirects are strictly required; links are reorganized only in navigation.
If any route were moved, a redirect from the old path would be added and the destination keeps the
same guard — there are no planned path renames.

---

## 4. Existing task statuses and allowed transitions

Source of truth: `src/lib/types.ts` and `src/lib/domain.ts`.

### Stored statuses (`TaskStatus`, 8)

`new`, `accepted`, `in_progress`, `submitted`, `approved`, `rejected`, `overdue`, `cancelled`.

### Transitions (`TASK_TRANSITIONS`)

| From | Allowed to |
|---|---|
| `new` | `accepted`, `cancelled`, `overdue` |
| `accepted` | `in_progress`, `cancelled`, `overdue` |
| `in_progress` | `submitted`, `cancelled`, `overdue` |
| `submitted` | `approved`, `rejected`, `cancelled` |
| `rejected` | `in_progress`, `submitted`, `cancelled`, `overdue` |
| `overdue` | `in_progress`, `submitted`, `approved`, `rejected`, `cancelled` |
| `approved` | (none) |
| `cancelled` | (none) |

### Employee workflow actions (`EMPLOYEE_ACTIONS`)

| Status | Actions the assignee can take |
|---|---|
| `new` | `accept` (`advanceTaskAction`) |
| `accepted` | `start` (`advanceTaskAction`) |
| `in_progress` | `submit` (`submitTaskAction`, requires ≥1 evidence file) |
| `rejected` | `start`, `submit` |
| `overdue` | `start`, `submit` |
| `submitted` | (awaiting review — shown as banner) |
| `approved` / `cancelled` | (terminal) |

Review: `reviewTaskAction` on a `pending` submission → `approved` or `rejected` (reject requires a
comment; the comment is the "returned for correction" feedback). `cancelled` is a manager action
(`canTransition(task.status, 'cancelled')` + store manage).

### Prompt's six display labels → existing statuses

| Prompt label | Existing storage | Notes |
|---|---|---|
| New | `new` (and `accepted` is the intermediate "accepted" state) | `accepted` has no separate prompt label; it is displayed with its own existing label ("Qabul qilingan" / "Принята" / "Accepted"). |
| In progress | `in_progress` (also `accepted` is between new and in progress) | Prompt's flow "New → In progress" maps to existing `new → accepted → in_progress`; the intermediate `accepted` step must not be removed. |
| Submitted for review | `submitted` (+ submission `pending`) | Existing label "Tekshiruvda" / "На проверке" / "Submitted" is a display alias. |
| Approved | `approved` | Terminal. |
| Returned for correction | `rejected` (submission `rejected` with `review_comment`) | Existing label "Rad etilgan" / "Отклонена" / "Rejected". Display alias "Qaytarilgan" / "Возвращена на доработку" / "Returned for correction" can be used as the display label for `rejected` where the prompt requires it (same status, no new stored value). |
| Overdue | **Derived** — `isTaskOverdue(task)` = open status + `deadline < now`; UI shows effective status `overdue`. There is also a stored `overdue` value written by the overdue refresh (DB function / `refreshOverdueTasksAction`). | Not a new status. Dashboard derives effective status via `isTaskOverdue(task) ? 'overdue' : task.status`; tasks list uses `effectiveTaskStatus`. |
| (existing extra) Cancelled | `cancelled` | Not in the prompt's six labels; kept because existing feature/logic must not be removed. |

**Findings / missing vs prompt:** the prompt's six labels do not include the existing `accepted`
(needed between new and in progress) or `cancelled` statuses. Both are kept and displayed using
existing translations. No new status, transition, or schema change is required. Overdue remains
derived in the UI (as today) with stored `overdue` still supported; we will not add a stored-only
overdue concept.

---

## 5. Baseline checks (before any change, on `feat/human-ux-restructure` = `main` `e8d6ca3`)

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm.cmd run typecheck` | Pass — 0 errors |
| Lint | `npm.cmd run lint` | 0 errors, 5 warnings (all pre-existing `react-hooks/incompatible-library` warnings) |
| Unit tests | `npm.cmd test` | 12 files / 91 tests passed |
| Production build | `npm.cmd run build` | Pass — Next.js 16.5.3 compiled, TypeScript OK, 22 static pages generated, all 25 routes built |

### Rebrand match inventory (from `git grep -i androdex` excluding lockfile / screenshots / migrations)

User-visible strings to change to "HUMAN" (identifier, where, action):

| Area | Matches | Action |
|---|---|---|
| Brand component | `src/components/brand.tsx` (`name = 'AndroDex'`, gold mark SVG) | Replace mark with HUMAN symbol, default name `HUMAN`; add tagline. |
| Root metadata | `src/app/layout.tsx` (`title.default`, `title.template`, `description`, `applicationName`) | Rename to HUMAN + tagline "Work Smarter. Achieve More." (uz/ru/en description via i18n metadata where practical). |
| Auth layout | `src/app/(auth)/layout.tsx` (`ctx ? 'AndroDex' : t('brand.appName')`) | Rename; auth panel dark + purple accent, wordmark. |
| App shell | `src/components/layout/app-shell.tsx` (two hardcoded "AndroDex" sidebar + mobile header) | Replace with `dict.brand.appName` (HUMAN) + new wordmark/mark. |
| i18n dictionaries | `src/i18n/{en,ru,uz}.ts` — `brand.appName`, `auth.loginSubtitle`, `landing.aboutDescription` (or similar key at line ~139/141) | "HUMAN", tagline; keep uz/ru/en parity. |
| PDF report footer | `src/lib/reports-export.ts:141` (`AndroDex · …`) | "HUMAN · …". |
| Capacitor web fallback | `capacitor-web/index.html` (title, h1), `capacitor-web/offline.html` (title, message) | "HUMAN" (keep `https://androdex.vercel.app` redirect URL). |
| Capacitor config | `capacitor.config.ts` `appName: 'AndroDex'` | `HUMAN`; keep `appId` and `server.url`. |
| Android strings | `android/app/src/main/res/values/strings.xml` (`app_name`, `title_activity_main`, `update_message`, `update_permission_message`), `values-ru/strings.xml` (update messages) | "HUMAN" in human-readable strings; keep `package_name`/`custom_url_scheme` (`uz.androdex.app`). |
| Android updater UI strings | `android/app/src/main/java/uz/androdex/app/AppUpdater.java:237` (`request.setTitle("AndroDex " + …)`) | "HUMAN " + version; keep package, TAG, PREFS_NAME. |
| Android manifest | `AndroidManifest.xml` (`androdex_default`, `@drawable/ic_stat_androdex`) | These are technical resource/channel ids referenced by push code (`PUSH_CHANNEL_ID = 'androdex_default'`) — keep to avoid breaking existing push channels; new launcher icons are added under new names. Report as kept. |
| Package metadata | `package.json` `"name": "androdex"`, `"description"` mentions AndroDex | Description is user-visible-ish docs: rename description text to HUMAN (and fix mojibake). Keep package `name` to avoid lockfile churn? — `name` is a technical npm identifier; keep it and report as kept (or rename only description). |
| `.env.example` | header comment + `NEXT_PUBLIC_APP_NAME=AndroDex` | Update comments/example value to HUMAN (no real env touched). |
| Docs | `README.md`, `PROGRESS.md`, `docs/features/push-notifications.md`, `docs/security/csp.md`, existing screenshot docs | Update product-name prose in README docs? The task says replace every user-visible "AndroDex" in the app; docs are not in-app, but README title/description and new release notes should use HUMAN; historical docs/links/artifact names that are technical (URLs, project names, APK file names) stay. List each touched/kept item in final report. |
| Tests | `tests/validation.test.ts:209` (`platformName: 'AndroDex'` — fixture value), `tests/site-url.test.ts` (`androdex.vercel.app` — technical URL), `tests/push.test.ts` (`androdex-test` — fixture ids) | Keep test fixtures/technical URLs (not user-visible). No test behavior depends on product name; check after changes. |

Technical identifiers deliberately kept (not renamed in this task; listed for separate decision):
npm package name `androdex`; Vercel project/domain `androdex`, `https://androdex.vercel.app`;
Supabase project/ref `naruhoyuwmgrzryvvtam`; Android `applicationId` / `namespace`
`uz.androdex.app`; deep-link scheme; `android:value="androdex_default"`, drawable
`ic_stat_androdex`; Java package `uz.androdex.app`, `TAG = "AndroDexUpdater"`, `PREFS_NAME =
"androdex_updater"`, APK file prefix `androdex-<version>.apk`; `PUSH_CHANNEL_ID =
'androdex_default'`; storage key `androdex.push.registration.v1`; locale cookie `androdex_locale`;
window event `androdex:notifications-changed`; `SAFE_BASE = 'https://androdex.invalid'`; log
prefixes `[androdex:…]` / `[androdex]`; localStorage/cookie names; report download filename prefix
`androdex-<type>-<from>_<to>.<ext>` (could be renamed with low risk, but it is a filename
convention — keep and report); CI test DB names `androdex_test`; SQL test GUC `androdex.*`; storage
paths/buckets/env vars; GitHub workflow artifact names; `supabase/config.jsonc` URLs; all
`docs/screenshots/*` historical files and links; `ICM/` and personal files untouched.

---

## Conflicts / stop items

None. Every requirement above maps onto existing routes, roles, guards, tables, and task
transitions. No migrations, RLS edits, or authorization changes are needed. If implementation
reveals anything that would require one, work stops and it is reported instead.
