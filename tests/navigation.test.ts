import { describe, expect, it } from 'vitest';
import {
  findNavItem,
  getRoleMoreSections,
  getRoleNavItems,
  getRoleSidebarSections,
  getRoleTabs,
  matchesPath,
} from '@/lib/navigation';

const hrefs = (role: Parameters<typeof getRoleNavItems>[0]) =>
  getRoleNavItems(role).map((item) => item.href);

describe('role-based navigation', () => {
  it('gives each role its exact primary tabs in order', () => {
    expect(getRoleTabs('employee').map((tab) => tab.key)).toEqual([
      'home',
      'tasks',
      'attendance',
      'profile',
    ]);
    expect(getRoleTabs('store_admin').map((tab) => tab.key)).toEqual([
      'home',
      'tasks',
      'attendance',
      'employees',
      'more',
    ]);
    expect(getRoleTabs('super_admin').map((tab) => tab.key)).toEqual([
      'home',
      'stores',
      'tasks',
      'employees',
      'more',
    ]);
  });

  it('folds all secondary employee destinations behind Profil', () => {
    const employee = hrefs('employee');
    for (const path of ['/plans', '/performance', '/bonuses', '/notifications', '/settings']) {
      expect(employee).toContain(path);
    }
    // Employees never receive management surfaces.
    for (const path of ['/stores', '/employees', '/reports', '/audit', '/approvals']) {
      expect(employee).not.toContain(path);
    }
  });

  it('never gives store managers super-admin-only tools', () => {
    const storeAdmin = hrefs('store_admin');
    expect(storeAdmin).not.toContain('/audit');
    // Store management is reachable from Yana for store managers.
    expect(storeAdmin).toContain('/stores');
    // Approvals are reached from the home block, not as a competing tab.
    expect(getRoleTabs('store_admin').map((tab) => tab.key)).not.toContain('approvals');
    for (const section of getRoleSidebarSections('store_admin')) {
      for (const item of section.items) {
        expect(item.href).not.toBe('/audit');
      }
    }
  });

  it('keeps system config, reports, audit and attendance reachable for super admins', () => {
    const superAdmin = hrefs('super_admin');
    for (const path of [
      '/stores',
      '/tasks',
      '/employees',
      '/reports',
      '/audit',
      '/settings',
      '/notifications',
      '/attendance',
    ]) {
      expect(superAdmin).toContain(path);
    }
    const moreHrefs = getRoleMoreSections('super_admin').flatMap((section) =>
      section.items.map((item) => item.href),
    );
    expect(moreHrefs).toContain('/audit');
    expect(moreHrefs).toContain('/reports');
    expect(moreHrefs).toContain('/attendance');
    // Primary workspace destinations stay out of Yana for super admins.
    expect(moreHrefs).not.toContain('/stores');
    expect(moreHrefs).not.toContain('/employees');
  });

  it('highlights the best matching navigation item for nested routes', () => {
    expect(findNavItem('/tasks', 'store_admin')?.href).toBe('/tasks');
    expect(findNavItem('/tasks/abc-123/edit', 'store_admin')?.href).toBe('/tasks');
    expect(findNavItem('/tasks', 'employee')?.labelKey).toBe('tasks');
    expect(matchesPath('/tasks', '/tasks')).toBe(true);
    expect(matchesPath('/tasks/abc', '/tasks')).toBe(true);
    expect(matchesPath('/tasksomething', '/tasks')).toBe(false);
  });

  it('keeps old route paths in the role navigation maps', () => {
    const storeAdminSidebar = getRoleSidebarSections('store_admin').flatMap((section) =>
      section.items.map((item) => item.href),
    );
    for (const path of ['/tasks', '/attendance', '/employees', '/plans', '/performance', '/bonuses', '/reports', '/notifications', '/settings']) {
      expect(storeAdminSidebar).toContain(path);
    }
  });
});
