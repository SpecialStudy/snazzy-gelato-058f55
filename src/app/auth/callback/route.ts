import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sanitizeNextPath } from '@/lib/redirect';

/**
 * Handles Supabase Auth redirects (invitations, password recovery, email
 * confirmation). Supports both the PKCE `code` flow and `token_hash` links.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const next = sanitizeNextPath(
    searchParams.get('next') ?? (type === 'recovery' ? '/reset-password' : '/dashboard'),
  );
  const base = process.env.NEXT_PUBLIC_SITE_URL || origin;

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
