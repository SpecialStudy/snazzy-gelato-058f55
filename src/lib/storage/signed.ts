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

/** Upload bytes with the caller's session so storage RLS and path policy apply. */
export async function uploadObject(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
  file: { bytes: ArrayBuffer; type: string },
): Promise<void> {
  const { error } = await supabase.storage.from(bucket).upload(path, file.bytes, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
}

/**
 * Record a significant storage upload/deletion in the audit log. The RPC
 * re-validates bucket, path shape, ownership and role server-side. Logging is
 * best-effort so a transient audit failure never strands a completed action;
 * failures are surfaced in server logs for alerting.
 */
export async function logStorageEvent(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
  action: 'storage.uploaded' | 'storage.deleted',
): Promise<void> {
  try {
    const { error } = await supabase.rpc('log_storage_event', {
      p_bucket: bucket,
      p_path: path,
      p_action: action,
    });
    if (error) {
      console.error('[androdex:storage-audit] failed:', error.message);
    }
  } catch (error) {
    console.error(
      '[androdex:storage-audit] failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
  }
}

export async function removeObject(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
): Promise<void> {
  try {
    await supabase.storage.from(bucket).remove([path]);
  } catch {
    // Best-effort cleanup only.
  }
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
    throw new AppError(mapped.code, error.message);
  }
  return data as T;
}
