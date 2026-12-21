import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  AVATARS_BUCKET,
  ATTENDANCE_PHOTOS_BUCKET,
  TASK_EVIDENCE_BUCKET,
  isOwnUploadPath,
  type ValidatedFile,
} from '@/lib/storage/paths';
import { logStorageEvent, removeObject, uploadObject } from '@/lib/storage/signed';

export type UploadBucket =
  | typeof TASK_EVIDENCE_BUCKET
  | typeof ATTENDANCE_PHOTOS_BUCKET
  | typeof AVATARS_BUCKET;

export interface StoreUploadInput {
  /** Caller-scoped client, used for the audit RPC (auth.uid() = caller). */
  callerSupabase: SupabaseClient;
  bucket: UploadBucket;
  /** Server-generated path from `taskEvidencePath` / `attendancePhotoPath` / `avatarPath`. */
  path: string;
  file: ValidatedFile;
  storeId?: string;
}

/**
 * Assert the server-generated path belongs to the caller (and store where
 * applicable) before writing with the privileged client.
 */
export function assertOwnUploadPath(input: {
  bucket: UploadBucket;
  path: string;
  actorId: string;
  storeId?: string;
}): void {
  if (
    !isOwnUploadPath({
      bucket: input.bucket,
      path: input.path,
      actorId: input.actorId,
      storeId: input.storeId ?? null,
    })
  ) {
    throw new Error('INVALID_ATTACHMENT_PATH');
  }
}

/**
 * Persist a validated upload to a private bucket using the server-only client
 * and write its audit event through the caller session.
 *
 * Direct client uploads are blocked by storage RLS (no INSERT policies for
 * authenticated); this server action is the only upload path and has already
 * verified content magic bytes, MIME/extension consistency, size limits,
 * authorization and a server-generated random object name.
 *
 * If the audit write fails the exception propagates; callers run
 * `discardServerUpload` to remove the object.
 */
export async function storeServerUpload(input: StoreUploadInput & { actorId: string }): Promise<string> {
  assertOwnUploadPath({
    bucket: input.bucket,
    path: input.path,
    actorId: input.actorId,
    storeId: input.storeId,
  });
  const admin = createAdminClient();
  await uploadObject(admin, input.bucket, input.path, input.file);
  try {
    await logStorageEvent(input.callerSupabase, input.bucket, input.path, 'storage.uploaded');
  } catch (error) {
    // Never leave an unaudited object behind; remove it best-effort and
    // surface the original audit failure.
    try {
      await removeObject(admin, input.bucket, input.path);
    } catch {
      // best-effort rollback
    }
    throw error;
  }
  return input.path;
}

/**
 * Best-effort rollback for uploads that never completed their workflow. Logs
 * the deletion first (the audit RPC verifies the object exists) then removes
 * the object with the server-only client.
 */
export async function discardServerUpload(
  callerSupabase: SupabaseClient,
  bucket: UploadBucket,
  path: string,
): Promise<void> {
  try {
    await logStorageEvent(callerSupabase, bucket, path, 'storage.deleted');
  } catch (error) {
    console.error(
      '[androdex:storage] cleanup audit failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
  }
  try {
    const admin = createAdminClient();
    await removeObject(admin, bucket, path);
  } catch (error) {
    console.error(
      '[androdex:storage] cleanup remove failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
  }
}
