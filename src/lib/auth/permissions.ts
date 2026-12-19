// Pure permission helpers — no server-only imports, safe to unit test.
import type { AuthContext, UserRole } from '@/lib/types';

export function hasStoreAccess(ctx: AuthContext, storeId: string): boolean {
  if (ctx.role === 'super_admin') return true;
  return ctx.accessibleStoreIds.includes(storeId);
}

export function canManageStore(ctx: AuthContext, storeId: string): boolean {
  if (ctx.role === 'super_admin') return true;
  return ctx.managedStoreIds.includes(storeId);
}

export function hasRole(ctx: Pick<AuthContext, 'role'>, roles: UserRole[]): boolean {
  return roles.includes(ctx.role);
}

/**
 * Store admins may only manage employees (never other admins or super admins),
 * and only within stores they administer.
 */
export function canManageUser(
  ctx: AuthContext,
  target: { id: string; role: UserRole; storeIds: string[] },
): boolean {
  if (ctx.role === 'super_admin') return true;
  if (ctx.role !== 'store_admin') return false;
  if (target.role !== 'employee') return false;
  return target.storeIds.some((storeId) => ctx.managedStoreIds.includes(storeId));
}

/** Roles an actor may assign when creating or editing a user. */
export function assignableRoles(ctx: Pick<AuthContext, 'role'>): UserRole[] {
  if (ctx.role === 'super_admin') return ['store_admin', 'employee'];
  if (ctx.role === 'store_admin') return ['employee'];
  return [];
}
