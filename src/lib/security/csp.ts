// Content-Security-Policy builder (pure, safe to unit test).
//
// We ship the policy in REPORT-ONLY mode first: the browser reports violations
// without blocking anything, so existing flows (auth, Supabase Realtime,
// Storage signed URLs, API calls, Recharts, theme switching) can be observed
// before enforcement. See docs/security/csp.md for the enforcement roadmap.

export const CSP_HEADER_NAME = 'Content-Security-Policy-Report-Only';
export const CSP_REPORT_ONLY_DIRECTIVE = 'Content-Security-Policy-Report-Only';
export const CSP_ENFORCE_HEADER_NAME = 'Content-Security-Policy';

function parseOrigin(value: string | undefined | null): { http: string; ws: string } | null {
  if (!value || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    // Derive the exact Supabase origin; never emit a wildcard host.
    return {
      http: url.origin,
      ws: `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`,
    };
  } catch {
    return null;
  }
}

/**
 * Build the report-only CSP for the current deployment environment.
 *
 * Sources are derived from the configured Supabase URL (exact origin, plus its
 * websocket origin for Realtime). No wildcard hosts are used. Inline script and
 * style allowances are transitional: Next.js hydration scripts, inline JSON
 * payloads and Recharts/theme inline styles need them until a nonce-based
 * policy is rolled out in enforcement (documented in docs/security/csp.md).
 */
export function buildCspReportOnly(env: { supabaseUrl?: string | null } = {}): string {
  const supabase = parseOrigin(env.supabaseUrl);
  const supabaseHttp = supabase ? [supabase.http] : [];
  const supabaseConnect = supabase ? [supabase.http, supabase.ws] : [];

  const directives: Array<[string, string[]]> = [
    ['default-src', ["'self'"]],
    ['base-uri', ["'self'"]],
    ['object-src', ["'none'"]],
    ['frame-ancestors', ["'none'"]],
    ['frame-src', ["'none'"]],
    ['form-action', ["'self'"]],
    ['script-src', ["'self'", "'unsafe-inline'"]],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:', ...supabaseHttp]],
    ['font-src', ["'self'", 'data:']],
    ['media-src', ["'self'", 'blob:', ...supabaseHttp]],
    ['connect-src', ["'self'", ...supabaseConnect]],
    ['worker-src', ["'self'", 'blob:']],
    ['manifest-src', ["'self'"]],
  ];

  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}
