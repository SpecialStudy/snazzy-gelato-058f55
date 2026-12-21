import 'server-only';

import { AppError } from '@/lib/errors';
import { parseSiteUrl } from '@/lib/auth/site-url-policy';

/**
 * Resolve the trusted public origin for links we send by email (invites,
 * password resets) or redirect to after auth callbacks.
 *
 * Fails closed: in production a missing or malformed NEXT_PUBLIC_SITE_URL
 * throws instead of falling back to request headers (Host / Origin /
 * X-Forwarded-Host), which an attacker can spoof to redirect recovery links
 * to their own domain.
 */
export function getSiteUrl(): string {
  const result = parseSiteUrl(process.env.NEXT_PUBLIC_SITE_URL, {
    production: process.env.NODE_ENV === 'production',
  });
  if (!result.ok) {
    console.error(`[androdex:site-url] ${result.message}`);
    throw new AppError(result.code, result.message);
  }
  return result.origin;
}
