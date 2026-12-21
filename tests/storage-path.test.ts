import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_PHOTOS_BUCKET,
  AVATARS_BUCKET,
  MAX_EVIDENCE_FILE_BYTES,
  TASK_EVIDENCE_BUCKET,
  isAttendancePhotoPath,
  isAvatarPath,
  isOwnUploadPath,
  isTaskEvidencePath,
  isValidStoragePath,
  isValidTaskAttachmentSet,
  validateEvidenceAttachmentMeta,
} from '@/lib/storage/path-policy';

const STORE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STORE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USER = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';
const FILE = '11111111-1111-4111-8111-111111111111';

const evidencePath = `${STORE}/${USER}/${FILE}.jpg`;
const photoPath = `${STORE}/${USER}/${FILE}.jpg`;
const avatarPath = `${USER}/${FILE}.webp`;

function meta(overrides: Record<string, unknown> = {}) {
  return {
    storage_path: evidencePath,
    file_name: 'receipt.jpg',
    file_type: 'image/jpeg',
    file_size: 1234,
    ...overrides,
  };
}

describe('storage path policy', () => {
  it('accepts the documented per-bucket path shapes', () => {
    expect(isValidStoragePath(TASK_EVIDENCE_BUCKET, evidencePath)).toBe(true);
    expect(isValidStoragePath(ATTENDANCE_PHOTOS_BUCKET, photoPath)).toBe(true);
    expect(isValidStoragePath(AVATARS_BUCKET, avatarPath)).toBe(true);
  });

  it('rejects traversal, backslashes, unknown buckets and wrong shapes', () => {
    expect(isValidStoragePath(TASK_EVIDENCE_BUCKET, `${STORE}/${USER}/../${FILE}.jpg`)).toBe(false);
    expect(isValidStoragePath(TASK_EVIDENCE_BUCKET, `${STORE}\\${USER}\\${FILE}.jpg`)).toBe(false);
    expect(isValidStoragePath('public', evidencePath)).toBe(false);
    expect(isValidStoragePath(AVATARS_BUCKET, evidencePath)).toBe(false);
    expect(isValidStoragePath(TASK_EVIDENCE_BUCKET, `${STORE}/${USER}/${FILE}.exe`)).toBe(false);
    expect(isValidStoragePath(TASK_EVIDENCE_BUCKET, `${STORE}/${USER}/${FILE}.php.jpg`)).toBe(false);
    expect(isValidStoragePath(ATTENDANCE_PHOTOS_BUCKET, `${STORE}/${USER}/${FILE}.pdf`)).toBe(false);
  });

  it('binds task evidence to the task store and uploader', () => {
    expect(isTaskEvidencePath(evidencePath, STORE, USER)).toBe(true);
    expect(isTaskEvidencePath(evidencePath, STORE_B, USER)).toBe(false);
    expect(isTaskEvidencePath(evidencePath, STORE, OTHER)).toBe(false);
    expect(isAttendancePhotoPath(photoPath, STORE, USER)).toBe(true);
    expect(isAvatarPath(avatarPath, USER)).toBe(true);
    expect(isAvatarPath(avatarPath, OTHER)).toBe(false);
  });

  it('checks own-upload paths before privileged writes', () => {
    expect(
      isOwnUploadPath({ bucket: TASK_EVIDENCE_BUCKET, path: evidencePath, actorId: USER, storeId: STORE }),
    ).toBe(true);
    expect(
      isOwnUploadPath({ bucket: TASK_EVIDENCE_BUCKET, path: evidencePath, actorId: OTHER, storeId: STORE }),
    ).toBe(false);
    expect(
      isOwnUploadPath({ bucket: TASK_EVIDENCE_BUCKET, path: evidencePath, actorId: USER, storeId: STORE_B }),
    ).toBe(false);
    expect(isOwnUploadPath({ bucket: AVATARS_BUCKET, path: avatarPath, actorId: USER })).toBe(true);
    expect(
      isOwnUploadPath({ bucket: ATTENDANCE_PHOTOS_BUCKET, path: photoPath, actorId: USER, storeId: STORE }),
    ).toBe(true);
  });
});

describe('task evidence metadata', () => {
  it('accepts consistent metadata', () => {
    expect(validateEvidenceAttachmentMeta(meta(), STORE, USER)).toEqual({ ok: true });
  });

  it('rejects path/owner/store mismatches', () => {
    expect(validateEvidenceAttachmentMeta(meta({ storage_path: `${STORE_B}/${USER}/${FILE}.jpg` }), STORE, USER)).toMatchObject({
      ok: false,
      message: 'INVALID_ATTACHMENT_PATH',
    });
    expect(validateEvidenceAttachmentMeta(meta({ storage_path: `${STORE}/${OTHER}/${FILE}.jpg` }), STORE, USER)).toMatchObject({
      ok: false,
      message: 'INVALID_ATTACHMENT_PATH',
    });
  });

  it('rejects MIME/extension mismatches and unsafe names', () => {
    expect(validateEvidenceAttachmentMeta(meta({ file_type: 'image/png' }), STORE, USER)).toMatchObject({
      ok: false,
      message: 'INVALID_ATTACHMENT_TYPE',
    });
    expect(validateEvidenceAttachmentMeta(meta({ file_name: 'payload.exe' }), STORE, USER)).toMatchObject({
      ok: false,
      message: 'INVALID_ATTACHMENT_NAME',
    });
    expect(validateEvidenceAttachmentMeta(meta({ file_name: '../receipt.jpg' }), STORE, USER)).toMatchObject({
      ok: false,
      message: 'INVALID_ATTACHMENT_NAME',
    });
    expect(validateEvidenceAttachmentMeta(meta({ file_name: 'bad\u0000name.jpg' }), STORE, USER)).toMatchObject({
      ok: false,
      message: 'INVALID_ATTACHMENT_NAME',
    });
  });

  it('enforces the 1 byte .. 8 MiB size range', () => {
    for (const file_size of [0, -1, 1.5, MAX_EVIDENCE_FILE_BYTES + 1, '1234']) {
      expect(validateEvidenceAttachmentMeta(meta({ file_size }), STORE, USER)).toMatchObject({
        ok: false,
        message: 'INVALID_ATTACHMENT_SIZE',
      });
    }
    expect(validateEvidenceAttachmentMeta(meta({ file_size: MAX_EVIDENCE_FILE_BYTES }), STORE, USER)).toEqual({
      ok: true,
    });
  });

  it('requires 1..4 unique attachments', () => {
    expect(isValidTaskAttachmentSet([], STORE, USER)).toMatchObject({ ok: false, message: 'EVIDENCE_REQUIRED' });
    expect(isValidTaskAttachmentSet(null, STORE, USER)).toMatchObject({ ok: false, message: 'EVIDENCE_REQUIRED' });
    expect(isValidTaskAttachmentSet([meta()], STORE, USER)).toEqual({ ok: true });
    expect(isValidTaskAttachmentSet([meta(), meta()], STORE, USER)).toMatchObject({
      ok: false,
      message: 'DUPLICATE_ATTACHMENT',
    });
    expect(
      isValidTaskAttachmentSet(
        [meta(), meta(), meta(), meta(), meta()],
        STORE,
        USER,
      ),
    ).toMatchObject({ ok: false, message: 'TOO_MANY_ATTACHMENTS' });
  });
});
