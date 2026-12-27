import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Plus,
} from 'lucide-react';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { getDashboardData } from '@/lib/data/dashboard';
import { EmployeeHome } from '@/components/dashboard/employee-home';
import { SuperAdminHome } from '@/components/dashboard/superadmin-home';
import {
  DashboardExceptionsList,
  DashboardTaskList,
  DashboardWorkingList,
} from '@/components/dashboard/dashboard-widgets';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardLink,
  CardTitle,
} from '@/components/ui/primitives';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Dashboard' };

const sectionTitleClass = 'text-[17px] font-bold tracking-tight sm:text-lg';

/**
 * Asosiy (home) for all roles:
 * - employees → task-first home (date/attendance, today's tasks, counters, upcoming).
 * - store_admin → manager home in the approved order: pending approvals → overdue
 *   tasks → today's completion → employees working → attendance exceptions →
 *   upcoming deadlines, with a single "Yangi vazifa" CTA.
 * - super_admin → all-store overview, pending approvals and cross-store
 *   performance; system config, reports, audit and administration stay in Yana.
 */
export default async function DashboardPage() {
  const ctx = await requireAuth();
  const { t, locale } = await getServerI18n();
  const data = await getDashboardData(ctx, 'monthly');
  const todayLabel = formatDate(new Date(), locale);
  const firstName = ctx.profile.full_name.trim().split(/\s+/)[0] || ctx.profile.full_name;

  if (ctx.role === 'employee') {
    return (
      <EmployeeHome
        fullName={ctx.profile.full_name}
        todayLabel={todayLabel}
        shift={data.todayShift}
        taskList={data.myActiveTaskList}
        counts={data.myTaskCounts}
        upcoming={data.upcoming}
        t={t}
        locale={locale}
      />
    );
  }

  if (ctx.role === 'super_admin') {
    return (
      <SuperAdminHome
        data={data}
        todayLabel={todayLabel}
        firstName={firstName}
        t={t}
        locale={locale}
      />
    );
  }

  const subtitle = t('dashboard.storeAdminSubtitle');

  return (
    <div>
      {/* Manager hero: date, greeting and the single primary action — Yangi vazifa */}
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
              {subtitle}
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

      <section aria-label={t('dashboard.todayOverview')}>
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 className={sectionTitleClass}>{t('dashboard.todayOverview')}</h2>
          <span className="text-[11px] font-medium text-muted">{todayLabel}</span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* (1) Pending approvals */}
          <Card className={cn('order-1', data.pending.length > 0 && 'border-warning/35')}>
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <BadgeCheck className="size-[18px] shrink-0 text-warning" aria-hidden />
                    {t('dashboard.recentSubmissions')}
                  </CardTitle>
                  {data.counts.pendingApprovals > 0 && (
                    <Badge tone="warning">{data.counts.pendingApprovals}</Badge>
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
              {data.pending.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                  <span className="flex size-10 items-center justify-center rounded-full bg-warning-soft text-warning">
                    <BadgeCheck className="size-[18px]" aria-hidden />
                  </span>
                  <p className="text-sm text-muted">{t('dashboard.noSubmissions')}</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {data.pending.map((item) => (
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

          {/* (2) Overdue tasks */}
          <Card className={cn('order-2', data.overdueList.length > 0 && 'border-danger/30')}>
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <CalendarClock className="size-[18px] shrink-0 text-danger" aria-hidden />
                    {t('dashboard.overdueTasks')}
                  </CardTitle>
                  {data.counts.overdueTasks > 0 && (
                    <Badge tone="danger">{data.counts.overdueTasks}</Badge>
                  )}
                </div>
                <CardDescription>{t('dashboard.overdueTasksHint')}</CardDescription>
              </div>
              <CardLink href="/tasks?overdue=1">
                {t('dashboard.viewAll')}
                <ArrowRight className="size-3" aria-hidden />
              </CardLink>
            </CardHeader>
            <CardContent className="pt-3">
              <DashboardTaskList
                items={data.overdueList}
                t={t}
                locale={locale}
                empty={t('dashboard.noOverdue')}
                badge="status"
              />
            </CardContent>
          </Card>

          {/* (3) Today's completion */}
          <Card className="order-3">
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <CheckCircle2 className="size-[18px] shrink-0 text-success" aria-hidden />
                    {t('dashboard.completedToday')}
                  </CardTitle>
                  <Badge tone="success">{data.completedToday}</Badge>
                </div>
                <CardDescription>{t('dashboard.completedTodayHint')}</CardDescription>
              </div>
              <CardLink href="/tasks?completed=today">
                {t('dashboard.viewAll')}
                <ArrowRight className="size-3" aria-hidden />
              </CardLink>
            </CardHeader>
            <CardContent className="pt-3">
              {data.completedTodayList.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                  <span className="flex size-10 items-center justify-center rounded-full bg-success-soft text-success">
                    <CheckCircle2 className="size-[18px]" aria-hidden />
                  </span>
                  <p className="text-sm text-muted">{t('dashboard.noCompletedToday')}</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {data.completedTodayList.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/tasks/${item.id}`}
                        className="native-tap group flex min-h-14 items-center gap-3 rounded-[20px] border border-border/70 bg-surface-2/70 p-3 transition hover:border-primary/40 hover:bg-surface-2"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                          <CheckCircle2 className="size-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold sm:text-sm">
                            {item.title}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted">
                            {item.assigneeName} · {formatRelative(item.completedAt, locale)}
                            {item.storeName !== '—' ? ` · ${item.storeName}` : ''}
                          </span>
                        </span>
                        <ChevronRight
                          className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
                          aria-hidden
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* (4) Employees currently working */}
          <Card className="order-4">
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Clock className="size-[18px] shrink-0 text-primary" aria-hidden />
                    {t('dashboard.workingNow')}
                  </CardTitle>
                  {data.workingNow.length > 0 && (
                    <Badge tone="success">{data.workingNow.length}</Badge>
                  )}
                </div>
                <CardDescription>{t('dashboard.workingNowHint')}</CardDescription>
              </div>
              <CardLink href="/attendance?filter=working">
                {t('dashboard.viewAll')}
                <ArrowRight className="size-3" aria-hidden />
              </CardLink>
            </CardHeader>
            <CardContent className="pt-3">
              <DashboardWorkingList
                items={data.workingNow}
                t={t}
                locale={locale}
                empty={t('dashboard.noWorkingNow')}
              />
            </CardContent>
          </Card>

          {/* (5) Attendance exceptions */}
          <Card className="order-5">
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Clock className="size-[18px] shrink-0 text-warning" aria-hidden />
                    {t('dashboard.attendanceExceptions')}
                  </CardTitle>
                  {data.attendanceExceptions.length > 0 && (
                    <Badge tone="warning">{data.attendanceExceptions.length}</Badge>
                  )}
                </div>
                <CardDescription>{t('dashboard.attendanceExceptionsHint')}</CardDescription>
              </div>
              <CardLink href="/attendance?filter=exceptions">
                {t('dashboard.viewAll')}
                <ArrowRight className="size-3" aria-hidden />
              </CardLink>
            </CardHeader>
            <CardContent className="pt-3">
              <DashboardExceptionsList
                items={data.attendanceExceptions}
                t={t}
                locale={locale}
                empty={t('dashboard.noAttendanceExceptions')}
              />
            </CardContent>
          </Card>

          {/* (6) Upcoming deadlines */}
          <Card className="order-6">
            <CardHeader>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <CalendarClock className="size-[18px] shrink-0 text-primary" aria-hidden />
                    {t('dashboard.upcomingDeadlines')}
                  </CardTitle>
                  {data.upcoming.length > 0 && (
                    <Badge tone="primary">{data.upcoming.length}</Badge>
                  )}
                </div>
                <CardDescription>{t('dashboard.upcomingHint')}</CardDescription>
              </div>
              <CardLink href="/tasks?upcoming=1">
                {t('dashboard.viewAll')}
                <ArrowRight className="size-3" aria-hidden />
              </CardLink>
            </CardHeader>
            <CardContent className="pt-3">
              <DashboardTaskList
                items={data.upcoming}
                t={t}
                locale={locale}
                empty={t('dashboard.noUpcoming')}
              />
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
