import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { isFcmConfigured, sendFcmMessage } from '@/lib/push/fcm';
import { buildFcmMessage, type PushNotificationRecord } from '@/lib/push/payload';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NOTIFICATION_TYPES = [
  'task_assigned',
  'task_due_soon',
  'task_overdue',
  'task_submitted',
  'task_approved',
  'task_rejected',
  'check_in',
  'check_out',
  'system',
] as const;

const webhookSchema = z.object({
  type: z.literal('INSERT'),
  table: z.literal('notifications'),
  schema: z.literal('public'),
  record: z.object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    title: z.string().min(1).max(200),
    message: z.string().min(1).max(1000),
    type: z.enum(NOTIFICATION_TYPES),
    link: z.string().max(500).nullable().optional(),
    created_at: z.string().min(1).max(64),
  }),
});

/** Constant-time secret comparison; missing values never match. */
function secretMatches(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const INVALID_TOKEN_CODES = new Set(['UNREGISTERED', 'SENDER_ID_MISMATCH']);

/**
 * POST /api/push/dispatch
 *
 * Called by a Supabase Database Webhook on INSERT into public.notifications.
 * Requires the `x-push-secret` header to equal PUSH_DISPATCH_SECRET. The route
 * uses service_role only to read the recipient's device tokens; notification
 * content and tokens are never logged.
 */
export async function POST(request: Request) {
  const expectedSecret = process.env.PUSH_DISPATCH_SECRET;
  if (!expectedSecret) {
    return NextResponse.json({ error: 'push_not_configured' }, { status: 503 });
  }

  if (!secretMatches(request.headers.get('x-push-secret'), expectedSecret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_payload' }, { status: 400 });
  }

  if (!isFcmConfigured()) {
    return NextResponse.json({ error: 'fcm_not_configured' }, { status: 503 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: 'service_role_missing' }, { status: 503 });
  }

  const row = parsed.data.record;
  const record: PushNotificationRecord = {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    message: row.message,
    type: row.type,
    link: row.link ?? null,
    createdAt: row.created_at,
  };

  const { data: tokens, error: tokenError } = await admin
    .from('push_tokens')
    .select('token')
    .eq('user_id', record.userId)
    .eq('platform', 'android')
    .limit(20);

  if (tokenError) {
    console.error('[androdex:push] token lookup failed:', tokenError.code ?? 'unknown');
    return NextResponse.json({ error: 'token_lookup_failed' }, { status: 503 });
  }

  const devices = (tokens ?? [])
    .map((entry) => (typeof entry.token === 'string' ? entry.token : ''))
    .filter((token) => token.length > 0);

  if (devices.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, removed: 0, failed: 0 });
  }

  const invalidTokens: string[] = [];
  let sent = 0;
  let failed = 0;
  let retryableFailure = false;

  await Promise.all(
    devices.map(async (token) => {
      const result = await sendFcmMessage(buildFcmMessage(record, token));

      if (result.ok) {
        sent += 1;
        return;
      }

      failed += 1;
      if (result.retryable) {
        retryableFailure = true;
        return;
      }

      if (INVALID_TOKEN_CODES.has(result.errorCode ?? '') || result.status === 404) {
        invalidTokens.push(token);
      }
    }),
  );

  let removed = 0;
  if (invalidTokens.length > 0) {
    const { error: deleteError, count } = await admin
      .from('push_tokens')
      .delete({ count: 'exact' })
      .in('token', invalidTokens)
      .eq('user_id', record.userId);
    if (deleteError) {
      console.error('[androdex:push] stale token cleanup failed:', deleteError.code ?? 'unknown');
    } else {
      removed = count ?? 0;
    }
  }

  if (failed > 0) {
    console.warn('[androdex:push] delivery incomplete:', { sent, failed, removed, retryableFailure });
  }

  return NextResponse.json(
    { ok: !retryableFailure, sent, removed, failed, retryable: retryableFailure },
    { status: retryableFailure ? 503 : 200 },
  );
}
