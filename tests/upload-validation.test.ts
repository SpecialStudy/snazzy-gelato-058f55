import { describe, expect, it } from 'vitest';
import {
  detectMimeFromBytes,
  extensionForVerifiedMime,
  validateUploadData,
} from '@/lib/storage/file-validation';
import {
  EVIDENCE_MIME_TYPES,
  MAX_EVIDENCE_BYTES,
  MAX_SELFIE_BYTES,
  PHOTO_MIME_TYPES,
} from '@/lib/domain';

const bytes = (...values: number[]) => new Uint8Array(values);

const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00);
const PDF = new TextEncoder().encode('%PDF-1.7\n');
const WEBP = new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBPVP8 ');
const HEIC = new TextEncoder().encode('\x00\x00\x00\x18ftypheic\x00\x00\x00\x00');
const HTML = new TextEncoder().encode('<html><script>alert(1)</script></html>');

function expectCode(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (error) {
    expect((error as { code?: string }).code).toBe(code);
    return;
  }
  throw new Error(`Expected validation to fail with ${code}`);
}

describe('upload content validation', () => {
  it('detects allow-listed image and PDF signatures from magic bytes', () => {
    expect(detectMimeFromBytes(JPEG)).toBe('image/jpeg');
    expect(detectMimeFromBytes(PNG)).toBe('image/png');
    expect(detectMimeFromBytes(WEBP)).toBe('image/webp');
    expect(detectMimeFromBytes(PDF)).toBe('application/pdf');
    expect(detectMimeFromBytes(HEIC)).toBe('image/heic');
    expect(detectMimeFromBytes(HTML)).toBeNull();
    expect(extensionForVerifiedMime('image/jpeg')).toBe('jpg');
    expect(extensionForVerifiedMime('text/html')).toBeNull();
  });

  it('accepts valid evidence and selfies with a matching name', () => {
    const evidence = validateUploadData({
      name: 'receipt.pdf',
      size: PDF.byteLength,
      bytes: PDF,
      allowed: EVIDENCE_MIME_TYPES,
      maxBytes: MAX_EVIDENCE_BYTES,
    });
    expect(evidence).toEqual({
      name: 'receipt.pdf',
      type: 'application/pdf',
      size: PDF.byteLength,
    });

    const selfie = validateUploadData({
      name: 'photo.JPG',
      size: JPEG.byteLength,
      bytes: JPEG,
      allowed: PHOTO_MIME_TYPES,
      maxBytes: MAX_SELFIE_BYTES,
    });
    expect(selfie.type).toBe('image/jpeg');
    expect(selfie.size).toBe(JPEG.byteLength);
  });

  it('rejects spoofed, executable and mismatched uploads', () => {
    const base = {
      size: HTML.byteLength,
      bytes: HTML,
      allowed: EVIDENCE_MIME_TYPES,
      maxBytes: MAX_EVIDENCE_BYTES,
    };
    // HTML disguised as an image.
    expectCode(
      () => validateUploadData({ ...base, name: 'photo.jpg' }),
      'uploadInvalidType',
    );
    // Valid image bytes, but executable/script double extensions.
    expectCode(
      () => validateUploadData({ ...base, bytes: JPEG, size: JPEG.byteLength, name: 'photo.php.jpg' }),
      'uploadInvalidType',
    );
    expectCode(
      () => validateUploadData({ ...base, bytes: JPEG, size: JPEG.byteLength, name: 'photo.jpg.exe' }),
      'uploadInvalidType',
    );
    // Content and extension disagree.
    expectCode(
      () => validateUploadData({ ...base, bytes: JPEG, size: JPEG.byteLength, name: 'photo.png' }),
      'uploadInvalidType',
    );
    // Unknown extension even with valid bytes.
    expectCode(
      () => validateUploadData({ ...base, bytes: JPEG, size: JPEG.byteLength, name: 'photo.bmp' }),
      'uploadInvalidType',
    );
    // Path traversal or embedded paths are rejected outright.
    expectCode(
      () => validateUploadData({ ...base, bytes: JPEG, size: JPEG.byteLength, name: '../photo.jpg' }),
      'uploadInvalidType',
    );
    expectCode(
      () => validateUploadData({ ...base, bytes: JPEG, size: JPEG.byteLength, name: 'dir/photo.jpg' }),
      'uploadInvalidType',
    );
    // SVG/XML is never accepted, even when labelled as an image.
    expectCode(
      () =>
        validateUploadData({
          ...base,
          bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
          size: 47,
          name: 'avatar.svg',
        }),
      'uploadInvalidType',
    );
  });

  it('enforces per-purpose allow lists (PDF is evidence-only)', () => {
    expectCode(
      () =>
        validateUploadData({
          name: 'receipt.pdf',
          size: PDF.byteLength,
          bytes: PDF,
          allowed: PHOTO_MIME_TYPES,
          maxBytes: MAX_SELFIE_BYTES,
        }),
      'uploadInvalidType',
    );
    // HEIC is accepted for evidence but not as an attendance selfie.
    expectCode(
      () =>
        validateUploadData({
          name: 'IMG_0001.heic',
          size: HEIC.byteLength,
          bytes: HEIC,
          allowed: PHOTO_MIME_TYPES,
          maxBytes: MAX_SELFIE_BYTES,
        }),
      'uploadInvalidType',
    );
  });

  it('rejects empty and oversized payloads', () => {
    expectCode(
      () =>
        validateUploadData({
          name: 'photo.jpg',
          size: 0,
          bytes: new Uint8Array(),
          allowed: PHOTO_MIME_TYPES,
          maxBytes: MAX_SELFIE_BYTES,
        }),
      'uploadFailed',
    );
    expectCode(
      () =>
        validateUploadData({
          name: 'photo.jpg',
          size: MAX_SELFIE_BYTES + 1,
          bytes: JPEG,
          allowed: PHOTO_MIME_TYPES,
          maxBytes: MAX_SELFIE_BYTES,
        }),
      'uploadTooLarge',
    );
  });
});
