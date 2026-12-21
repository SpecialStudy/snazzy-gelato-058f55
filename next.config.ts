import type { NextConfig } from 'next';
import { buildCspReportOnly, CSP_HEADER_NAME } from './src/lib/security/csp';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), geolocation=(self), microphone=(), payment=()',
  },
  // Report-only first (see docs/security/csp.md). Promote to
  // `Content-Security-Policy` only after the report stream is clean.
  {
    key: CSP_HEADER_NAME,
    value: buildCspReportOnly({ supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL }),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: {
    '/api/reports': ['./src/assets/fonts/**/*'],
  },
  experimental: {
    serverActions: {
      // Evidence uploads: max 8 MB per file, up to 4 files per submission.
      bodySizeLimit: '40mb',
    },
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
