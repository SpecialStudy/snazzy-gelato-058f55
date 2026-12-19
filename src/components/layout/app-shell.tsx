'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  BadgeCheck,
  Bell,
  ChevronDown,
  Clock,
  FileBarChart,
  Globe,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Monitor,
  Moon,
  ScrollText,
  Settings,
  Store,
  Sun,
  Target,
  TrendingUp,
  UserCircle,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { BrandMark } from '@/components/brand';
import { signOutAction } from '@/actions/auth';
import { updateLocaleAction, updateThemeAction } from '@/actions/preferences';
import { createClient } from '@/lib/supabase/client';
import type { Dictionary, TranslationKey } from '@/i18n';
import type { Locale, UserRole } from '@/lib/types';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  roles: UserRole[];
  section: 'main' | 'manage' | 'system';
}

const ALL: UserRole[] = ['super_admin', 'store_admin', 'employee'];
const ADMINS: UserRole[] = ['super_admin', 'store_admin'];

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, roles: ALL, section: 'main' },
  { href: '/tasks', labelKey: 'nav.tasks', icon: ListChecks, roles: ALL, section: 'main' },
  { href: '/attendance', labelKey: 'nav.attendance', icon: Clock, roles: ALL, section: 'main' },
  { href: '/plans', labelKey: 'nav.plans', icon: Target, roles: ALL, section: 'main' },
  { href: '/performance', labelKey: 'nav.performance', icon: TrendingUp, roles: ALL, section: 'main' },
  { href: '/bonuses', labelKey: 'nav.bonuses', icon: Wallet, roles: ALL, section: 'main' },
  { href: '/notifications', labelKey: 'nav.notifications', icon: Bell, roles: ALL, section: 'main' },
  { href: '/stores', labelKey: 'nav.stores', icon: Store, roles: ADMINS, section: 'manage' },
  { href: '/employees', labelKey: 'nav.employees', icon: Users, roles: ADMINS, section: 'manage' },
  { href: '/approvals', labelKey: 'nav.approvals', icon: BadgeCheck, roles: ADMINS, section: 'manage' },
  { href: '/reports', labelKey: 'nav.reports', icon: FileBarChart, roles: ADMINS, section: 'manage' },
  { href: '/audit', labelKey: 'nav.audit', icon: ScrollText, roles: ['super_admin'], section: 'system' },
  { href: '/settings', labelKey: 'nav.settings', icon: Settings, roles: ALL, section: 'system' },
];

const SECTION_LABEL: Record<NavItem['section'], TranslationKey> = {
  main: 'nav.sectionMain',
  manage: 'nav.sectionManage',
  system: 'nav.sectionSystem',
};

export interface ShellUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}

