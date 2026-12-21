import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSiteUrl } from '@/lib/auth/site-url';
import { sanitizeNextPath } from '@/lib/redirect';

/**
 * Handles Supabase Auth redirects (invitations, password recovery, email
 * confirmation). Supports both the PKCE `code` flow and `token_hash` links.
 *
 * Redirect destinations are built exclusively from the configured
 * NEXT_PUBLIC_SITE_URL (never from the request Host / X-Forwarded-Host
 * headers). If that configuration is missing or invalid the handler fails
 * closed instead of falling back to a spoofable origin.
 */
export async function GET(request: NextRequest) {
  let base: string;
  try {
    base = getSiteUrl();
  } catch {
    return new NextResponse('Authentication redirect is not configured', {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const next = sanitizeNextPath(
    searchParams.get('next') ?? (type === 'recovery' ? '/reset-password' : '/dashboard'),
  );

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, base));
    }
  } else if (tokenHash && type) {
    const allowed = ['invite', 'recovery', 'magiclink', 'email', 'signup'];
    if (allowed.includes(type)) {
      const { error } = await supabase.auth.verifyOtp({
        type: type as 'invite' | 'recovery' | 'magiclink' | 'email',
        token_hash: tokenHash,
      });
      if (!error) {
        const destination = type === 'invite' || type === 'recovery' ? '/reset-password' : next;
        return NextResponse.redirect(new URL(destination, base));
      }
    }
  }

  return NextResponse.redirect(new URL('/login?reason=link_expired', base));
}
