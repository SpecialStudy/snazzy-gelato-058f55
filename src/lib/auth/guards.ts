import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AppError } from '@/lib/errors';
import { getDictionary } from '@/i18n';
import type { AuthContext, Locale, Profile, StoreMembership, UserRole } from '@/lib/types';

/**
 * Resolve the authenticated user's identity from Supabase Auth and load the
 * server-side profile + memberships. Never accepts role/store from the client.
 *
 * Cached per request so layouts and pages share one lookup.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return null;
  }

  // Verify the JWT locally (asymmetric signing key + cached JWKS) instead of
  // making a network round-trip to Supabase Auth on every page render.
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || !userId) return null;

  const { data: profileRow } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (!profileRow) return null;
  const profile = profileRow as Profile;

  let memberships: StoreMembership[] = [];
  let allStoreIds: string[] = [];

  if (profile.is_active) {
    const [membershipsRes, storesRes] = await Promise.all([
      supabase.from('store_memberships').select('*').eq('user_id', userId),
      profile.role === 'super_admin'
        ? supabase.from('stores').select('id')
        : Promise.resolve({ data: [] as Array<{ id: string }> }),
    ]);
    memberships = (membershipsRes.data ?? []) as StoreMembership[];
    allStoreIds = ((storesRes.data ?? []) as Array<{ id: string }>).map((s) => s.id);
  }

  const isSuperAdmin = profile.role === 'super_admin';
  const isStoreAdmin = profile.role === 'store_admin';

  const accessibleStoreIds = isSuperAdmin
    ? allStoreIds
    : memberships.map((m) => m.store_id);

  const managedStoreIds = isSuperAdmin
    ? allStoreIds
    : memberships.filter((m) => m.membership_role === 'store_admin').map((m) => m.store_id);

  return {
    userId,
    profile,
    role: profile.role,
    memberships,
    accessibleStoreIds,
    managedStoreIds,
    isSuperAdmin,
    canManage: isSuperAdmin || isStoreAdmin,
  };
});

/** Require an authenticated, active user. Inactive accounts are signed out of the UI flow. */
export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.profile.is_active) redirect('/login?deactivated=1');
  return ctx;
}

export async function requireSuperAdmin(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (ctx.role !== 'super_admin') redirect('/dashboard?denied=1');
  return ctx;
}

/** Super admin or store admin. */
export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (ctx.role === 'employee') redirect('/dashboard?denied=1');
  return ctx;
}

export async function requireEmployee(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (ctx.role !== 'employee') redirect('/dashboard');
  return ctx;
}

/** Throws AppError('forbidden') when the store is outside the caller's scope. */
export function assertStoreAccess(ctx: AuthContext, storeId: string): void {
  if (ctx.role === 'super_admin') return;
  if (!ctx.accessibleStoreIds.includes(storeId)) {
    throw new AppError('forbiddenStore');
  }
}

export function assertStoreManage(ctx: AuthContext, storeId: string): void {
  if (ctx.role === 'super_admin') return;
  if (!ctx.managedStoreIds.includes(storeId)) {
    throw new AppError('forbiddenStore');
  }
}

export function assertRole(ctx: AuthContext, roles: UserRole[]): void {
  if (!roles.includes(ctx.role)) {
    throw new AppError('forbidden');
  }
}

/** Locale for server-rendered UI, taken from the verified profile (or ?lang fallback). */
export function localeFromContext(ctx: AuthContext | null, fallback: Locale = 'uz'): Locale {
  return ctx?.profile.preferred_language ?? fallback;
}

export function dictFor(locale: Locale) {
  return getDictionary(locale);
}
