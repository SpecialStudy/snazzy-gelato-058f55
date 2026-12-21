import type { UserRole } from '@/lib/types';

const SAFE_BASE = 'https://androdex.invalid';

/**
 * Only allow same-origin relative paths, preventing open redirects such as
 * `//evil.com`, `https://evil.com`, backslash variants and control characters
 * (tabs/newlines are stripped by WHATWG URL parsing and could turn a path
 * into a protocol-relative URL).
 */
export function sanitizeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next) return fallback;
  if (!next.startsWith('/')) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
  if (next.startsWith('//')) return fallback;
  try {
    const resolved = new URL(next, SAFE_BASE);
    if (resolved.origin !== SAFE_BASE) return fallback;
  } catch {
    return fallback;
  }
  return next;
}

/** Landing route per role after authentication. */
export function homePathForRole(role: UserRole): string {
  switch (role) {
    case 'super_admin':
    case 'store_admin':
    case 'employee':
      return '/dashboard';
  }
}
