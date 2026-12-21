import { describe, expect, it } from 'vitest';
import { parseSiteUrl, siteUrlWithPath } from '@/lib/auth/site-url-policy';

describe('parseSiteUrl', () => {
  it('fails closed when production has no configured URL', () => {
    expect(parseSiteUrl(undefined, { production: true })).toMatchObject({
      ok: false,
      code: 'missingEnv',
    });
    expect(parseSiteUrl('   ', { production: true })).toMatchObject({
      ok: false,
      code: 'missingEnv',
    });
  });

  it('uses a local development default when unset outside production', () => {
    expect(parseSiteUrl(undefined, { production: false })).toEqual({
      ok: true,
      origin: 'http://localhost:3100',
      production: false,
    });
  });

  it('normalizes a valid production HTTPS origin', () => {
    expect(parseSiteUrl('https://androdex.vercel.app/', { production: true })).toEqual({
      ok: true,
      origin: 'https://androdex.vercel.app',
      production: true,
    });
  });

  it('rejects non-HTTPS production URLs but allows local HTTP in development', () => {
    expect(parseSiteUrl('http://androdex.vercel.app', { production: true })).toMatchObject({
      ok: false,
      code: 'invalidInput',
    });
    expect(parseSiteUrl('http://localhost:3100', { production: false })).toMatchObject({
      ok: true,
      origin: 'http://localhost:3100',
    });
  });

  it('rejects malformed values and header-injection payloads', () => {
    for (const raw of [
      'not a url',
      'https://androdex.vercel.app\r\nX-Injected: 1',
      'https://androdex.vercel.app\n',
      'https://androdex.vercel.app path',
      'https://user:pass@androdex.vercel.app',
      'https://androdex.vercel.app?next=https://evil.example',
      'https://androdex.vercel.app#fragment',
      'https://androdex.vercel.app/dashboard',
      'ftp://androdex.vercel.app',
    ]) {
      const result = parseSiteUrl(raw, { production: true });
      expect(result.ok, raw).toBe(false);
      if (!result.ok) expect(result.code).toBe('invalidInput');
    }
  });

  it('builds absolute links under the validated origin only', () => {
    expect(siteUrlWithPath('https://androdex.vercel.app', '/auth/callback')).toBe(
      'https://androdex.vercel.app/auth/callback',
    );
    expect(siteUrlWithPath('https://androdex.vercel.app', 'reset-password')).toBe(
      'https://androdex.vercel.app/reset-password',
    );
  });
});
