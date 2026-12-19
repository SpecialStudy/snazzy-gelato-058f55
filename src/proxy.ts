import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

/**
 * Route protection at the edge of the app.
 *
 * This is a FIRST line of defence only: it checks that a request carries a
 * valid Supabase session. Role checks and tenant isolation are enforced again
 * in server components/actions (authorization) and in PostgreSQL RLS.
 */
const PROTECTED_PREFIXES = [
  '/dashboard',
  '/stores',
  '/employees',
  '/tasks',
  '/approvals',
  '/attendance',
  '/plans',
  '/performance',
  '/bonuses',
  '/reports',
  '/audit',
  '/notifications',
  '/settings',
  '/profile',
];

const AUTH_PAGES = ['/login', '/forgot-password', '/reset-password'];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { response, user, configured } = await updateSession(request);

  if (!configured) {
    return response;
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    loginUrl.searchParams.set('next', `${pathname}${search}`);
    const redirect = NextResponse.redirect(loginUrl);
    // Preserve refreshed auth cookies on the redirect response.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  // Signed-in users visiting auth pages are routed to their dashboard by the
  // page itself (it can also detect deactivated accounts without looping).
  void AUTH_PAGES;

  return response;
}

export const config = {
  matcher: [
    /*
     * Run on everything except static assets, image optimisation, the auth
     * callback route and API routes (API handlers authenticate themselves).
     */
    '/((?!api|auth|_next/static|_next/image|favicon.ico|robots.txt|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
