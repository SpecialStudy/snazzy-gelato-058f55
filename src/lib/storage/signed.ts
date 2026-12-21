import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { AppError, mapDbError } from '@/lib/errors';
import { SIGNED_URL_TTL_SECONDS } from '@/lib/storage/paths';

export interface SignedUrlMap {
  [storagePath: string]: string | null;
}

/**
 * Generate short-lived signed URLs for a list of private storage objects using
 * the caller's session (storage RLS still applies). Paths the caller may not
 * read resolve to null.
 */
export async function createSignedUrlMap(
  bucket: string,
  paths: string[],
  expiresIn = SIGNED_URL_TTL_SECONDS,
): Promise<SignedUrlMap> {
  const unique = [...new Set(paths.filter(Boolean))];
  const map: SignedUrlMap = {};
  if (unique.length === 0) return map;

  const supabase = await createClient();
  const results = await Promise.all(
    unique.map(async (path) => {
      try {
        const { data, error } = await supabase.storage
          .from(bucket)
          .createSignedUrl(path, expiresIn);
        if (error || !data?.signedUrl) return [path, null] as const;
        return [path, data.signedUrl] as const;
      } catch {
        return [path, null] as const;
      }
    }),
  );
  for (const [path, url] of results) map[path] = url;
  return map;
}

export async function createSingleSignedUrl(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
  expiresIn = SIGNED_URL_TTL_SECONDS,
): Promise<string | null> {
  try {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresIn);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

/**
 * Upload validated bytes to a private bucket.
 *
 * Storage write policies are closed to client sessions (migration 0009), so
 * this must be called with the server-only service client after the server
 * action has verified authorization and file content. The caller's session
 * client is never allowed to insert objects directly.
 */
export async function uploadObject(
  serverClient: SupabaseClient,
  bucket: string,
  path: string,
  file: { bytes: ArrayBuffer; type: string },
): Promise<void> {
  const { error } = await serverClient.storage.from(bucket).upload(path, file.bytes, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
}

/**
 * Record a storage upload/deletion in the audit log. The database RPC
 * re-validates the bucket, path shape, ownership, role and (for uploads) that
 * the object actually exists; failures are thrown so callers never report a
 * successful upload without its audit trail.
 */
export async function logStorageEvent(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
  action: 'storage.uploaded' | 'storage.deleted',
): Promise<string> {
  const { data, error } = await supabase.rpc('log_storage_event', {
    p_bucket: bucket,
    p_path: path,
    p_action: action,
  });
  if (error) {
    const mapped = mapDbError(error);
    console.error(`[androdex:storage-audit] ${action} failed:`, error.message);
    throw new AppError(mapped.code, mapped.message);
  }
  if (typeof data !== 'string' || data.length === 0) {
    console.error(`[androdex:storage-audit] ${action} returned no audit id`);
    throw new AppError('generic', 'STORAGE_AUDIT_FAILED');
  }
  return data;
}

/** Remove an object using the server-only client. Throws on storage failure. */
export async function removeObject(
  serverClient: SupabaseClient,
  bucket: string,
  path: string,
): Promise<void> {
  const { error } = await serverClient.storage.from(bucket).remove([path]);
  if (error) throw error;
}

/** Call a SECURITY DEFINER RPC and surface a mapped AppError on failure. */
export async function callRpc<T>(
  supabase: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const mapped = mapDbError(error);
    if (mapped.code === 'generic') {
      console.error(`[androdex:rpc] ${fn} failed:`, error.message);
    }
    throw new AppError(mapped.code, mapped.message);
  }
  return data as T;
}
