// Pure storage path policy (no server-only imports, safe to unit test).
// Must stay in sync with `public.is_valid_storage_path` and the ownership
// checks in `public.log_storage_event` / migration 20260101000700.

export const TASK_EVIDENCE_BUCKET = 'task-evidence';
export const ATTENDANCE_PHOTOS_BUCKET = 'attendance-photos';
export const AVATARS_BUCKET = 'avatars';

export const SIGNED_URL_TTL_SECONDS = 60 * 10;

export type StorageBucket =
  | typeof TASK_EVIDENCE_BUCKET
  | typeof ATTENDANCE_PHOTOS_BUCKET
  | typeof AVATARS_BUCKET;

const UUID_PART = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_RE = new RegExp(`^${UUID_PART}$`, 'i');
const EVIDENCE_PATH_RE = new RegExp(
  `^${UUID_PART}/${UUID_PART}/${UUID_PART}\\.(jpg|jpeg|png|webp|heic|pdf)$`,
  'i',
);
const PHOTO_PATH_RE = new RegExp(`^${UUID_PART}/${UUID_PART}/${UUID_PART}\\.(jpg|jpeg|png|webp)$`, 'i');
const AVATAR_PATH_RE = new RegExp(`^${UUID_PART}/${UUID_PART}\\.(jpg|jpeg|png|webp)$`, 'i');

export function isUuidSegment(value: string): boolean {
  return UUID_RE.test(value);
}

export function isValidStoragePath(bucket: string, path: string): boolean {
  if (!path || path.includes('..') || path.includes('\\')) return false;
  switch (bucket) {
    case TASK_EVIDENCE_BUCKET:
      return EVIDENCE_PATH_RE.test(path);
    case ATTENDANCE_PHOTOS_BUCKET:
      return PHOTO_PATH_RE.test(path);
    case AVATARS_BUCKET:
      return AVATAR_PATH_RE.test(path);
    default:
      return false;
  }
}

export function isTaskEvidencePath(path: string, storeId: string, uploaderId: string): boolean {
  return (
    UUID_RE.test(storeId) &&
    UUID_RE.test(uploaderId) &&
    EVIDENCE_PATH_RE.test(path) &&
    path.startsWith(`${storeId}/${uploaderId}/`)
  );
}

export function isAttendancePhotoPath(path: string, storeId: string, employeeId: string): boolean {
  return (
    UUID_RE.test(storeId) &&
    UUID_RE.test(employeeId) &&
    PHOTO_PATH_RE.test(path) &&
    path.startsWith(`${storeId}/${employeeId}/`)
  );
}

export function isOwnUploadPath(input: {
  bucket: string;
  path: string;
  actorId: string;
  storeId?: string | null;
}): boolean {
  if (input.bucket === TASK_EVIDENCE_BUCKET) {
    return Boolean(input.storeId) && isTaskEvidencePath(input.path, input.storeId as string, input.actorId);
  }
  if (input.bucket === ATTENDANCE_PHOTOS_BUCKET) {
    return Boolean(input.storeId) && isAttendancePhotoPath(input.path, input.storeId as string, input.actorId);
  }
  if (input.bucket === AVATARS_BUCKET) {
    return isAvatarPath(input.path, input.actorId);
  }
  return false;
}

export function isAvatarPath(path: string, userId: string): boolean {
  return UUID_RE.test(userId) && AVATAR_PATH_RE.test(path) && path.startsWith(`${userId}/`);
}

/**
 * Validate an attachment metadata payload sent to `submit_task`. Mirrors the
 * database checks: path shape, extension ↔ file_type consistency, size limits
 * and safe file names (no paths, control characters or executable suffixes).
 */
export interface EvidenceAttachmentMeta {
  storage_path: string;
  file_name: string;
  file_type: string;
  file_size: number;
}

export const MAX_EVIDENCE_FILES = 4;
export const MAX_EVIDENCE_FILE_BYTES = 8 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  pdf: 'application/pdf',
};

export type EvidenceMetaValidation =
  | { ok: true }
  | { ok: false; message: string };

export function validateEvidenceAttachmentMeta(
  item: Partial<EvidenceAttachmentMeta> | null | undefined,
  storeId: string,
  uploaderId: string,
): EvidenceMetaValidation {
  if (!item || typeof item !== 'object') return { ok: false, message: 'INVALID_ATTACHMENT_PATH' };
  const path = typeof item.storage_path === 'string' ? item.storage_path : '';
  if (!isTaskEvidencePath(path, storeId, uploaderId)) {
    return { ok: false, message: 'INVALID_ATTACHMENT_PATH' };
  }
  const file = path.split('/')[2] ?? '';
  const ext = (file.split('.')[1] ?? '').toLowerCase();
  const expectedMime = MIME_BY_EXT[ext];
  if (!expectedMime || item.file_type !== expectedMime) {
    return { ok: false, message: 'INVALID_ATTACHMENT_TYPE' };
  }
  if (
    typeof item.file_size !== 'number' ||
    !Number.isInteger(item.file_size) ||
    item.file_size <= 0 ||
    item.file_size > MAX_EVIDENCE_FILE_BYTES
  ) {
    return { ok: false, message: 'INVALID_ATTACHMENT_SIZE' };
  }
  const name = typeof item.file_name === 'string' ? item.file_name : '';
  if (
    name.length === 0 ||
    name.length > 200 ||
    /[\u0000-\u001f\u007f\\/]/.test(name) ||
    /\.(exe|dll|bat|cmd|ps1|js|mjs|html?|svg|php|jsp|sh|py|rb|pl|jar|apk|msi|scr|com|vbs|wsf)$/i.test(name)
  ) {
    return { ok: false, message: 'INVALID_ATTACHMENT_NAME' };
  }
  return { ok: true };
}

export function isValidTaskAttachmentSet(
  items: unknown,
  storeId: string,
  uploaderId: string,
): EvidenceMetaValidation {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, message: 'EVIDENCE_REQUIRED' };
  }
  if (items.length > MAX_EVIDENCE_FILES) {
    return { ok: false, message: 'TOO_MANY_ATTACHMENTS' };
  }
  const seen = new Set<string>();
  for (const item of items) {
    const result = validateEvidenceAttachmentMeta(
      item as Partial<EvidenceAttachmentMeta>,
      storeId,
      uploaderId,
    );
    if (!result.ok) return result;
    const path = (item as EvidenceAttachmentMeta).storage_path;
    if (seen.has(path)) return { ok: false, message: 'DUPLICATE_ATTACHMENT' };
    seen.add(path);
  }
  return { ok: true };
}
