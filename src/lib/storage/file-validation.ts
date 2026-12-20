// Pure upload validation helpers (no server-only imports, safe to unit test).
// Never trust the client-declared MIME type or filename; inspect magic bytes
// and derive the stored extension from the verified content type.

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  pdf: 'application/pdf',
};

// Executable, script, markup and container formats that must never be accepted,
// even if a file claims an allow-listed MIME type.
const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'dll', 'com', 'bat', 'cmd', 'ps1', 'msi', 'scr', 'jar', 'apk', 'aab',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'rb', 'pl', 'php', 'phtml',
  'sh', 'bash', 'zsh', 'vbs', 'wsf', 'hta', 'html', 'htm', 'xhtml', 'svg',
  'xml', 'asp', 'aspx', 'jsp', 'jspx', 'cgi', 'swf', 'iso', 'img', 'bin',
]);

export type UploadErrorCode = 'uploadInvalidType' | 'uploadTooLarge' | 'uploadFailed';

export interface UploadValidationInput {
  name: string;
  size: number;
  bytes: Uint8Array;
  allowed: readonly string[];
  maxBytes: number;
}

export interface ValidatedUpload {
  name: string;
  type: string;
  size: number;
}

export function extensionForVerifiedMime(mime: string): string | null {
  return EXTENSION_BY_MIME[mime] ?? null;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let out = '';
  for (let i = start; i < start + length && i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}

/** Detect a file type from its leading magic bytes. Returns null when unknown. */
export function detectMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 4) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 5 && ascii(bytes, 0, 5) === '%PDF-') {
    return 'application/pdf';
  }
  // ISO Base Media File Format: [size][ftyp][brand...]
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
      return 'image/heic';
    }
  }
  return null;
}

function sanitizeName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? 'file';
  // Strip control characters and NUL bytes.
  return base.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 200) || 'file';
}

function extensionOf(name: string): string | null {
  const base = name.toLowerCase();
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return null;
  return base.slice(dot + 1);
}

function hasDangerousExtension(name: string): boolean {
  const parts = name.toLowerCase().split('.');
  // Check every suffix after the first dot, so "photo.php.jpg" is also rejected.
  for (let i = 1; i < parts.length; i += 1) {
    const part = parts[i]?.trim() ?? '';
    if (DANGEROUS_EXTENSIONS.has(part)) return true;
  }
  return false;
}

/**
 * Validate raw upload bytes. Throws an object with `code` matching the app's
 * upload AppError codes so callers can translate it consistently.
 */
export function validateUploadData(input: UploadValidationInput): ValidatedUpload {
  const fail: (code: UploadErrorCode, message: string) => never = (code, message) => {
    const error = new Error(message) as Error & { code: UploadErrorCode };
    error.code = code;
    throw error;
  };

  if (!input.name || !input.name.trim()) fail('uploadFailed', 'Missing file name');
  if (!input.bytes || input.bytes.byteLength === 0 || input.size <= 0) {
    fail('uploadFailed', 'Empty or missing file');
  }
  if (input.bytes.byteLength > input.maxBytes || input.size > input.maxBytes) {
    fail('uploadTooLarge', 'File is too large');
  }
  if (input.name.includes('\u0000') || /[\\/]/.test(input.name)) {
    fail('uploadInvalidType', 'Invalid file name');
  }
  if (hasDangerousExtension(input.name)) {
    fail('uploadInvalidType', 'Unsupported file extension');
  }

  const detected = detectMimeFromBytes(input.bytes);
  if (!detected || !input.allowed.includes(detected)) {
    fail('uploadInvalidType', 'Unsupported or spoofed file type');
  }
  const verified: string = detected;
  if (!extensionForVerifiedMime(verified)) {
    fail('uploadInvalidType', 'Unsupported file type');
  }

  const ext = extensionOf(input.name);
  if (ext !== null) {
    const expected = MIME_BY_EXTENSION[ext];
    // Reject unknown extensions and extension/content mismatches.
    if (!expected || expected !== verified) {
      fail('uploadInvalidType', 'File extension does not match its content');
    }
  }

  return { name: sanitizeName(input.name), type: verified, size: input.bytes.byteLength };
}
