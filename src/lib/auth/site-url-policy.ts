// Pure site-URL policy (no server-only imports, safe to unit test).
//
// Invite and password-reset emails contain a redirect link built from the
// application's public URL. That URL must come from trusted configuration
// (NEXT_PUBLIC_SITE_URL), never from client-controlled Host / Origin /
// X-Forwarded-Host headers, and production must fail closed when it is absent.

export type SiteUrlParseResult =
  | { ok: true; origin: string; production: boolean }
  | { ok: false; code: 'missingEnv' | 'invalidInput'; message: string };

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f\s]/;

/**
 * Parse and validate the configured public site URL.
 *
 * - production: required (missing → `missingEnv`) and must be HTTPS
 * - non-production: defaults to `http://localhost:3100` when unset
 * - rejects whitespace/control characters (header injection), credentials,
 *   query strings, fragments and non-root paths
 * - returns the normalized origin (no trailing slash)
 */
export function parseSiteUrl(
  raw: string | undefined | null,
  options: { production: boolean },
): SiteUrlParseResult {
  const production = options.production;
  if (raw === undefined || raw === null || raw.trim() === '') {
    if (production) {
      return {
        ok: false,
        code: 'missingEnv',
        message: 'NEXT_PUBLIC_SITE_URL must be configured in production',
      };
    }
    return { ok: true, origin: 'http://localhost:3100', production: false };
  }

  // Reject CR/LF/tab/space or any control character anywhere in the value
  // (a header-injection payload or copy/paste mistake) before URL parsing.
  if (CONTROL_CHAR_RE.test(raw)) {
    return { ok: false, code: 'invalidInput', message: 'NEXT_PUBLIC_SITE_URL contains invalid characters' };
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, code: 'invalidInput', message: 'NEXT_PUBLIC_SITE_URL is not a valid URL' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, code: 'invalidInput', message: 'NEXT_PUBLIC_SITE_URL must not contain credentials' };
  }
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && !production)) {
    return {
      ok: false,
      code: 'invalidInput',
      message: production
        ? 'NEXT_PUBLIC_SITE_URL must use https in production'
        : 'NEXT_PUBLIC_SITE_URL must use http or https',
    };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, code: 'invalidInput', message: 'NEXT_PUBLIC_SITE_URL must not contain a query or fragment' };
  }
  if (parsed.pathname !== '/' && parsed.pathname !== '') {
    return { ok: false, code: 'invalidInput', message: 'NEXT_PUBLIC_SITE_URL must be an origin without a path' };
  }
  if (!parsed.hostname) {
    return { ok: false, code: 'invalidInput', message: 'NEXT_PUBLIC_SITE_URL has no host' };
  }

  return { ok: true, origin: parsed.origin, production };
}

/** Build an absolute URL under the validated site origin. */
export function siteUrlWithPath(origin: string, path: string): string {
  const safePath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${safePath}`;
}
