# Android push notifications

Android push notifications are delivered through Firebase Cloud Messaging (FCM)
HTTP v1 to the Capacitor app (`uz.androdex.app`). In-app notifications and
Supabase Realtime remain the source of truth; push is an additional delivery
channel for the same `public.notifications` rows.

## What triggers a push

A Supabase Database Webhook fires on every `INSERT` into `public.notifications`
and calls `POST /api/push/dispatch`. Because every notification already comes
from the database triggers/RPCs, these events are covered automatically:

| Event | Recipient |
|---|---|
| `task_assigned` | Assigned employee |
| `task_submitted` | Store admins of that store only (not super admins) |
| `task_approved`, `task_rejected`, `task_overdue`, `task_due_soon` | Assigned employee |
| `check_in`, `check_out` | Store admins of that store only |
| `system` | Target user |

Push is always enabled for the signed-in Android app; there is no in-app
preference toggle. The user can still deny notification permission in Android
system settings.

## Architecture

```
DB trigger/RPC -> public.notifications INSERT
  -> Supabase Database Webhook (x-push-secret)
    -> POST /api/push/dispatch (Vercel, Node.js runtime)
      -> push_tokens for the recipient (service_role, read-only lookup)
      -> FCM HTTP v1 messages:send (service account OAuth token)
        -> Android device -> notification tap -> in-app link
```

- **Token registration**: the Android client calls the
  `register_push_token` RPC through `registerPushTokenAction`. The RPC is
  `SECURITY DEFINER`, requires an active user, accepts Android tokens only and
  reassigns a token to the current user on a shared device. Direct
  `INSERT`/`UPDATE` on `push_tokens` is disabled by RLS.
- **Logout**: `SignOutButton` calls `unregister_push_token` before signing out,
  clears local storage and unregisters the FCM token so the next user on the
  same phone does not inherit the previous user's notifications.
- **Tap routing**: the link must be a same-origin path such as `/tasks/<id>`,
  `/attendance` or `/notifications`. Absolute URLs and protocol-relative URLs
  are rejected both by the server payload builder and the client.
- **Deduplication**: the FCM notification `tag` is the notification id, so a
  webhook retry updates the existing tray notification instead of duplicating
  it.
- **Privacy**: notification visibility is `PRIVATE` on the Android channel and
  in the FCM payload, so content is hidden on the lock screen.

## One-time setup

### 1. Firebase project

1. Create a Firebase project in the Firebase console (a Google account is
   required; the project can use the free Spark plan for FCM).
2. Add an Android app with package name `uz.androdex.app` (no SHA-1 is required
   for FCM).
3. Download `google-services.json`.
4. In Firebase Project settings -> Service accounts, generate a new private key
   and download the service-account JSON.

### 2. Repository secret for APK builds

Add a GitHub Actions repository secret `GOOGLE_SERVICES_JSON` containing the
full contents of `android/app/google-services.json`. The Android workflow
writes it to `android/app/google-services.json` during the build and removes it
afterwards. Keep the file out of git.

### 3. Vercel environment variables (Production)

Add these environment variables in Vercel -> project `androdex` -> Settings ->
Environment Variables (Production; add them to Preview only when Preview Supabase
envs are configured):

| Name | Value |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Full service-account JSON (raw JSON or base64). Alternatively use `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`. |
| `PUSH_DISPATCH_SECRET` | Random high-entropy secret, e.g. `openssl rand -hex 32`. |

Never commit either value. The service-account JSON is only read server-side by
`src/lib/push/fcm.ts`.

### 4. Apply the migration

Apply `supabase/migrations/20260101000900_push_notifications.sql` to the hosted
`androdex` project (`naruhoyuwmgrzryvvtam`) before deploying the web code:

```bash
supabase db push --remote
```

### 5. Supabase Database Webhook

In Supabase Dashboard -> Database -> Webhooks, create a webhook:

- Name: `push-notifications`
- Table: `public.notifications`
- Events: `INSERT`
- Type: `HTTP Request`
- Method: `POST`
- URL: `https://androdex.vercel.app/api/push/dispatch`
- Headers:
  - `Content-Type: application/json`
  - `x-push-secret: <same value as PUSH_DISPATCH_SECRET>`
- Body: default JSON payload (`record`, `type`, `table`, `schema`)

Do not enable the webhook until the Vercel env vars are set and the deployment
is live. The route returns `503` when either the secret or FCM config is
missing.

### 6. Deploy and build the APK

1. Deploy the web app (`vercel --prod --yes` in this repo).
2. Run the Android APK workflow (Actions -> Android APK -> Run workflow) with a
   higher `version_code` than the installed build. The workflow now fails with
   a clear error if `GOOGLE_SERVICES_JSON` is missing.

Existing installs of the old APK cannot receive push until they are updated to
the new APK, because the native plugin and Firebase config are inside the APK.
Web-only changes continue to load without an APK rebuild.

## Testing

1. Install the new APK, sign in as an employee and allow notification
   permission.
2. Verify a row exists in `public.push_tokens` for that user after login.
3. As a store admin, assign a task to the employee -> employee should receive
   "New task assigned" (foreground and background).
4. As the employee, submit the task -> only store admins of that store receive
   "Task submitted for review".
5. Approve/reject the task -> employee receives the result.
6. Check in / check out -> store admins receive the attendance notification.
7. Tap a notification -> the app opens the relevant task/attendance page.
8. Log out and verify the token row is gone; sign in as another user on the
   same device and verify the new token belongs to the new user.
9. Mark an old token as invalid (or uninstall the app) and send a notification;
   the route should prune an `UNREGISTERED` token on the next dispatch.

## Operations and limitations

- **FCM deduplication**: the FCM notification `tag` is the notification id, so
  a replayed webhook updates the existing tray notification instead of
  duplicating it. Supabase Database Webhooks send `pg_net` HTTP requests
  asynchronously and do not automatically retry non-2xx responses; delivery
  counts and failures are visible in Vercel Function logs (counts only).
- **Stale tokens** (`UNREGISTERED`, `SENDER_ID_MISMATCH`, HTTP 404) are deleted
  automatically by the dispatch route.
- **No delivery history table**: delivery diagnostics are limited to FCM
  responses and Vercel function logs (counts only; tokens and notification
  content are never logged). Add a delivery log later if per-user delivery
  reporting is needed.
- **Android only** for now. iOS/Web require additional client and credential
  work; the database RPC intentionally rejects non-Android platforms.
- **Preview deployments** still need their own Supabase env vars; do not point
  preview at production webhook URLs.
- **Firebase Spark plan** is sufficient for FCM; no billing account is required
  for the free tier.
