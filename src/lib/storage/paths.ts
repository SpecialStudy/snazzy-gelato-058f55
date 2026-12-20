import 'server-only';

import { randomUUID } from 'node:crypto';
import {
  EVIDENCE_MIME_TYPES,
  MAX_EVIDENCE_BYTES,
  MAX_SELFIE_BYTES,
  PHOTO_MIME_TYPES,
  extensionForMime,
} from '@/lib/domain';
import { AppError } from '@/lib/errors';
import { validateUploadData } from '@/lib/storage/file-validation';

export const TASK_EVIDENCE_BUCKET = 'task-evidence';
export const ATTENDANCE_PHOTOS_BUCKET = 'attendance-photos';
export const AVATARS_BUCKET = 'avatars';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ValidatedFile {
  name: string;
  type: string;
  size: number;
  bytes: ArrayBuffer;
}

/**
 * Validate an uploaded file against an allow-list of MIME types and a byte
 * limit. Content magic bytes are checked and the storage extension is always
 * derived from the verified type, never from the client-supplied filename.
 */
export async function validateUpload(
  file: unknown,
  options: { allowed: readonly string[]; maxBytes: number },
): Promise<ValidatedFile> {
  if (!(file instanceof File) || file.size === 0) {
    throw new AppError('uploadFailed', 'Empty or missing file');
  }
  if (file.size > options.maxBytes) {
    throw new AppError('uploadTooLarge');
  }
  const bytes = await file.arrayBuffer();
  let verified: { name: string; type: string; size: number };
  try {
    verified = validateUploadData({
      name: file.name || 'file',
      size: file.size,
      bytes: new Uint8Array(bytes),
      allowed: options.allowed,
      maxBytes: options.maxBytes,
    });
  } catch (error) {
    const code =
      typeof error === 'object' && error && 'code' in error
        ? (error as { code: unknown }).code
        : null;
    if (code === 'uploadTooLarge') throw new AppError('uploadTooLarge');
    if (code === 'uploadInvalidType') throw new AppError('uploadInvalidType');
    throw new AppError('uploadFailed', error instanceof Error ? error.message : 'Upload failed');
  }
  return { ...verified, bytes };
}

export function validateEvidenceFile(file: unknown): Promise<ValidatedFile> {
  return validateUpload(file, { allowed: EVIDENCE_MIME_TYPES, maxBytes: MAX_EVIDENCE_BYTES });
}

export function validateSelfieFile(file: unknown): Promise<ValidatedFile> {
  return validateUpload(file, { allowed: PHOTO_MIME_TYPES, maxBytes: MAX_SELFIE_BYTES });
}

// ---------------------------------------------------------------------------
// Path builders — must stay in sync with the storage RLS policies
// ---------------------------------------------------------------------------
export function taskEvidencePath(storeId: string, uploaderId: string, mime: string): string {
  const ext = extensionForMime(mime);
  if (!ext) throw new AppError('uploadInvalidType');
  return `${storeId}/${uploaderId}/${randomUUID()}.${ext}`;
}

export function isTaskEvidencePath(path: string, storeId: string, uploaderId: string): boolean {
  const parts = path.split('/');
  return (
    parts.length === 3 &&
    parts[0] === storeId &&
    parts[1] === uploaderId &&
    Boolean(parts[2]) &&
    !parts[2]!.includes('..')
  );
}

export function attendancePhotoPath(storeId: string, employeeId: string, mime: string): string {
  const ext = extensionForMime(mime);
  if (!ext) throw new AppError('uploadInvalidType');
  return `${storeId}/${employeeId}/${randomUUID()}.${ext}`;
}

export function isAttendancePhotoPath(path: string, storeId: string, employeeId: string): boolean {
  const parts = path.split('/');
  return (
    parts.length === 3 &&
    parts[0] === storeId &&
    parts[1] === employeeId &&
    UUID_RE.test(storeId) &&
    UUID_RE.test(employeeId)
  );
}

export function avatarPath(userId: string, mime: string): string {
  const ext = extensionForMime(mime);
  if (!ext) throw new AppError('uploadInvalidType');
  return `${userId}/${randomUUID()}.${ext}`;
}

export function isAvatarPath(path: string, userId: string): boolean {
  const parts = path.split('/');
  return parts.length === 2 && parts[0] === userId && Boolean(parts[1]);
}

export const SIGNED_URL_TTL_SECONDS = 60 * 10;

export function isWithinBucketPrefix(path: string, prefix: string): boolean {
  return path.startsWith(`${prefix}/`) && !path.includes('..');
}
