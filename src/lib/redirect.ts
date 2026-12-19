import type { UserRole } from '@/lib/types';

/**
 * Only allow same-origin relative paths, preventing open redirects such as
 * `//evil.com` or `https://evil.com`.
 */
export function sanitizeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next) return fallback;
  if (!next.startsWith('/')) return fallback;
  if (next.startsWith('//') || next.startsWith('/\\')) return fallback;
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
