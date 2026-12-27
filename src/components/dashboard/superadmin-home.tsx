import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  Clock,
  ListChecks,
  Plus,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { Translator } from '@/i18n';
import type { DashboardData } from '@/lib/data/dashboard';
import type { Locale } from '@/lib/types';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardLink, CardTitle } from '@/components/ui/primitives';

const TILE_TONES = {
  primary: 'bg-primary-soft text-primary',
  info: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-surface-3 text-muted',
} as const;

const TILE_SHADOW =
  'shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04),0_22px_48px_-34px_rgb(var(--shadow-color)/0.35)]';

/**
 * Super Admin "Asosiy":
 * 1) hero with date + the single primary action (Yangi vazifa),
 * 2) all-store overview tiles linking to their matching sections,
 * 3) pending approvals,
 * 4) cross-store performance for the current month.
 * System configuration, reports, audit and administration stay in Yana.
 */
export function SuperAdminHome({
  data,
  todayLabel,
  firstName,
  t,
  locale,
}: {
  data: DashboardData;
  todayLabel: string;
  firstName: string;
  t: Translator;
  locale: Locale;
}) {
  const { counts, pending, storeComparison } = data;

  const overviewTiles: Array<{
    key: string;
    href: string;
    icon: typeof Store;
    tone: keyof typeof TILE_TONES;
    label: string;
    value: number;
    hint?: string;
  }> = [
    {
      key: 'stores',
      href: '/stores',
      icon: Store,
      tone: 'primary',
      label: t('dashboard.totalStores'),
      value: counts.activeStores,
      hint: t('dashboard.activeOfTotal', { active: counts.activeStores, total: counts.stores }),
    },
    {
      key: 'employees',
      href: '/employees',
      icon: Users,
      tone: 'info',
      label: t('dashboard.totalEmployees'),
      value: counts.activeEmployees,
      hint: t('dashboard.activeOfTotal', { active: counts.activeEmployees, total: counts.employees }),
    },
    {
      key: 'openTasks',
      href: '/tasks',
      icon: ListChecks,
      tone: 'primary',
      label: t('dashboard.activeTasks'),
      value: counts.openTasks,
    },
    {
      key: 'approvals',
      href: '/approvals',
      icon: BadgeCheck,
      tone: 'warning',
      label: t('dashboard.pendingApprovals'),
      value: counts.pendingApprovals,
    },
    {
      key: 'overdue',
      href: '/tasks?overdue=1',
      icon: CalendarClock,
      tone: 'danger',
      label: t('dashboard.overdueTasks'),
      value: counts.overdueTasks,
    },
    {
      key: 'attendance',
      href: '/attendance',
      icon: Clock,
      tone: 'success',
      label: t('dashboard.checkedInToday'),
      value: counts.checkedInToday,
      hint: t('dashboard.lateTodayHint', { count: counts.lateToday }),
    },
  ];

  return (
    <div>
      {/* Hero: date, greeting and the single primary action — Yangi vazifa */}
      <section className="relative mb-4 overflow-hidden rounded-[28px] bg-[#0d0a1c] p-5 text-white shadow-[0_28px_56px_-30px_rgba(13,10,28,0.95)] sm:mb-5 sm:p-7">
        <div
          className="pointer-events-none absolute -top-20 -right-11 size-60 rounded-full bg-[#8b6cf7]/35 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/4 size-56 rounded-full bg-[#c084fc]/20 blur-3xl"
          aria-hidden
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] leading-none font-semibold text-[#e7ddff] ring-1 ring-white/15">
              <CalendarDays className="size-3.5" aria-hidden />
              {todayLabel}
            </span>
            <h1 className="mt-3 text-balance text-[1.8rem] leading-[1.06] font-bold tracking-[-0.04em] sm:text-[2.4rem]">
              {t('dashboard.greeting', { name: firstName })}
            </h1>
            <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-white/65 sm:text-sm">
              {t('dashboard.superAdminSubtitle')}
            </p>
          </div>
          <Link
            href="/tasks/new"
            className="native-tap inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8b6cf7] to-[#c084fc] px-6 text-sm font-bold text-[#12091f] shadow-[0_18px_36px_-14px_rgba(139,108,247,0.95)] transition hover:brightness-110 active:scale-[0.98] sm:w-auto"
          >
            <Plus className="size-4" aria-hidden />
            {t('tasks.newTask')}
          </Link>
        </div>
      </section>

      {/* (1) All-store overview */}
      <section aria-label={t('dashboard.allStoresOverview')} className="mb-5 sm:mb-6">
        <h2 className="mb-3 text-[17px] font-bold tracking-tight sm:text-lg">
          {t('dashboard.allStoresOverview')}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {overviewTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.key}
                href={tile.href}
                className={cn(
                  'group flex min-h-[7.5rem] flex-col rounded-[22px] border border-border/80 bg-surface p-4 transition hover:border-primary/40 active:scale-[0.99]',
                  TILE_SHADOW,
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="pt-0.5 text-xs leading-snug font-medium text-muted sm:text-[13px]">
                    {tile.label}
                  </p>
                  <span
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-full',
                      TILE_TONES[tile.tone],
                    )}
                  >
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                </div>
                <p className="mt-2 text-[1.65rem] leading-none font-bold tracking-[-0.04em] tabular-nums">
                  {tile.value}
                </p>
                {tile.hint && (
                  <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-muted">{tile.hint}</p>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* (2) Pending approvals */}
        <Card className={cn(pending.length > 0 && 'border-warning/35')}>
          <CardHeader>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex items-center gap-2">
                  <BadgeCheck className="size-[18px] shrink-0 text-warning" aria-hidden />
                  {t('dashboard.recentSubmissions')}
                </CardTitle>
                {counts.pendingApprovals > 0 && (
                  <span className="inline-flex items-center rounded-full bg-warning-soft px-2.5 py-0.5 text-[11px] font-semibold text-warning ring-1 ring-warning/30 ring-inset">
                    {counts.pendingApprovals}
                  </span>
                )}
              </div>
              <CardDescription>{t('tasks.pendingReview')}</CardDescription>
            </div>
            <CardLink href="/approvals">
              {t('dashboard.viewAll')}
              <ArrowRight className="size-3" aria-hidden />
            </CardLink>
          </CardHeader>
          <CardContent className="pt-3">
            {pending.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-warning-soft text-warning">
                  <BadgeCheck className="size-[18px]" aria-hidden />
                </span>
                <p className="text-sm text-muted">{t('dashboard.noSubmissions')}</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {pending.map((item) => (
                  <li key={item.submissionId}>
                    <Link
                      href={`/tasks/${item.taskId}`}
                      className="native-tap group flex min-h-14 items-center gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-3 transition hover:border-primary/40 hover:bg-surface-2"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
                        <BadgeCheck className="size-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold sm:text-sm">
                          {item.taskTitle}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted">
                          {item.employeeName} · {formatRelative(item.submittedAt, locale)}
                        </span>
                      </span>
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        <ArrowRight className="size-4" aria-hidden />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* (3) Cross-store performance */}
        <Card>
          <CardHeader>
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="size-[18px] shrink-0 text-primary" aria-hidden />
                {t('dashboard.crossStorePerformance')}
              </CardTitle>
              <CardDescription>{t('dashboard.crossStoreHint')}</CardDescription>
            </div>
            <CardLink href="/performance">
              {t('dashboard.viewAll')}
              <ArrowRight className="size-3" aria-hidden />
            </CardLink>
          </CardHeader>
          <CardContent className="pt-3">
            {storeComparison.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <AlertTriangle className="size-[18px]" aria-hidden />
                </span>
                <p className="text-sm text-muted">{t('stores.noStores')}</p>
              </div>
            ) : (
              <>
                {/* Mobile: compact store cards linking to that store's tasks */}
                <ul className="space-y-2 md:hidden">
                  {storeComparison.map((store) => {
                    const total = store.completed + store.overdue;
                    const width = total > 0 ? Math.max(2, Math.min(100, store.score)) : 0;
                    return (
                      <li key={store.storeId}>
                        <Link
                          href={`/tasks?store=${store.storeId}`}
                          className="native-tap block rounded-[20px] border border-border/70 bg-surface-2/70 p-3.5 transition hover:border-primary/40 active:scale-[0.99]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="min-w-0 truncate text-sm font-semibold">{store.name}</span>
                            <span className="shrink-0 text-sm font-bold tabular-nums">
                              {total > 0 ? `${store.score}%` : '—'}
                            </span>
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#8b6cf7] to-[#c084fc]"
                              style={{ width: `${width}%` }}
                            />
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                            <span>
                              {t('dashboard.completedTasks')}:{' '}
                              <strong className="text-success">{store.completed}</strong>
                            </span>
                            <span>
                              {t('dashboard.overdueTasks')}:{' '}
                              <strong className={store.overdue > 0 ? 'text-danger' : undefined}>
                                {store.overdue}
                              </strong>
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>

                {/* Desktop: compact table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border text-[11px] tracking-wide text-muted uppercase">
                      <tr>
                        <th className="py-2 pr-3 font-semibold">{t('common.store')}</th>
                        <th className="px-3 py-2 text-right font-semibold">
                          {t('dashboard.completedTasks')}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          {t('dashboard.overdueTasks')}
                        </th>
                        <th className="py-2 pl-3 font-semibold">{t('nav.performance')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {storeComparison.map((store) => {
                        const total = store.completed + store.overdue;
                        const width = total > 0 ? Math.max(2, Math.min(100, store.score)) : 0;
                        return (
                          <tr key={store.storeId}>
                            <td className="max-w-44 py-2.5 pr-3">
                              <Link
                                href={`/tasks?store=${store.storeId}`}
                                className="block truncate font-semibold transition-colors hover:text-primary"
                              >
                                {store.name}
                              </Link>
                            </td>
                            <td className="px-3 py-2.5 text-right text-xs font-semibold text-success tabular-nums">
                              {store.completed}
                            </td>
                            <td
                              className={cn(
                                'px-3 py-2.5 text-right text-xs font-semibold tabular-nums',
                                store.overdue > 0 ? 'text-danger' : 'text-muted',
                              )}
                            >
                              {store.overdue}
                            </td>
                            <td className="py-2.5 pl-3">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-surface-3">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#8b6cf7] to-[#c084fc]"
                                    style={{ width: `${width}%` }}
                                  />
                                </div>
                                <span className="w-9 shrink-0 text-right text-xs font-bold tabular-nums">
                                  {total > 0 ? `${store.score}%` : '—'}
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
