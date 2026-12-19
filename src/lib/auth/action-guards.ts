import 'server-only';

import { getAuthContext } from '@/lib/auth/guards';
import { AppError } from '@/lib/errors';
import type { AuthContext } from '@/lib/types';

/**
 * Action-side guards. Unlike the page guards these never redirect — they throw
 * AppError, which server actions convert to a typed failure via toFailure().
 */
export async function requireActionAuth(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx || !ctx.profile.is_active) {
    throw new AppError('unauthorized');
  }
  return ctx;
}

export async function requireActionAdmin(): Promise<AuthContext> {
  const ctx = await requireActionAuth();
  if (ctx.role === 'employee') {
    throw new AppError('forbidden');
  }
  return ctx;
}

export async function requireActionSuperAdmin(): Promise<AuthContext> {
  const ctx = await requireActionAuth();
  if (ctx.role !== 'super_admin') {
    throw new AppError('forbidden');
  }
  return ctx;
}

/** Throws unless the caller may manage the given store (super admin or its store admin). */
export function assertActionStoreManage(ctx: AuthContext, storeId: string): void {
  if (ctx.role === 'super_admin') return;
  if (!ctx.managedStoreIds.includes(storeId)) {
    throw new AppError('forbiddenStore');
  }
}

/** Throws unless the caller may read the given store's data. */
export function assertActionStoreAccess(ctx: AuthContext, storeId: string): void {
  if (ctx.role === 'super_admin') return;
  if (!ctx.accessibleStoreIds.includes(storeId)) {
    throw new AppError('forbiddenStore');
  }
}
