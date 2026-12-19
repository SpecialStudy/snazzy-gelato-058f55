import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Refreshes the Supabase auth session on every matched request and returns
 * the verified user (if any). Used by src/proxy.ts.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Without configuration the app renders a setup screen instead of crashing.
  if (!url || !anonKey) {
    return { response, user: null, configured: false as const };
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // IMPORTANT: do not run code between createServerClient and auth.getClaims().
  // The project signs JWTs with an asymmetric key, so getClaims() verifies the
  // token locally against the cached JWKS instead of calling the Auth server on
  // every request (much faster on mobile networks).
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const user = !error && claims?.sub ? { id: claims.sub } : null;

  return { response, user, configured: true as const };
}
