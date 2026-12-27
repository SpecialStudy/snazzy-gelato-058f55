import {
  Bell,
  Clock,
  FileBarChart,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  ScrollText,
  Settings,
  Store,
  Target,
  TrendingUp,
  UserCircle,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Dictionary } from '@/i18n';
import type { UserRole } from '@/lib/types';

export interface RoleNavItem {
  href: string;
  labelKey: keyof Dictionary['nav'];
  icon: LucideIcon;
}

export interface RoleNavSection {
  labelKey: keyof Dictionary['nav'];
  items: RoleNavItem[];
}

export interface RoleTab {
  key: 'home' | 'tasks' | 'attendance' | 'profile' | 'employees' | 'stores' | 'more';
  href?: string;
  labelKey: keyof Dictionary['nav'];
  icon: LucideIcon;
}

const HOME: RoleNavItem = { href: '/dashboard', labelKey: 'home', icon: LayoutDashboard };
const TASKS: RoleNavItem = { href: '/tasks', labelKey: 'tasks', icon: ListChecks };
const ATTENDANCE: RoleNavItem = { href: '/attendance', labelKey: 'attendance', icon: Clock };
const PROFILE: RoleNavItem = { href: '/profile', labelKey: 'profile', icon: UserCircle };
const EMPLOYEES: RoleNavItem = { href: '/employees', labelKey: 'employees', icon: Users };
const STORES: RoleNavItem = { href: '/stores', labelKey: 'stores', icon: Store };
const STORE_MANAGEMENT: RoleNavItem = { href: '/stores', labelKey: 'storeManagement', icon: Store };
const PLANS: RoleNavItem = { href: '/plans', labelKey: 'plans', icon: Target };
const PERFORMANCE: RoleNavItem = { href: '/performance', labelKey: 'performance', icon: TrendingUp };
const BONUSES: RoleNavItem = { href: '/bonuses', labelKey: 'bonuses', icon: Wallet };
const REPORTS: RoleNavItem = { href: '/reports', labelKey: 'reports', icon: FileBarChart };
const AUDIT: RoleNavItem = { href: '/audit', labelKey: 'audit', icon: ScrollText };
const NOTIFICATION_SETTINGS: RoleNavItem = {
  href: '/notifications',
  labelKey: 'notificationSettings',
  icon: Bell,
};
const SYSTEM_SETTINGS: RoleNavItem = {
  href: '/settings',
  labelKey: 'systemSettings',
  icon: Settings,
};

/**
 * Primary bottom tabs per role. Exact labels are keys resolved against the
 * active locale dictionary.
 *
 * - employee:     Asosiy, Vazifalar, Davomat, Profil
 * - store_admin:  Asosiy, Vazifalar, Davomat, Xodimlar, Yana
 * - super_admin:  Asosiy, Do‘konlar, Vazifalar, Xodimlar, Yana
 */
export function getRoleTabs(role: UserRole): RoleTab[] {
  if (role === 'employee') {
    return [
      { key: 'home', href: HOME.href, labelKey: HOME.labelKey, icon: HOME.icon },
      { key: 'tasks', href: TASKS.href, labelKey: TASKS.labelKey, icon: TASKS.icon },
      { key: 'attendance', href: ATTENDANCE.href, labelKey: ATTENDANCE.labelKey, icon: ATTENDANCE.icon },
      { key: 'profile', href: PROFILE.href, labelKey: PROFILE.labelKey, icon: PROFILE.icon },
    ];
  }
  if (role === 'store_admin') {
    return [
      { key: 'home', href: HOME.href, labelKey: HOME.labelKey, icon: HOME.icon },
      { key: 'tasks', href: TASKS.href, labelKey: TASKS.labelKey, icon: TASKS.icon },
      { key: 'attendance', href: ATTENDANCE.href, labelKey: ATTENDANCE.labelKey, icon: ATTENDANCE.icon },
      { key: 'employees', href: EMPLOYEES.href, labelKey: EMPLOYEES.labelKey, icon: EMPLOYEES.icon },
      { key: 'more', labelKey: 'more', icon: LayoutGrid },
    ];
  }
  return [
    { key: 'home', href: HOME.href, labelKey: HOME.labelKey, icon: HOME.icon },
    { key: 'stores', href: STORES.href, labelKey: STORES.labelKey, icon: STORES.icon },
    { key: 'tasks', href: TASKS.href, labelKey: TASKS.labelKey, icon: TASKS.icon },
    { key: 'employees', href: EMPLOYEES.href, labelKey: EMPLOYEES.labelKey, icon: EMPLOYEES.icon },
    { key: 'more', labelKey: 'more', icon: LayoutGrid },
  ];
}

/**
 * Secondary destinations.
 *
 * - employee: all other authorized features sit behind the Profil tab.
 * - store_admin: Yana sheet (never super-admin-only tools such as audit).
 * - super_admin: Yana sheet (system config, reports, audit, administration).
 */
export function getRoleMoreSections(role: UserRole): RoleNavSection[] {
  if (role === 'employee') {
    return [
      { labelKey: 'sectionInsights', items: [PLANS, PERFORMANCE, BONUSES] },
      { labelKey: 'sectionSystem', items: [NOTIFICATION_SETTINGS, SYSTEM_SETTINGS] },
    ];
  }
  if (role === 'store_admin') {
    return [
      {
        labelKey: 'sectionManage',
        items: [PLANS, PERFORMANCE, BONUSES, REPORTS, STORE_MANAGEMENT],
      },
      { labelKey: 'sectionSystem', items: [NOTIFICATION_SETTINGS, SYSTEM_SETTINGS] },
    ];
  }
  return [
    { labelKey: 'sectionInsights', items: [PLANS, PERFORMANCE, BONUSES] },
    // Super Admin has no Davomat tab; attendance stays reachable from Yana.
    { labelKey: 'sectionManage', items: [ATTENDANCE, REPORTS, AUDIT] },
    { labelKey: 'sectionSystem', items: [NOTIFICATION_SETTINGS, SYSTEM_SETTINGS] },
  ];
}

/** Desktop sidebar sections: primary role tabs first, then the More sections. */
export function getRoleSidebarSections(role: UserRole): RoleNavSection[] {
  const primary: RoleNavItem[] = getRoleTabs(role)
    .filter((tab): tab is RoleTab & { href: string } => Boolean(tab.href))
    .map((tab) => ({ href: tab.href, labelKey: tab.labelKey, icon: tab.icon }));
  return [{ labelKey: 'sectionMain', items: primary }, ...getRoleMoreSections(role)];
}

/** Every role-authorized route with its navigation label, for page titles. */
export function getRoleNavItems(role: UserRole): RoleNavItem[] {
  const primary: RoleNavItem[] = getRoleTabs(role)
    .filter((tab): tab is RoleTab & { href: string } => Boolean(tab.href))
    .map((tab) => ({ href: tab.href, labelKey: tab.labelKey, icon: tab.icon }));
  return [...primary, ...getRoleMoreSections(role).flatMap((section) => section.items)];
}

export function matchesPath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Best (longest-prefix) navigation item for the current path. */
export function findNavItem(pathname: string, role: UserRole): RoleNavItem | undefined {
  return getRoleNavItems(role)
    .filter((item) => matchesPath(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
