import { describe, expect, it } from 'vitest';
import {
  assignableRoles,
  canManageStore,
  canManageUser,
  hasRole,
  hasStoreAccess,
} from '@/lib/auth/permissions';
import { sanitizeNextPath, homePathForRole } from '@/lib/redirect';
import type { AuthContext, Profile } from '@/lib/types';

function profile(role: Profile['role']): Profile {
  return {
    id: role === 'super_admin' ? 'u-super' : role === 'store_admin' ? 'u-admin' : 'u-emp',
    full_name: 'Test User',
    email: 'test@example.com',
    phone: null,
    role,
    preferred_language: 'uz',
    theme: 'system',
    avatar_url: null,
    is_active: true,
    last_login_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  } as Profile;
}

function ctx(role: Profile['role'], overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: profile(role).id,
    profile: profile(role),
    role,
    memberships: [],
    accessibleStoreIds: [],
    managedStoreIds: [],
    isSuperAdmin: role === 'super_admin',
    canManage: role !== 'employee',
    ...overrides,
  };
}

describe('permission helpers', () => {
  it('allows super admins everywhere', () => {
    const superAdmin = ctx('super_admin');
    expect(hasStoreAccess(superAdmin, 'any-store')).toBe(true);
    expect(canManageStore(superAdmin, 'any-store')).toBe(true);
    expect(assignableRoles(superAdmin)).toEqual(['store_admin', 'employee']);
    expect(hasRole(superAdmin, ['super_admin'])).toBe(true);
    expect(hasRole(superAdmin, ['store_admin', 'employee'])).toBe(false);
  });

  it('scopes store admins to their stores and employees', () => {
    const admin = ctx('store_admin', {
      accessibleStoreIds: ['s1'],
      managedStoreIds: ['s1'],
    });
    expect(hasStoreAccess(admin, 's1')).toBe(true);
    expect(hasStoreAccess(admin, 's2')).toBe(false);
    expect(canManageStore(admin, 's1')).toBe(true);
    expect(canManageStore(admin, 's2')).toBe(false);
    expect(assignableRoles(admin)).toEqual(['employee']);

    expect(canManageUser(admin, { id: 'e1', role: 'employee', storeIds: ['s1'] })).toBe(true);
    expect(canManageUser(admin, { id: 'e1', role: 'employee', storeIds: ['s2'] })).toBe(false);
    expect(canManageUser(admin, { id: 'e2', role: 'store_admin', storeIds: ['s1'] })).toBe(false);
    expect(canManageUser(admin, { id: 'su', role: 'super_admin', storeIds: ['s1'] })).toBe(false);
  });

  it('denies all management to employees', () => {
    const employee = ctx('employee', { accessibleStoreIds: ['s1'] });
    expect(hasStoreAccess(employee, 's1')).toBe(true);
    expect(canManageStore(employee, 's1')).toBe(false);
    expect(assignableRoles(employee)).toEqual([]);
    expect(canManageUser(employee, { id: 'e1', role: 'employee', storeIds: ['s1'] })).toBe(false);
  });
});

describe('redirect sanitizer', () => {
  it('allows only same-origin relative paths', () => {
    expect(sanitizeNextPath('/tasks/123?tab=evidence')).toBe('/tasks/123?tab=evidence');
    expect(sanitizeNextPath('/')).toBe('/');
    expect(sanitizeNextPath('//evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('/\\evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('https://evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('javascript:alert(1)')).toBe('/dashboard');
    expect(sanitizeNextPath(null)).toBe('/dashboard');
    expect(sanitizeNextPath('tasks', '/home')).toBe('/home');
  });

  it('routes every role to the dashboard', () => {
    expect(homePathForRole('super_admin')).toBe('/dashboard');
    expect(homePathForRole('store_admin')).toBe('/dashboard');
    expect(homePathForRole('employee')).toBe('/dashboard');
  });
});