export function AppShell({
  user,
  locale,
  dict,
  initialUnread,
  children,
}: {
  user: ShellUser;
  locale: Locale;
  dict: Dictionary;
  initialUnread: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [previousInitialUnread, setPreviousInitialUnread] = useState(initialUnread);

  // Server-rendered unread count is the source of truth after a refresh.
  if (initialUnread !== previousInitialUnread) {
    setPreviousInitialUnread(initialUnread);
    setUnread(initialUnread);
  }

  // Keep unread badge in sync with Realtime.
  const refreshUnread = useCallback(async () => {
    try {
      const supabase = createClient();
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('is_read', false);
      if (typeof count === 'number') setUnread(count);
    } catch {
      /* non-critical */
    }
  }, []);

  useEffect(() => {
    const onChange = () => void refreshUnread();
    window.addEventListener('androdex:notifications-changed', onChange);

    let supabase: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null;
    try {
      supabase = createClient();
      channel = supabase
        .channel(`notifications:${user.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
          () => void refreshUnread(),
        )
        .subscribe();
    } catch {
      // Realtime unavailable (e.g. missing env in preview) — polling-free degradation.
    }

    return () => {
      window.removeEventListener('androdex:notifications-changed', onChange);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [user.id, refreshUnread]);

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const sections: Array<NavItem['section']> = ['main', 'manage', 'system'];

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Link href="/dashboard" className="inline-flex items-center gap-2.5">
          <BrandMark />
          <span className="flex flex-col leading-tight">
            <span className="text-[15px] font-bold tracking-tight">AndroDex</span>
            <span className="text-[10px] font-medium text-muted">{dict.roles[user.role]}</span>
          </span>
        </Link>
        <button
          type="button"
          className="rounded-lg p-1.5 text-muted hover:bg-surface-3 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label={dict.common.close}
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4" aria-label="Main navigation">
        {sections.map((section) => {
          const items = visibleItems.filter((item) => item.section === section);
          if (items.length === 0) return null;
          return (
            <div key={section} className="mt-4 first:mt-1">
              <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-wider text-muted uppercase">
                {dict.nav[SECTION_LABEL[section].replace('nav.', '') as 'sectionMain' | 'sectionManage' | 'sectionSystem']}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active =
                    pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const label = dict.nav[
                    item.labelKey.replace('nav.', '') as keyof Dictionary['nav']
                  ] as string;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          'group flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                          active
                            ? 'bg-primary-soft text-primary'
                            : 'text-muted hover:bg-surface-3 hover:text-foreground',
                        )}
                      >
                        <item.icon className="size-[18px] shrink-0" aria-hidden />
                        <span className="flex-1 truncate">{label}</span>
                        {item.href === '/notifications' && unread > 0 && (
                          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-border p-3">
        <div className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
            {user.fullName.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.fullName}</p>
            <p className="truncate text-[11px] text-muted">{user.email}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-surface lg:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="animate-fade absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="animate-in-up absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-border bg-surface shadow-2xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <Topbar
          user={user}
          dict={dict}
          locale={locale}
          unread={unread}
          onOpenMenu={() => setMobileOpen(true)}
        />
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Topbar
// ---------------------------------------------------------------------------
function Topbar({
  user,
  dict,
  locale,
  unread,
  onOpenMenu,
}: {
  user: ShellUser;
  dict: Dictionary;
  locale: Locale;
  unread: number;
  onOpenMenu: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMenu}
          className="rounded-lg p-2 text-muted transition hover:bg-surface-3 hover:text-foreground lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="size-5" aria-hidden />
        </button>
        <div className="hidden items-center gap-2 text-sm text-muted sm:flex">
          <span className="inline-flex size-2 rounded-full bg-success" aria-hidden />
          <span>{dict.brand.tagline}</span>
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <NotificationBell unread={unread} label={dict.nav.notifications} />
        <LanguageMenu locale={locale} dict={dict} />
        <ThemeMenu dict={dict} />
        <div className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden />
        <UserMenu user={user} dict={dict} />
      </div>
    </header>
  );
}

function useClickOutside(onOutside: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onOutside();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onOutside]);
  return ref;
}

function NotificationBell({ unread, label }: { unread: number; label: string }) {
  return (
    <Link
      href="/notifications"
      aria-label={label}
      className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted transition hover:bg-surface-3 hover:text-foreground"
    >
      <Bell className="size-[18px]" aria-hidden />
      {unread > 0 && (
        <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] leading-4 font-bold text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

function LanguageMenu({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const ref = useClickOutside(useCallback(() => setOpen(false), []));

  const choose = async (next: Locale) => {
    setOpen(false);
    if (next === locale || pending) return;
    setPending(true);
    const result = await updateLocaleAction({ preferredLanguage: next });
    setPending(false);
    if (result.ok) router.refresh();
  };

  const options: Array<{ value: Locale; label: string }> = [
    { value: 'uz', label: "O‘zbekcha" },
    { value: 'ru', label: 'Русский' },
    { value: 'en', label: 'English' },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted transition hover:bg-surface-3 hover:text-foreground"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={dict.common.language}
        disabled={pending}
      >
        <Globe className="size-[18px]" aria-hidden />
        <span className="hidden text-xs font-semibold uppercase sm:inline">{locale}</span>
      </button>
      {open && (
        <div
          role="menu"
          className="animate-in-up absolute right-0 mt-2 w-40 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-xl"
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={option.value === locale}
              onClick={() => void choose(option.value)}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface-3',
                option.value === locale ? 'font-semibold text-primary' : 'text-foreground',
              )}
            >
              {option.label}
              <span className="text-[10px] font-semibold text-muted uppercase">{option.value}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const subscribeToMount = () => () => {};

function ThemeMenu({ dict }: { dict: Dictionary }) {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const mounted = useSyncExternalStore(
    subscribeToMount,
    () => true,
    () => false,
  );
  const ref = useClickOutside(useCallback(() => setOpen(false), []));

  const choose = (value: 'light' | 'dark' | 'system') => {
    setTheme(value);
    setOpen(false);
    // Persist to the profile so the preference follows the user across devices.
    void updateThemeAction({ theme: value });
  };

  const options = [
    { value: 'light' as const, label: dict.settings.themeLight, icon: Sun },
    { value: 'dark' as const, label: dict.settings.themeDark, icon: Moon },
    { value: 'system' as const, label: dict.settings.themeSystem, icon: Monitor },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-9 items-center justify-center rounded-lg text-muted transition hover:bg-surface-3 hover:text-foreground"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={dict.common.theme}
      >
        {mounted && theme === 'dark' ? (
          <Moon className="size-[18px]" aria-hidden />
        ) : (
          <Sun className="size-[18px]" aria-hidden />
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="animate-in-up absolute right-0 mt-2 w-44 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-xl"
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={mounted && theme === option.value}
              onClick={() => choose(option.value)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface-3',
                mounted && theme === option.value ? 'font-semibold text-primary' : 'text-foreground',
              )}
            >
              <option.icon className="size-4" aria-hidden />
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu({ user, dict }: { user: ShellUser; dict: Dictionary }) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(useCallback(() => setOpen(false), []));

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-2 rounded-lg px-1.5 transition hover:bg-surface-3"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">
          {user.fullName.slice(0, 2).toUpperCase()}
        </span>
        <span className="hidden max-w-32 truncate text-sm font-medium md:inline">{user.fullName}</span>
        <ChevronDown className="hidden size-4 text-muted md:inline" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="animate-in-up absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-xl"
        >
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <p className="mt-1 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
              {dict.roles[user.role]}
            </p>
          </div>
          <div className="my-1 h-px bg-border" />
          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition hover:bg-surface-3"
          >
            <UserCircle className="size-4 text-muted" aria-hidden />
            {dict.nav.profile}
          </Link>
          <Link
            href="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition hover:bg-surface-3"
          >
            <Settings className="size-4 text-muted" aria-hidden />
            {dict.nav.settings}
          </Link>
          <div className="my-1 h-px bg-border" />
          <form action={signOutAction}>
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-danger transition hover:bg-danger-soft"
            >
              <LogOut className="size-4" aria-hidden />
              {dict.common.logout}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
