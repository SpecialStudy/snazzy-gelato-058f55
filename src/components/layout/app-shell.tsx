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
  Bell,
  ChevronDown,
  ChevronRight,
  Globe,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  UserCircle,
  X,
  type LucideIcon,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { updateLocaleAction, updateThemeAction } from '@/actions/preferences';
import { createClient } from '@/lib/supabase/client';
import type { Dictionary } from '@/i18n';
import type { Locale, UserRole } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  findNavItem,
  getRoleMoreSections,
  getRoleSidebarSections,
  getRoleTabs,
  matchesPath,
  type RoleNavItem,
  type RoleNavSection,
  type RoleTab,
} from '@/lib/navigation';

export interface ShellUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}

function initials(name: string): string {
  return name.trim().slice(0, 2).toUpperCase() || 'HU';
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
  // The sheet is tied to the path it was opened on, so navigation closes it
  // without a post-render state reset effect.
  const [mobileOpenPath, setMobileOpenPath] = useState<string | null>(null);
  const mobileOpen = mobileOpenPath === pathname;
  const setMobileOpen = (open: boolean) => setMobileOpenPath(open ? pathname : null);
  const [unread, setUnread] = useState(initialUnread);
  const [previousInitialUnread, setPreviousInitialUnread] = useState(initialUnread);

  // Server-rendered unread count is the source of truth after a refresh.
  if (initialUnread !== previousInitialUnread) {
    setPreviousInitialUnread(initialUnread);
    setUnread(initialUnread);
  }

  const tabs = getRoleTabs(user.role);
  const sidebarSections = getRoleSidebarSections(user.role);
  const moreSections = getRoleMoreSections(user.role);
  const canOpenMore = tabs.some((tab) => tab.key === 'more');
  const currentItem = findNavItem(pathname, user.role);
  const pageTitle = currentItem ? dict.nav[currentItem.labelKey] : dict.brand.appName;
  const isTabRoute = tabs.some((tab) => tab.href && matchesPath(pathname, tab.href));
  const moreActive = canOpenMore && (mobileOpen || !isTabRoute);

  // Keep unread badge in sync with Realtime.
  const refreshUnread = useCallback(async () => {
    try {
      const supabase = createClient();
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
      if (typeof count === 'number') setUnread(count);
    } catch {
      /* non-critical */
    }
  }, [user.id]);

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

  // Lock page scroll while the mobile sheet is open.
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  // Close the mobile sheet with Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpenPath(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar — near-black rail with violet accents */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[256px] flex-col overflow-hidden bg-[var(--sidebar-surface)] text-slate-100 lg:flex">
        <div
          className="pointer-events-none absolute -top-24 -left-10 size-72 rounded-full bg-[#8b6cf7]/20 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute right-[-30%] bottom-10 h-64 w-72 rounded-full bg-[#c084fc]/15 blur-3xl"
          aria-hidden
        />
        <div className="relative flex h-[76px] shrink-0 items-center px-5">
          <Link href="/dashboard" className="inline-flex flex-col items-start gap-1">
            <BrandLogo tone="light" />
            <span className="text-[10px] font-semibold tracking-[0.12em] text-[#c4b5fd]/80 uppercase">
              {dict.roles[user.role]}
            </span>
          </Link>
        </div>

        <nav className="scrollbar-thin relative flex-1 overflow-y-auto px-3 pb-4" aria-label="Main navigation">
          {sidebarSections.map((section) => (
            <SidebarSection key={section.labelKey} section={section} pathname={pathname} dict={dict} unread={unread} />
          ))}
        </nav>

        <div className="relative p-3">
          <Link
            href="/profile"
            className="flex items-center gap-3 rounded-[22px] border border-white/10 bg-white/[0.06] px-3 py-2.5 transition-colors hover:bg-white/[0.1]"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ede4ff] via-[#c4b5fd] to-[#8b6cf7] text-[11px] font-bold text-[#17112b]">
              {initials(user.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">{user.fullName}</p>
              <p className="truncate text-[11px] text-white/55">{user.email}</p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-white/40" aria-hidden />
          </Link>
        </div>
      </aside>

      {/* Mobile app bar */}
      <header className="glass pt-safe sticky top-0 z-30 border-b border-border/60 lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <Link href="/dashboard" className="flex min-w-0 flex-col gap-0.5">
            <BrandLogo className="items-start" />
            <span className="truncate text-[10px] leading-none font-medium text-muted">{pageTitle}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            <NotificationBell unread={unread} label={dict.nav.notifications} />
            {canOpenMore ? (
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label={dict.nav.more}
                aria-expanded={mobileOpen}
                className="native-tap flex size-11 items-center justify-center rounded-full bg-gradient-to-br from-[#ede4ff] via-[#c4b5fd] to-[#8b6cf7] text-[11px] font-bold text-[#17112b] shadow-[0_8px_18px_-10px_rgba(91,61,245,0.7)] ring-1 ring-white/50"
              >
                {initials(user.fullName)}
              </button>
            ) : (
              <Link
                href="/profile"
                aria-label={dict.nav.profile}
                aria-current={matchesPath(pathname, '/profile') ? 'page' : undefined}
                className="native-tap flex size-11 items-center justify-center rounded-full bg-gradient-to-br from-[#ede4ff] via-[#c4b5fd] to-[#8b6cf7] text-[11px] font-bold text-[#17112b] shadow-[0_8px_18px_-10px_rgba(91,61,245,0.7)] ring-1 ring-white/50"
              >
                {initials(user.fullName)}
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Desktop top bar */}
      <div className="lg:pl-[256px]">
        <header className="glass sticky top-0 z-20 hidden h-16 items-center justify-between gap-4 border-b border-border/60 px-6 lg:flex lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <h2 className="truncate text-[15px] font-bold tracking-tight">{pageTitle}</h2>
            <span className="hidden size-1 rounded-full bg-border-strong xl:inline-block" aria-hidden />
            <span className="hidden truncate text-sm text-muted xl:inline">{dict.brand.tagline}</span>
          </div>

          <div className="flex items-center gap-1">
            <NotificationBell unread={unread} label={dict.nav.notifications} />
            <LanguageMenu locale={locale} dict={dict} />
            <ThemeMenu dict={dict} />
            <div className="mx-2 h-6 w-px bg-border" aria-hidden />
            <UserMenu user={user} dict={dict} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 pt-4 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>

      {/* Mobile floating pill tab bar: 4 tabs for employees, 5 for managers */}
      <MobileTabBar
        tabs={tabs}
        pathname={pathname}
        dict={dict}
        unread={unread}
        moreActive={moreActive}
        onOpenMore={() => setMobileOpenPath((v) => (v === pathname ? null : pathname))}
      />

      {/* Mobile "Yana" sheet (store admin / super admin) */}
      {canOpenMore && mobileOpen && (
        <MobileSheet
          user={user}
          locale={locale}
          dict={dict}
          unread={unread}
          pathname={pathname}
          sections={moreSections}
          onClose={() => setMobileOpen(false)}
        />
      )}
    </div>
  );
}

function SidebarSection({
  section,
  pathname,
  dict,
  unread,
}: {
  section: RoleNavSection;
  pathname: string;
  dict: Dictionary;
  unread: number;
}) {
  if (section.items.length === 0) return null;
  return (
    <div className="mt-4 first:mt-1">
      <p className="px-3.5 pb-1.5 text-[10px] font-semibold tracking-[0.16em] text-white/40 uppercase">
        {dict.nav[section.labelKey]}
      </p>
      <ul className="space-y-1">
        {section.items.map((item) => {
          const active = matchesPath(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-semibold transition-colors',
                  active
                    ? 'bg-[var(--mint)] text-[var(--mint-ink)] shadow-[0_12px_24px_-14px_rgba(139,108,247,0.75)]'
                    : 'text-white/70 hover:bg-white/[0.07] hover:text-white',
                )}
              >
                <item.icon
                  className={cn(
                    'size-[18px] shrink-0',
                    active ? 'text-[var(--mint-ink)]' : 'text-white/55 group-hover:text-white',
                  )}
                  aria-hidden
                />
                <span className="flex-1 truncate">{dict.nav[item.labelKey]}</span>
                {item.href === '/notifications' && unread > 0 && (
                  <span
                    className={cn(
                      'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                      active
                        ? 'bg-[var(--mint-ink)] text-[var(--mint)]'
                        : 'bg-[var(--mint)] text-[var(--mint-ink)]',
                    )}
                  >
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
}

// ---------------------------------------------------------------------------
// Mobile bottom navigation
// ---------------------------------------------------------------------------
function MobileTabBar({
  tabs,
  pathname,
  dict,
  unread,
  moreActive,
  onOpenMore,
}: {
  tabs: RoleTab[];
  pathname: string;
  dict: Dictionary;
  unread: number;
  moreActive: boolean;
  onOpenMore: () => void;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:hidden">
      <nav
        aria-label="Mobile navigation"
        className="pointer-events-auto mx-auto grid max-w-md auto-cols-fr grid-flow-col gap-1 rounded-full border border-white/10 bg-[var(--nav-surface)]/95 p-1.5 shadow-[0_24px_52px_-16px_rgba(5,4,10,0.8)] backdrop-blur-xl"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.href ? matchesPath(pathname, tab.href) : moreActive;
          const content = (
            <>
              <span className="relative">
                <Icon className="size-[19px]" aria-hidden strokeWidth={active ? 2.4 : 2} />
                {tab.key === 'more' && unread > 0 && (
                  <span
                    className={cn(
                      'absolute -top-1 -right-1.5 size-2 rounded-full ring-2',
                      active
                        ? 'bg-[var(--mint-ink)] ring-[var(--mint)]'
                        : 'bg-[#ff8299] ring-[var(--nav-surface)]',
                    )}
                    aria-hidden
                  />
                )}
              </span>
              <span className="max-w-full truncate text-[10px] leading-none font-semibold">
                {dict.nav[tab.labelKey]}
              </span>
            </>
          );
          const baseClass = cn(
            'native-tap flex h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-full px-0.5 transition-colors',
            active
              ? 'bg-[var(--mint)] text-[var(--mint-ink)] shadow-[0_10px_20px_-12px_rgba(139,108,247,0.85)]'
              : 'text-white/65 hover:bg-white/[0.06] hover:text-white',
          );

          return tab.href ? (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={baseClass}
            >
              {content}
            </Link>
          ) : (
            <button
              key={tab.key}
              type="button"
              onClick={onOpenMore}
              aria-expanded={moreActive}
              className={baseClass}
            >
              {content}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mobile "Yana" sheet
// ---------------------------------------------------------------------------
const subscribeToMount = () => () => {};

function MobileSheet({
  user,
  locale,
  dict,
  unread,
  pathname,
  sections,
  onClose,
}: {
  user: ShellUser;
  locale: Locale;
  dict: Dictionary;
  unread: number;
  pathname: string;
  sections: RoleNavSection[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [localePending, setLocalePending] = useState(false);
  const mounted = useSyncExternalStore(
    subscribeToMount,
    () => true,
    () => false,
  );

  const chooseLocale = async (next: Locale) => {
    if (next === locale || localePending) return;
    setLocalePending(true);
    const result = await updateLocaleAction({ preferredLanguage: next });
    setLocalePending(false);
    if (result.ok) router.refresh();
  };

  const chooseTheme = (value: 'light' | 'dark' | 'system') => {
    setTheme(value);
    void updateThemeAction({ theme: value });
  };

  const locales: Array<{ value: Locale; label: string }> = [
    { value: 'uz', label: 'UZ' },
    { value: 'ru', label: 'RU' },
    { value: 'en', label: 'EN' },
  ];
  const themes: Array<{ value: 'light' | 'dark' | 'system'; label: string; icon: LucideIcon }> = [
    { value: 'light', label: dict.settings.themeLight, icon: Sun },
    { value: 'dark', label: dict.settings.themeDark, icon: Moon },
    { value: 'system', label: dict.settings.themeSystem, icon: Monitor },
  ];

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        className="animate-fade absolute inset-0 bg-[#05040a]/65 backdrop-blur-[3px]"
        onClick={onClose}
        aria-hidden
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={dict.nav.more}
        className="animate-sheet-up absolute inset-x-0 bottom-0 flex max-h-[90dvh] flex-col overflow-hidden rounded-t-[32px] border-t border-border bg-surface shadow-[0_-24px_60px_-20px_rgba(5,4,10,0.65)]"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-border-strong" aria-hidden />
        <div className="flex shrink-0 items-center gap-3 px-5 pt-3 pb-4">
          <Link
            href="/profile"
            onClick={onClose}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ede4ff] via-[#c4b5fd] to-[#8b6cf7] text-sm font-bold text-[#17112b] ring-1 ring-white/50">
              {initials(user.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-bold tracking-tight">{user.fullName}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
              <span className="mt-1 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
                {dict.roles[user.role]} · {dict.nav.profile}
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="native-tap flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {sections.map((section) => (
            <div key={section.labelKey} className="mb-4 last:mb-1">
              <p className="px-1 pb-2 text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                {dict.nav[section.labelKey]}
              </p>
              <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                {section.items.map((item) => (
                  <SheetLink
                    key={`${item.href}:${item.labelKey}`}
                    item={item}
                    active={matchesPath(pathname, item.href)}
                    dict={dict}
                    unread={unread}
                    onSelect={onClose}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="shrink-0 space-y-2.5 border-t border-border bg-surface px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <div className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted">
              <Globe className="size-4" aria-hidden />
            </span>
            <div className="grid flex-1 grid-cols-3 gap-1 rounded-full bg-surface-3 p-1">
              {locales.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => void chooseLocale(option.value)}
                  disabled={localePending}
                  className={cn(
                    'native-tap h-11 rounded-full text-xs font-semibold transition-colors',
                    option.value === locale
                      ? 'bg-surface text-foreground shadow-sm'
                      : 'text-muted',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted">
              {mounted && theme === 'dark' ? (
                <Moon className="size-4" aria-hidden />
              ) : (
                <Sun className="size-4" aria-hidden />
              )}
            </span>
            <div className="grid flex-1 grid-cols-3 gap-1 rounded-full bg-surface-3 p-1">
              {themes.map((option) => {
                const activeTheme = mounted && theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => chooseTheme(option.value)}
                    aria-pressed={activeTheme}
                    className={cn(
                      'native-tap inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-1 text-[11px] font-semibold transition-colors',
                      activeTheme ? 'bg-surface text-foreground shadow-sm' : 'text-muted',
                    )}
                  >
                    <option.icon className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <SignOutButton
            userId={user.id}
            className="native-tap flex h-11 w-full items-center justify-center gap-2 rounded-full bg-danger-soft text-sm font-semibold text-danger"
          >
            <LogOut className="size-4" aria-hidden />
            {dict.common.logout}
          </SignOutButton>
        </div>
      </section>
    </div>
  );
}

function SheetLink({
  item,
  active,
  dict,
  unread,
  onSelect,
}: {
  item: RoleNavItem;
  active: boolean;
  dict: Dictionary;
  unread: number;
  onSelect: () => void;
}) {
  return (
    <Link
      href={item.href}
      onClick={onSelect}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'native-tap flex min-w-0 items-center gap-2.5 rounded-[20px] border p-3 text-[13px] font-semibold transition-colors',
        active
          ? 'border-primary/30 bg-primary-soft text-primary'
          : 'border-border bg-surface-2 text-foreground',
      )}
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-full',
          active ? 'bg-primary text-primary-foreground' : 'bg-surface-3 text-muted',
        )}
      >
        <item.icon className="size-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-xs leading-[1.15] font-semibold sm:text-[13px]">
        {dict.nav[item.labelKey]}
      </span>
      {item.href === '/notifications' && unread > 0 && (
        <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-[#ff8299] px-1.5 py-0.5 text-[10px] font-bold text-[#2b0a12]">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Shared controls
// ---------------------------------------------------------------------------
function NotificationBell({ unread, label }: { unread: number; label: string }) {
  return (
    <Link
      href="/notifications"
      aria-label={label}
      className="native-tap relative inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-3 hover:text-foreground"
    >
      <Bell className="size-[19px]" aria-hidden />
      {unread > 0 && (
        <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-[#ff8299] px-1 text-[9px] leading-4 font-bold text-[#2b0a12] ring-2 ring-surface">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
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
    { value: 'uz', label: "O'zbekcha" },
    { value: 'ru', label: 'Русский' },
    { value: 'en', label: 'English' },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-muted transition hover:bg-surface-3 hover:text-foreground"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={dict.common.language}
        disabled={pending}
      >
        <Globe className="size-[18px]" aria-hidden />
        <span className="text-xs font-semibold uppercase">{locale}</span>
      </button>
      {open && (
        <div
          role="menu"
          className="animate-in-up absolute right-0 mt-2 w-44 overflow-hidden rounded-[22px] border border-border bg-surface p-1.5 shadow-xl"
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={option.value === locale}
              onClick={() => void choose(option.value)}
              className={cn(
                'flex w-full items-center justify-between rounded-full px-3.5 py-2 text-left text-sm transition hover:bg-surface-3',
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
        className="inline-flex size-11 items-center justify-center rounded-full text-muted transition hover:bg-surface-3 hover:text-foreground"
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
          className="animate-in-up absolute right-0 mt-2 w-48 overflow-hidden rounded-[22px] border border-border bg-surface p-1.5 shadow-xl"
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={mounted && theme === option.value}
              onClick={() => choose(option.value)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-left text-sm transition hover:bg-surface-3',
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
        className="inline-flex h-11 items-center gap-2 rounded-full px-1.5 pr-2.5 transition hover:bg-surface-3"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-[#ede4ff] via-[#c4b5fd] to-[#8b6cf7] text-[11px] font-bold text-[#17112b]">
          {initials(user.fullName)}
        </span>
        <span className="max-w-32 truncate text-sm font-semibold">{user.fullName}</span>
        <ChevronDown className="size-4 text-muted" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="animate-in-up absolute right-0 mt-2 w-64 overflow-hidden rounded-[22px] border border-border bg-surface p-1.5 shadow-xl"
        >
          <div className="px-3.5 py-2.5">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <p className="mt-1.5 inline-flex rounded-full bg-primary-soft px-2.5 py-0.5 text-[10px] font-semibold text-primary">
              {dict.roles[user.role]}
            </p>
          </div>
          <div className="my-1 h-px bg-border" />
          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-full px-3.5 py-2 text-sm transition hover:bg-surface-3"
          >
            <UserCircle className="size-4 text-muted" aria-hidden />
            {dict.nav.profile}
          </Link>
          <Link
            href="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-full px-3.5 py-2 text-sm transition hover:bg-surface-3"
          >
            <Settings className="size-4 text-muted" aria-hidden />
            {dict.nav.systemSettings}
          </Link>
          <div className="my-1 h-px bg-border" />
          <SignOutButton
            userId={user.id}
            role="menuitem"
            className="flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-left text-sm text-danger transition hover:bg-danger-soft"
          >
            <LogOut className="size-4" aria-hidden />
            {dict.common.logout}
          </SignOutButton>
        </div>
      )}
    </div>
  );
}
