import { describe, expect, it } from 'vitest';
import {
  CSP_ENFORCE_HEADER_NAME,
  CSP_HEADER_NAME,
  buildCspReportOnly,
} from '@/lib/security/csp';

const SUPABASE = 'https://naruhoyuwmgrzryvvtam.supabase.co';

describe('Content-Security-Policy (report-only)', () => {
  it('uses the report-only header while rolling out', () => {
    expect(CSP_HEADER_NAME).toBe('Content-Security-Policy-Report-Only');
    expect(CSP_ENFORCE_HEADER_NAME).toBe('Content-Security-Policy');
  });

  it('locks down the dangerous directives', () => {
    const csp = buildCspReportOnly({ supabaseUrl: SUPABASE });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it('allows the exact Supabase HTTP and Realtime origins, never wildcards', () => {
    const csp = buildCspReportOnly({ supabaseUrl: SUPABASE });
    expect(csp).toContain(`connect-src 'self' ${SUPABASE} wss://naruhoyuwmgrzryvvtam.supabase.co`);
    expect(csp).toContain(`img-src 'self' data: blob: ${SUPABASE}`);
    expect(csp).not.toContain('*');
    expect(csp).not.toContain('https://*.supabase.co');
  });

  it('omits Supabase sources when the URL is missing or invalid', () => {
    for (const supabaseUrl of [undefined, '', 'not-a-url', 'javascript:alert(1)']) {
      const csp = buildCspReportOnly({ supabaseUrl });
      expect(csp).not.toContain('supabase.co');
      expect(csp).not.toContain('*');
      expect(csp).toContain("connect-src 'self'");
    }
  });

  it('keeps documented transitional inline allowances', () => {
    const csp = buildCspReportOnly({ supabaseUrl: SUPABASE });
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  });
});
